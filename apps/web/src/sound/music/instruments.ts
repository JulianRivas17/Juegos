/**
 * The instruments, as pure DSP: each function returns the samples of one note at one pitch.
 * They run once, ahead of playback, and their output is reused for every note (other pitches
 * play the nearest sample slightly faster or slower). No oscillator nodes at playback time.
 */
import { seeded } from "./score.js";

export const SAMPLE_RATE = 32000;

const TAU = Math.PI * 2;
export const frequency = (midi: number) => 440 * 2 ** ((midi - 69) / 12);

/** A gentle fade at both ends, so no sample starts or stops on a click. */
function edges(
  samples: Float32Array,
  attack = 0.004,
  release = 0.03,
  rate = SAMPLE_RATE,
): Float32Array {
  const a = Math.max(1, Math.round(attack * rate));
  const r = Math.max(1, Math.round(release * rate));
  for (let i = 0; i < a && i < samples.length; i++) samples[i] = (samples[i] ?? 0) * (i / a);
  for (let i = 0; i < r && i < samples.length; i++) {
    const at = samples.length - 1 - i;
    samples[at] = (samples[at] ?? 0) * (i / r);
  }
  return samples;
}

function normalize(samples: Float32Array, peak: number): Float32Array {
  let max = 0;
  for (const value of samples) max = Math.max(max, Math.abs(value));
  if (max > 0)
    for (let i = 0; i < samples.length; i++) samples[i] = (samples[i] ?? 0) * (peak / max);
  return samples;
}

/** A two-pole resonator, used for the wooden body of the plucked instruments. */
function resonate(input: Float32Array, center: number, q: number, rate: number): Float32Array {
  const out = new Float32Array(input.length);
  const w = (TAU * center) / rate;
  const r = Math.exp(-w / (2 * q));
  const a1 = -2 * r * Math.cos(w);
  const a2 = r * r;
  let y1 = 0;
  let y2 = 0;
  for (let i = 0; i < input.length; i++) {
    const y = (1 - r) * (input[i] ?? 0) - a1 * y1 - a2 * y2;
    out[i] = y;
    y2 = y1;
    y1 = y;
  }
  return out;
}

/**
 * A plucked string by Karplus-Strong: a burst of soft noise circulating in a delay line with a
 * damping filter, then a little wooden body resonance. The lute is darker and shorter, the harp
 * brighter and longer.
 */
export function pluck(midi: number, kind: "lute" | "harp", rate = SAMPLE_RATE): Float32Array {
  const seconds = kind === "harp" ? 3.2 : 2.4;
  const length = Math.round(seconds * rate);
  const out = new Float32Array(length);
  const period = rate / frequency(midi);
  const size = Math.max(2, Math.floor(period));
  const fraction = period - size;
  const random = seeded(`pluck:${kind}:${midi}`);
  const line = new Float32Array(size + 1);
  // Excitation: noise softened by a one-pole low-pass; where the string is plucked shapes it.
  let soft = 0;
  const pickPosition = kind === "harp" ? 0.2 : 0.14;
  for (let i = 0; i <= size; i++) {
    soft += (random() * 2 - 1 - soft) * (kind === "harp" ? 0.55 : 0.35);
    line[i] = soft;
  }
  const pick = Math.max(1, Math.round(size * pickPosition));
  for (let i = size; i >= pick; i--) line[i] = (line[i] ?? 0) - (line[i - pick] ?? 0) * 0.8;
  // Damping: the loss is applied once per period, so it is derived from a decay time that
  // shortens only gently with pitch. A fixed loss would make high notes die almost at once.
  const decay = (kind === "harp" ? 2.6 : 1.6) * (frequency(midi) / 110) ** -0.3;
  const loss = Math.exp(-1 / (decay * frequency(midi)));
  const brightness = kind === "harp" ? 0.52 : 0.6;
  let index = 0;
  let previous = 0;
  for (let i = 0; i < length; i++) {
    const current = line[index] ?? 0;
    const next = line[(index + 1) % (size + 1)] ?? 0;
    // Linear interpolation for the fractional part of the period keeps the tuning exact.
    const value = current * (1 - fraction) + next * fraction;
    out[i] = value;
    const filtered = loss * (brightness * value + (1 - brightness) * previous);
    previous = value;
    line[index] = filtered;
    index = (index + 1) % (size + 1);
  }
  const body =
    kind === "lute"
      ? [
          [110, 3, 0.5],
          [230, 4, 0.35],
          [520, 5, 0.15],
        ]
      : [
          // A light frame: the harp sings from its strings, not its box.
          [180, 4, 0.1],
          [420, 5, 0.06],
        ];
  const mixed = new Float32Array(length);
  for (let i = 0; i < length; i++) mixed[i] = out[i] ?? 0;
  for (const [center = 200, q = 4, gain = 0.2] of body) {
    const resonance = resonate(out, center, q, rate);
    for (let i = 0; i < length; i++) mixed[i] = (mixed[i] ?? 0) + (resonance[i] ?? 0) * gain * 6;
  }
  return edges(normalize(mixed, 0.8), 0.002, 0.05, rate);
}

