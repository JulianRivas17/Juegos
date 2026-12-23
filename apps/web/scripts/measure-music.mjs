#!/usr/bin/env node
/**
 * Measures the background music. Each piece is rendered by Chromium's own Web Audio engine
 * (offline, through scripts/music/offline.ts and the real music engine), then measured here:
 * length, peak, loudness against the sound effects, silences, clicks at note ends, edges, and
 * the share of energy per frequency band. Writes report.json, a 60 s WAV preview and a
 * spectrogram with piano roll (PNG) for each piece to apps/web/.studio/music/ (not committed).
 *
 *   pnpm --filter @bgp/web exec vite --port 5199 --strictPort --bypass-lock   (in another shell)
 *   node scripts/measure-music.mjs [base URL, default http://localhost:5199]
 *
 * The figures are what the levels in src/sound/music/engine.ts were set from.
 */
import { chromium } from "@playwright/test";
import { Buffer } from "node:buffer";
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { argv, stdout } from "node:process";
import { URL } from "node:url";
import { deflateSync } from "node:zlib";

const base = argv[2] ?? "http://localhost:5199";
const out = `${new URL("../.studio/music/", import.meta.url).pathname.slice(1)}`;
mkdirSync(out, { recursive: true });
const effects = JSON.parse(
  readFileSync(new URL("../src/sound/assets/report.json", import.meta.url), "utf8"),
);
const browser = await chromium.launch();
const page = await browser.newPage();
await page.goto(`${base}/studio#sound`);
await page.waitForSelector(".studio-main");

const db = (v) => +(20 * Math.log10(Math.max(v, 1e-9))).toFixed(1);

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
        const wr = Math.cos(angle * k),
          wi = Math.sin(angle * k);
        const a = start + k,
          b = a + size / 2;
        const tr = re[b] * wr - im[b] * wi,
          ti = re[b] * wi + im[b] * wr;
        re[b] = re[a] - tr;
        im[b] = im[a] - ti;
        re[a] += tr;
        im[a] += ti;
      }
    }
  }
}

function png(width, height, pixel) {
  const raw = Buffer.alloc((width * 3 + 1) * height);
  for (let y = 0; y < height; y++) {
    raw[y * (width * 3 + 1)] = 0;
    for (let x = 0; x < width; x++) {
      const [r, g, b] = pixel(x, y);
      const at = y * (width * 3 + 1) + 1 + x * 3;
      raw[at] = r;
      raw[at + 1] = g;
      raw[at + 2] = b;
    }
  }
  const crcTable = Array.from({ length: 256 }, (_, n) => {
    let c = n;
    for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    return c >>> 0;
  });
  const crc = (buf) => {
    let c = 0xffffffff;
    for (const byte of buf) c = crcTable[(c ^ byte) & 0xff] ^ (c >>> 8);
    return (c ^ 0xffffffff) >>> 0;
  };
  const chunk = (type, data) => {
    const len = Buffer.alloc(4);
    len.writeUInt32BE(data.length);
    const body = Buffer.concat([Buffer.from(type), data]);
    const sum = Buffer.alloc(4);
    sum.writeUInt32BE(crc(body));
    return Buffer.concat([len, body, sum]);
  };
  const header = Buffer.alloc(13);
  header.writeUInt32BE(width, 0);
  header.writeUInt32BE(height, 4);
  header[8] = 8;
  header[9] = 2;
  return Buffer.concat([
    Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]),
    chunk("IHDR", header),
    chunk("IDAT", deflateSync(raw)),
    chunk("IEND", Buffer.alloc(0)),
  ]);
}

function wav(samples, rate) {
  const data = Buffer.alloc(samples.length * 2);
  samples.forEach((s, i) =>
    data.writeInt16LE(Math.round(Math.max(-1, Math.min(1, s)) * 32767), i * 2),
  );
  const h = Buffer.alloc(44);
  h.write("RIFF", 0);
  h.writeUInt32LE(36 + data.length, 4);
  h.write("WAVEfmt ", 8);
  h.writeUInt32LE(16, 16);
  h.writeUInt16LE(1, 20);
  h.writeUInt16LE(2, 22);
  h.writeUInt32LE(rate, 24);
  h.writeUInt32LE(rate * 4, 28);
  h.writeUInt16LE(4, 32);
  h.writeUInt16LE(16, 34);
  h.write("data", 36);
  h.writeUInt32LE(data.length, 40);
  return Buffer.concat([h, data]);
}

