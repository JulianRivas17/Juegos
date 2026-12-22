#!/usr/bin/env node
/**
 * Synthesizes every game sound from code, with a fixed seed, so the files are reproducible
 * and owe nothing to recorded or third-party audio. Writes small mono WAV files and a
 * report of their measured levels.
 *
 *   node scripts/make-sounds.mjs
 *
 * Effects: 22 050 Hz, 16-bit. The sea loop: 11 025 Hz, 8-bit, which is plenty for noise.
 * Every effect is matched to the same loudness (RMS), then limited to a -1 dBFS peak.
 */
import { Buffer } from "node:buffer";
import { mkdirSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { stdout } from "node:process";
import { fileURLToPath } from "node:url";

const OUT = join(dirname(fileURLToPath(import.meta.url)), "..", "src", "sound", "assets");
const RATE = 22050;
const AMBIENCE_RATE = 11025;
const PEAK_LIMIT = 10 ** (-1 / 20);

/** Mulberry32: small, fast and identical on every machine. */
function random(seed) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const buffer = (seconds, rate = RATE) => new Float64Array(Math.round(seconds * rate));
const envelope = (t, attack, decay) => (t < attack ? t / attack : Math.exp(-(t - attack) / decay));

/** A one-pole low-pass; `cutoff` in Hz. */
function lowpass(samples, cutoff, rate = RATE) {
  const k = 1 - Math.exp((-2 * Math.PI * cutoff) / rate);
  let y = 0;
  for (let i = 0; i < samples.length; i++) samples[i] = y += k * (samples[i] - y);
  return samples;
}

function highpass(samples, cutoff, rate = RATE) {
  const low = lowpass(Float64Array.from(samples), cutoff, rate);
  for (let i = 0; i < samples.length; i++) samples[i] -= low[i];
  return samples;
}

/** A resonant band-pass (state variable filter). */
function bandpass(samples, center, q, rate = RATE) {
  const f = 2 * Math.sin((Math.PI * center) / rate);
  let low = 0;
  let band = 0;
  for (let i = 0; i < samples.length; i++) {
    const high = samples[i] - low - band / q;
    band += f * high;
    low += f * band;
    samples[i] = band;
  }
  return samples;
}

/** Adds a decaying sine partial. */
function partial(out, start, frequency, amplitude, decay, rate = RATE, attack = 0.002) {
  const first = Math.round(start * rate);
  for (let i = first; i < out.length; i++) {
    const t = (i - first) / rate;
    const level = amplitude * envelope(t, attack, decay);
    if (t > attack && level < 1e-5) break;
    out[i] += level * Math.sin(2 * Math.PI * frequency * t);
  }
}

/** Adds a burst of filtered noise. */
function noiseBurst(
  out,
  start,
  length,
  amplitude,
  rng,
  { center = 2000, q = 1.2, decay = length / 4 } = {},
) {
  const burst = buffer(length);
  for (let i = 0; i < burst.length; i++)
    burst[i] = (rng() * 2 - 1) * envelope(i / RATE, 0.001, decay);
  bandpass(burst, center, q);
  const first = Math.round(start * RATE);
  for (let i = 0; i < burst.length && first + i < out.length; i++)
    out[first + i] += burst[i] * amplitude;
}

/** Wood striking wood: a low body, a bright click and a little noise. */
function knock(out, start, pitch, amplitude, rng) {
  partial(out, start, pitch, amplitude, 0.045);
  partial(out, start, pitch * 2.31, amplitude * 0.5, 0.025);
  partial(out, start, pitch * 4.1, amplitude * 0.25, 0.012);
  noiseBurst(out, start, 0.03, amplitude * 1.6, rng, { center: 3200, q: 1.5, decay: 0.006 });
}

function bell(out, start, frequency, amplitude, decay = 0.7) {
  // Slightly inharmonic partials, the way a small brass bell rings.
  for (const [ratio, level, speed] of [
    [1, 1, 1],
    [2.01, 0.5, 0.7],
    [3.02, 0.28, 0.5],
    [4.17, 0.14, 0.35],
  ]) {
    partial(out, start, frequency * ratio, amplitude * level, decay * speed, RATE, 0.004);
  }
}

const note = (name) => {
  const steps = { C: -9, D: -7, E: -5, F: -4, G: -2, A: 0, B: 2 }[name[0]];
  const octave = Number(name.at(-1));
  const sharp = name.includes("#") ? 1 : 0;
  return 440 * 2 ** ((steps + sharp + (octave - 4) * 12) / 12);
};

const SOUNDS = {
  dice(rng) {
    const out = buffer(0.75);
    // Two dice tumbling: clacks that come faster and softer as they settle.
    let t = 0.01;
    for (let hit = 0; hit < 7; hit++) {
      const amplitude = 0.9 * 0.78 ** hit;
      knock(out, t, 900 + rng() * 500, amplitude * 0.5, rng);
      noiseBurst(out, t, 0.04, amplitude, rng, { center: 2600 + rng() * 1400, q: 3, decay: 0.008 });
      t += 0.11 * 0.8 ** hit + rng() * 0.02;
    }
    return out;
  },
  card(rng) {
    const out = buffer(0.32);
    // A swish of paper, rising in pitch, then the soft snap of the card landing.
    const swish = buffer(0.22);
    for (let i = 0; i < swish.length; i++) {
      const t = i / RATE;
      swish[i] = (rng() * 2 - 1) * Math.sin((Math.PI * t) / 0.22) ** 2;
    }
    highpass(lowpass(swish, 5200), 900);
    for (let i = 0; i < swish.length; i++) out[i] += swish[i] * 0.8;
    noiseBurst(out, 0.2, 0.05, 0.9, rng, { center: 1800, q: 1.4, decay: 0.01 });
    return out;
  },
  wood(rng) {
    const out = buffer(0.3);
    knock(out, 0.005, 210, 0.9, rng);
    knock(out, 0.07, 230, 0.25, rng);
    return out;
  },
  city(rng) {
    const out = buffer(0.55);
    partial(out, 0.0, 70, 0.6, 0.12, RATE, 0.01);
    knock(out, 0.005, 180, 0.8, rng);
    knock(out, 0.16, 260, 0.6, rng);
    knock(out, 0.24, 250, 0.3, rng);
    return out;
  },
  robber(rng) {
    const out = buffer(0.9);
    // A low swell sliding downward, ending on a heavy wooden thud.
    for (let i = 0; i < out.length; i++) {
      const t = i / RATE;
      const pitch = 110 - 40 * (t / 0.9);
      const swell = Math.sin((Math.PI * Math.min(t, 0.6)) / 0.6) * (t < 0.6 ? 1 : 0);
      out[i] +=
        0.35 *
        swell *
        (Math.sin(2 * Math.PI * pitch * t) + 0.5 * Math.sin(2 * Math.PI * pitch * 1.5 * t));
      out[i] += 0.08 * swell * (rng() * 2 - 1);
    }
    lowpass(out, 900);
    partial(out, 0.6, 60, 0.9, 0.09, RATE, 0.004);
    knock(out, 0.6, 150, 0.7, rng);
    return out;
  },
  coins(rng) {
    const out = buffer(0.7);
    // Three coins dropped on a tray: bright inharmonic pings.
    [0.0, 0.11, 0.19].forEach((start, i) => {
      const base = 2100 + rng() * 300 + i * 120;
      for (const [ratio, level, decay] of [
        [1, 0.5, 0.16],
        [1.62, 0.35, 0.12],
        [2.47, 0.25, 0.08],
        [3.9, 0.12, 0.05],
      ]) {
        partial(out, start, base * ratio, level * (1 - i * 0.15), decay);
      }
      noiseBurst(out, start, 0.02, 0.4, rng, { center: 6000, q: 2, decay: 0.004 });
    });
    return out;
  },
  turn() {
    const out = buffer(1.0);
    bell(out, 0.0, note("G5"), 0.5, 0.6);
    bell(out, 0.14, note("D6"), 0.45, 0.7);
    return out;
  },
  award() {
    const out = buffer(1.4);
    ["C5", "E5", "G5", "C6"].forEach((name, i) => bell(out, i * 0.11, note(name), 0.4, 0.8));
    return out;
  },
  victory() {
    const out = buffer(2.2);
    // A short fanfare: two rising chords, then a held major chord with a soft shimmer.
    const chords = [
      [0.0, ["C5", "E5", "G5"]],
      [0.28, ["D5", "F#5", "A5"]],
      [0.56, ["E5", "G#5", "B5", "E6"]],
    ];
    for (const [start, names] of chords)
      for (const name of names) bell(out, start, note(name), 0.22, start > 0.5 ? 1.4 : 0.5);
    return out;
  },
  error() {
    const out = buffer(0.38);
    // Two soft low buzzes, rounded so they warn without startling.
    for (const start of [0, 0.17]) {
      const first = Math.round(start * RATE);
      for (let i = 0; i < 0.13 * RATE; i++) {
        const t = i / RATE;
        const level = 0.5 * Math.sin((Math.PI * t) / 0.13);
        // 330 Hz with its overtones, so it still reads on small phone speakers.
        out[first + i] += level * Math.tanh(3 * Math.sin(2 * Math.PI * 330 * t));
      }
    }
    lowpass(out, 2600);
    return out;
  },
  sea(rng) {
    const seconds = 8;
    const out = buffer(seconds, AMBIENCE_RATE);
    // Brown noise shaped by slow, overlapping swells; the loop seam is crossfaded below.
    // A deep body of brown noise plus a brighter wash, so small speakers still carry it.
    let brown = 0;
    const wash = new Float64Array(out.length);
    for (let i = 0; i < out.length; i++) {
      brown = (brown + (rng() * 2 - 1) * 0.05) * 0.97;
      wash[i] = rng() * 2 - 1;
    }
    bandpass(wash, 700, 0.7, AMBIENCE_RATE);
    for (let i = 0; i < out.length; i++) {
      const t = i / AMBIENCE_RATE;
      const swell =
        0.55 +
        0.3 * Math.sin((2 * Math.PI * t) / 4) +
        0.15 * Math.sin((2 * Math.PI * t) / 2.667 + 1);
      out[i] = brown * swell + wash[i] * 0.18 * swell ** 2;
    }
    lowpass(out, 2400, AMBIENCE_RATE);
    const fade = Math.round(0.5 * AMBIENCE_RATE);
    for (let i = 0; i < fade; i++) {
      const mix = i / fade;
      out[i] = out[i] * mix + out[out.length - fade + i] * (1 - mix);
    }
    return out.subarray(0, out.length - fade);
  },
};

/** Loudness targets in dBFS RMS. Ambience sits far below the effects. */
const TARGET_RMS = { sea: -30, default: -20 };

const rms = (samples) => Math.sqrt(samples.reduce((sum, s) => sum + s * s, 0) / samples.length);
const db = (value) => 20 * Math.log10(Math.max(value, 1e-9));

function normalize(name, samples) {
  // Fade the last few milliseconds so nothing ends on a click.
  const tail = Math.min(samples.length, 220);
  for (let i = 0; i < tail; i++) samples[samples.length - 1 - i] *= i / tail;
  const target = 10 ** ((TARGET_RMS[name] ?? TARGET_RMS.default) / 20);
  let gain = target / rms(samples);
  const peak = Math.max(...samples.map(Math.abs));
  if (peak * gain > PEAK_LIMIT) gain = PEAK_LIMIT / peak;
  return samples.map((s) => s * gain);
}

function fft(re, im) {
  const n = re.length;
  for (let i = 1, j = 0; i < n; i++) {
    let bit = n >> 1;
    for (; j & bit; bit >>= 1) j ^= bit;
    j ^= bit;
    if (i < j) {
      [re[i], re[j]] = [re[j], re[i]];
      [im[i], im[j]] = [im[j], im[i]];
    }
  }
  for (let size = 2; size <= n; size <<= 1) {
    const angle = (-2 * Math.PI) / size;
    for (let start = 0; start < n; start += size) {
      for (let k = 0; k < size / 2; k++) {
        const wr = Math.cos(angle * k);
        const wi = Math.sin(angle * k);
        const a = start + k;
        const b = a + size / 2;
        const tr = re[b] * wr - im[b] * wi;
        const ti = re[b] * wi + im[b] * wr;
        re[b] = re[a] - tr;
        im[b] = im[a] - ti;
        re[a] += tr;
        im[a] += ti;
      }
    }
  }
}

/** Energy-weighted mean frequency, and the share of energy above 8 kHz. */
function spectrum(samples, rate) {
  const size = 1024;
  let weighted = 0;
  let total = 0;
  let high = 0;
  for (let start = 0; start + size <= samples.length; start += size / 2) {
    const re = new Float64Array(size);
    const im = new Float64Array(size);
    for (let i = 0; i < size; i++)
      re[i] = samples[start + i] * (0.5 - 0.5 * Math.cos((2 * Math.PI * i) / size));
    fft(re, im);
    for (let k = 1; k < size / 2; k++) {
      const energy = re[k] ** 2 + im[k] ** 2;
      const frequency = (k * rate) / size;
      weighted += energy * frequency;
      total += energy;
      if (frequency > 8000) high += energy;
    }
  }
  return { centroid: Math.round(weighted / total), above8k: +(high / total).toFixed(3) };
}

function wav(samples, rate, bits) {
  const bytes = bits / 8;
  const data = Buffer.alloc(samples.length * bytes);
  samples.forEach((s, i) => {
    const clamped = Math.max(-1, Math.min(1, s));
    if (bits === 16) data.writeInt16LE(Math.round(clamped * 32767), i * 2);
    else data.writeUInt8(Math.round((clamped + 1) * 127.5), i);
  });
  const header = Buffer.alloc(44);
  header.write("RIFF", 0);
  header.writeUInt32LE(36 + data.length, 4);
  header.write("WAVEfmt ", 8);
  header.writeUInt32LE(16, 16);
  header.writeUInt16LE(1, 20);
  header.writeUInt16LE(1, 22);
  header.writeUInt32LE(rate, 24);
  header.writeUInt32LE(rate * bytes, 28);
  header.writeUInt16LE(bytes, 32);
  header.writeUInt16LE(bits, 34);
  header.write("data", 36);
  header.writeUInt32LE(data.length, 40);
  return Buffer.concat([header, data]);
}

mkdirSync(OUT, { recursive: true });
const report = {};
let seed = 1;
for (const [name, make] of Object.entries(SOUNDS)) {
  const rate = name === "sea" ? AMBIENCE_RATE : RATE;
  const bits = name === "sea" ? 8 : 16;
  const samples = normalize(name, Array.from(make(random(seed++))));
  const file = wav(samples, rate, bits);
  writeFileSync(join(OUT, `${name}.wav`), file);
  const peak = Math.max(...samples.map(Math.abs));
  report[name] = {
    seconds: +(samples.length / rate).toFixed(3),
    bytes: file.length,
    peakDb: +db(peak).toFixed(2),
    rmsDb: +db(rms(samples)).toFixed(2),
    clipped: samples.filter((s) => Math.abs(s) >= 0.999).length,
    ...spectrum(samples, rate),
  };
}
writeFileSync(join(OUT, "report.json"), `${JSON.stringify(report, null, 2)}\n`);
stdout.write(`${JSON.stringify(report, null, 2)}\n`);