/**
 * A soft wooden flute: a few warm harmonics with breath noise shaped around them, a slow attack,
 * and a vibrato that only arrives after the note has settled.
 */
export function flute(midi: number, rate = SAMPLE_RATE): Float32Array {
  const seconds = 4.6;
  const length = Math.round(seconds * rate);
  const out = new Float32Array(length);
  const f = frequency(midi);
  const random = seeded(`flute:${midi}`);
  const harmonics = [1, 0.32, 0.12, 0.05, 0.02];
  let phase = 0;
  let breath = 0;
  let breathBand = 0;
  for (let i = 0; i < length; i++) {
    const t = i / rate;
    const vibratoDepth = Math.min(1, Math.max(0, (t - 0.45) / 0.8)) * 0.0045;
    const instant = f * (1 + vibratoDepth * Math.sin(TAU * 5.1 * t));
    phase += instant / rate;
    let tone = 0;
    harmonics.forEach((amplitude, h) => {
      tone += amplitude * Math.sin(TAU * phase * (h + 1));
    });
    // Breath: noise band-passed loosely around the fundamental, louder at the start.
    breath += (random() * 2 - 1 - breath) * 0.25;
    breathBand += (breath - breathBand) * 0.08;
    const chiff = Math.exp(-t / 0.05) * 0.4;
    const attack = Math.min(1, t / 0.09);
    out[i] = attack * (tone * 0.85 + (breath - breathBand) * (0.06 + chiff));
  }
  return edges(normalize(out, 0.7), 0.004, 0.08, rate);
}

/**
 * A bowed drone: rich odd and even harmonics rolled off steeply, with slow independent swells
 * in each harmonic, built from whole periods so the buffer loops without a seam.
 */
export function drone(midi: number, rate = SAMPLE_RATE): Float32Array {
  const f = frequency(midi);
  // About six seconds, rounded to a whole number of fundamental periods.
  const periods = Math.round(6 * f);
  const length = Math.round((periods / f) * rate);
  const seconds = length / rate;
  const out = new Float32Array(length);
  const partials = 10;
  for (let h = 1; h <= partials; h++) {
    const amplitude = 1 / h ** 1.6;
    // Swells repeat a whole number of times per loop, so the loop point stays smooth.
    const swell = 1 + (h % 3);
    const offset = h * 1.7;
    const hz = Math.round(h * f * seconds) / seconds;
    for (let i = 0; i < length; i++) {
      const t = i / rate;
      const breathe = 0.75 + 0.25 * Math.sin((TAU * swell * t) / seconds + offset);
      out[i] = (out[i] ?? 0) + amplitude * breathe * Math.sin(TAU * hz * t + offset);
    }
  }
  // A light low-pass takes the edge off the bow.
  let smooth = 0;
  for (let pass = 0; pass < 2; pass++) {
    for (let i = 0; i < length; i++) {
      smooth += ((out[i] ?? 0) - smooth) * 0.35;
      out[i] = smooth;
    }
  }
  return normalize(out, 0.6);
}