const report = {};
for (const id of ["lantern", "tide", "night"]) {
  const result = await page.evaluate(async (piece) => {
    const { renderOffline } = await import("/scripts/music/offline.ts");
    const r = await renderOffline(piece, "preview", 1);
    const pack = (data) => {
      const ints = new Int16Array(data.length);
      for (let i = 0; i < data.length; i++)
        ints[i] = Math.round(Math.max(-1, Math.min(1, data[i])) * 32767);
      let s = "";
      const bytes = new Uint8Array(ints.buffer);
      for (let i = 0; i < bytes.length; i += 0x8000)
        s += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
      // Runs in the page, where btoa exists.
      return globalThis.btoa(s);
    };
    let peak = 0;
    for (const d of [r.left, r.right]) for (const v of d) peak = Math.max(peak, Math.abs(v));
    return {
      rate: r.sampleRate,
      left: pack(r.left),
      right: pack(r.right),
      notes: r.notes,
      duration: r.duration,
      peak,
    };
  }, id);
  const decode = (b64) => {
    const buf = Buffer.from(b64, "base64");
    const ints = new Int16Array(buf.buffer, buf.byteOffset, buf.length / 2);
    return Float32Array.from(ints, (v) => v / 32767);
  };
  const left = decode(result.left),
    right = decode(result.right),
    rate = result.rate;
  const mono = Float32Array.from(left, (v, i) => (v + right[i]) / 2);
  const n = mono.length;
  // Loudness: overall RMS and the loudest 3 s window.
  let sum = 0;
  for (const v of mono) sum += v * v;
  const win = rate * 3;
  let loudest = 0;
  for (let s = 0; s + win < n; s += rate) {
    let w = 0;
    for (let i = s; i < s + win; i++) w += mono[i] ** 2;
    loudest = Math.max(loudest, Math.sqrt(w / win));
  }
  // Silences: 50 ms windows under -60 dBFS, joined into spans over one second (excluding the tail).
  const step = Math.round(rate * 0.05);
  let quiet = 0;
  const silences = [];
  const musicEnd = n - rate * 2;
  for (let s = 0; s + step < musicEnd; s += step) {
    let w = 0;
    for (let i = s; i < s + step; i++) w += mono[i] ** 2;
    if (Math.sqrt(w / step) < 1e-3) quiet += 0.05;
    else {
      if (quiet > 1) silences.push(+quiet.toFixed(2));
      quiet = 0;
    }
  }
  // Clicks: a discontinuity is a spike in the second difference far above its neighborhood.
  // Plucks and drum strokes start sharply on purpose, so only note ends and the starts of the
  // smooth instruments (flute, drone) are checked, plus the first and last samples of the piece.
  const second = new Float32Array(n);
  for (let i = 2; i < n; i++) second[i] = Math.abs(mono[i] - 2 * mono[i - 1] + mono[i - 2]);
  const spikeAt = (t) => {
    const at = Math.round(t * rate),
      w = Math.round(rate * 0.003),
      around = Math.round(rate * 0.04);
    if (at - around < 2 || at + around >= n) return false;
    let peak = 0;
    for (let i = at - w; i <= at + w; i++) peak = Math.max(peak, second[i]);
    let mean = 0;
    for (let i = at - around; i <= at + around; i++) mean += second[i];
    mean /= 2 * around + 1;
    return peak > 0.004 && peak > 25 * mean;
  };
  const RELEASES = { flute: 0.25, lute: 0.35, harp: 0.6, drone: 1.5, drum: 0.05 };
  // Onsets of plucks and drum strokes are sharp on purpose; edges right next to one are not judged.
  const onsets = result.notes
    .filter((note) => note.instrument !== "flute" && note.instrument !== "drone")
    .map((note) => 0.05 + note.start);
  const nearOnset = (t) => onsets.some((o) => Math.abs(o - t) < 0.02);
  let edgesChecked = 0,
    clicks = 0,
    skipped = 0;
  const clickTimes = [];
  for (const note of result.notes) {
    const times = [0.05 + note.start + note.duration + RELEASES[note.instrument]];
    if (note.instrument === "flute" || note.instrument === "drone") times.push(0.05 + note.start);
    for (const t of times) {
      if (nearOnset(t)) {
        skipped++;
        continue;
      }
      edgesChecked++;
      if (spikeAt(t)) {
        clicks++;
        if (clickTimes.length < 5)
          clickTimes.push(`${t.toFixed(2)} ${note.instrument} ${note.voice}`);
      }
    }
  }
  // Spectral balance in bands, from 4096-point frames every second.
  const bands = [
    [20, 120],
    [120, 500],
    [500, 2000],
    [2000, 6000],
    [6000, 16000],
  ];
  const energy = bands.map(() => 0);
  const size = 4096;
  const columns = [];
  for (let s = 0; s + size < n; s += Math.round(rate / 8)) {
    const re = new Float64Array(size),
      im = new Float64Array(size);
    for (let i = 0; i < size; i++)
      re[i] = mono[s + i] * (0.5 - 0.5 * Math.cos((2 * Math.PI * i) / size));
    fft(re, im);
    const column = new Float64Array(size / 2);
    for (let k = 1; k < size / 2; k++) {
      const e = re[k] ** 2 + im[k] ** 2;
      column[k] = e;
      const f = (k * rate) / size;
      bands.forEach(([lo, hi], b) => {
        if (f >= lo && f < hi) energy[b] += e;
      });
    }
    columns.push(column);
  }
  const total = energy.reduce((a, b) => a + b, 0);
  const edgeStart = Math.max(...Array.from(mono.subarray(0, Math.round(rate * 0.005)), Math.abs));
  const edgeEnd = Math.max(...Array.from(mono.subarray(n - Math.round(rate * 0.05)), Math.abs));
  const defaultLevel = 20 * Math.log10(0.35);
  report[id] = {
    seconds: +result.duration.toFixed(1),
    peakDb: db(result.peak),
    rmsDb: db(Math.sqrt(sum / n)),
    loudest3sDb: db(loudest),
    atDefaultVolumeDb: +(db(Math.sqrt(sum / n)) + defaultLevel).toFixed(1),
    belowEffectsDb: +(
      effects.dice.rmsDb +
      20 * Math.log10(0.8) -
      (db(Math.sqrt(sum / n)) + defaultLevel)
    ).toFixed(1),
    silencesOver1s: silences,
    edgesChecked,
    edgesNextToOnsets: skipped,
    clicks,
    clickTimes,
    edgeStart: +edgeStart.toFixed(4),
    edgeEnd: +edgeEnd.toFixed(4),
    bands: Object.fromEntries(
      bands.map(([lo, hi], b) => [`${lo}-${hi}`, +((energy[b] / total) * 100).toFixed(1)]),
    ),
  };
  // WAV preview: the first 60 seconds.
  const preview = Math.min(n, rate * 60);
  const inter = new Float32Array(preview * 2);
  for (let i = 0; i < preview; i++) {
    inter[i * 2] = left[i];
    inter[i * 2 + 1] = right[i];
  }
  writeFileSync(`${out}${id}.wav`, wav(inter, rate));
  // Image: spectrogram (log frequency, 60 Hz to 8 kHz) above a piano roll of the score.
  const width = Math.min(1400, columns.length),
    specH = 260,
    rollH = 240,
    height = specH + rollH;
  const colors = {
    flute: [120, 200, 255],
    lute: [240, 180, 90],
    harp: [250, 230, 140],
    drone: [170, 120, 220],
    drum: [220, 90, 80],
  };
  const roll = Array.from({ length: height }, () => new Uint8Array(width * 3));
  for (const note of result.notes) {
    if (note.instrument === "drum") continue;
    const x0 = Math.floor((note.start / result.duration) * width),
      x1 = Math.max(x0 + 1, Math.floor(((note.start + note.duration) / result.duration) * width));
    const y = specH + Math.round(((96 - note.midi) / (96 - 34)) * (rollH - 4));
    for (let x = x0; x < x1 && x < width; x++)
      for (let dy = 0; dy < 3; dy++) {
        const row = roll[y + dy];
        if (row) row.set(colors[note.instrument], x * 3);
      }
  }
  let maxE = 0;
  for (const c of columns) for (const e of c) maxE = Math.max(maxE, e);
  const image = png(width, height, (x, y) => {
    if (y >= specH) {
      const row = roll[y];
      return [row[x * 3] || 18, row[x * 3 + 1] || 12, row[x * 3 + 2] || 8];
    }
    const column = columns[Math.floor((x / width) * columns.length)];
    const f = 60 * (8000 / 60) ** (1 - y / specH);
    const k = Math.round((f * size) / rate);
    const v = Math.max(0, Math.min(1, (10 * Math.log10((column[k] || 1e-12) / maxE) + 70) / 70));
    return [Math.round(255 * v), Math.round(180 * v * v), Math.round(80 * v ** 3)];
  });
  writeFileSync(`${out}${id}.png`, image);
}
writeFileSync(`${out}report.json`, JSON.stringify(report, null, 2));
stdout.write(`${JSON.stringify(report, null, 1)}\n`);
await browser.close();