/** A light frame drum: a soft falling membrane tone plus a brush of skin noise; or a rim tap. */
export function drum(stroke: number, rate = SAMPLE_RATE): Float32Array {
  const seconds = stroke === 0 ? 0.7 : 0.25;
  const length = Math.round(seconds * rate);
  const out = new Float32Array(length);
  const random = seeded(`drum:${stroke}`);
  let phase = 0;
  let noise = 0;
  for (let i = 0; i < length; i++) {
    const t = i / rate;
    if (stroke === 0) {
      const pitch = 72 + 38 * Math.exp(-t / 0.05);
      phase += pitch / rate;
      noise += (random() * 2 - 1 - noise) * 0.2;
      out[i] = Math.sin(TAU * phase) * Math.exp(-t / 0.22) + noise * Math.exp(-t / 0.03) * 0.25;
    } else {
      noise += (random() * 2 - 1 - noise) * 0.6;
      phase += 410 / rate;
      out[i] = (noise * 0.6 + Math.sin(TAU * phase) * 0.4) * Math.exp(-t / 0.035);
    }
  }
  return edges(normalize(out, 0.7), 0.001, 0.03, rate);
}

/** A small, dark room: decaying stereo noise for the shared convolution reverb. */
export function roomImpulse(rate = SAMPLE_RATE, seconds = 1.6): [Float32Array, Float32Array] {
  const length = Math.round(seconds * rate);
  const channels: [Float32Array, Float32Array] = [
    new Float32Array(length),
    new Float32Array(length),
  ];
  channels.forEach((channel, c) => {
    const random = seeded(`room:${c}`);
    let smooth = 0;
    for (let i = 0; i < length; i++) {
      const t = i / rate;
      smooth += (random() * 2 - 1 - smooth) * 0.3;
      // A short pre-delay, then an exponential tail.
      channel[i] = t < 0.012 ? 0 : smooth * Math.exp(-t / 0.42);
    }
  });
  return channels;
}

/** The pitches each instrument is sampled at; other notes play the nearest one transposed. */
export const SAMPLED: Readonly<Record<"lute" | "harp" | "flute" | "drone", readonly number[]>> = {
  lute: [40, 44, 48, 52, 56, 60, 64, 68, 72, 76, 80],
  harp: [36, 40, 44, 48, 52, 56, 60, 64, 68, 72, 76, 80, 84, 88, 92],
  flute: [62, 66, 70, 74, 78, 82, 86, 90],
  // The drone plays its exact pitches, so it loops cleanly: each needed note is sampled itself.
  drone: [43, 45, 50, 57],
};

/** The sampled pitch closest to a note, and the playback rate that tunes it. */
export function nearest(
  instrument: keyof typeof SAMPLED,
  midi: number,
): { sample: number; rate: number } {
  const options = SAMPLED[instrument];
  const sample = options.reduce(
    (a, b) => (Math.abs(b - midi) < Math.abs(a - midi) ? b : a),
    options[0] ?? midi,
  );
  return { sample, rate: 2 ** ((midi - sample) / 12) };
}

/** Every sample the engine needs, as named jobs; run in a worker or inline. */
export function bankJobs(): [key: string, make: () => Float32Array][] {
  return [
    ...SAMPLED.lute.map((m): [string, () => Float32Array] => [`lute:${m}`, () => pluck(m, "lute")]),
    ...SAMPLED.harp.map((m): [string, () => Float32Array] => [`harp:${m}`, () => pluck(m, "harp")]),
    ...SAMPLED.flute.map((m): [string, () => Float32Array] => [`flute:${m}`, () => flute(m)]),
    ...SAMPLED.drone.map((m): [string, () => Float32Array] => [`drone:${m}`, () => drone(m)]),
    ["drum:0", () => drum(0)],
    ["drum:1", () => drum(1)],
  ];
}
