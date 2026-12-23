/**
 * Plays the score through Web Audio. The instrument samples are rendered once, a slice at a time
 * so the page never stalls, then every note is a short-lived buffer source with its own envelope,
 * released as soon as it ends. A look-ahead scheduler on the audio clock places notes a little
 * ahead of time; notes whose time has already passed are skipped, so nothing bursts out late.
 */
import { SAMPLE_RATE, bankJobs, nearest, roomImpulse } from "./instruments.js";
import {
  PIECE_IDS,
  composePiece,
  playlist,
  seeded,
  type Instrument,
  type Note,
  type Piece,
  type PieceId,
} from "./score.js";

/** How far ahead notes are scheduled, and how often the scheduler wakes. */
export const LOOKAHEAD = 0.5;
export const TICK_MS = 100;
/** Voices sounding at once; past this the accompaniment gives way first. */
export const POLYPHONY = 20;
export const FADE = 2;

/** Mix of each instrument, and how much of it goes to the room. */
const MIX: Readonly<Record<Instrument, { gain: number; room: number }>> = {
  flute: { gain: 0.42, room: 0.35 },
  lute: { gain: 0.5, room: 0.22 },
  harp: { gain: 0.48, room: 0.3 },
  drone: { gain: 0.11, room: 0.25 },
  drum: { gain: 0.3, room: 0.12 },
};
/**
 * Each piece's level, measured offline with scripts/measure-music.mjs so that at the default
 * music volume all three sit about 12 dB below the sound effects.
 */
export const PIECE_LEVEL: Readonly<Record<PieceId, number>> = {
  lantern: 0.27,
  tide: 0.31,
  night: 0.72,
};
const RELEASE: Readonly<Record<Instrument, number>> = {
  flute: 0.25,
  lute: 0.35,
  harp: 0.6,
  drone: 1.5,
  drum: 0.05,
};

type Bank = Map<string, AudioBuffer>;

const yieldToPage = () => new Promise<void>((resolve) => setTimeout(resolve, 0));

function toBuffer(
  context: BaseAudioContext,
  channels: readonly Float32Array[],
  rate = SAMPLE_RATE,
): AudioBuffer {
  const buffer = context.createBuffer(channels.length, channels[0]?.length ?? 1, rate);
  channels.forEach((data, c) => buffer.getChannelData(c).set(data));
  return buffer;
}

/** Renders the samples in a worker, off the main thread; resolves with them as they arrive. */
function renderInWorker(context: BaseAudioContext): Promise<Bank> {
  return new Promise((resolve, reject) => {
    const worker = new Worker(new URL("./bank.worker.ts", import.meta.url), { type: "module" });
    const bank: Bank = new Map();
    worker.onmessage = (
      event: MessageEvent<{ key?: string; data?: Float32Array; done?: true }>,
    ) => {
      const { key, data, done } = event.data;
      if (key && data) bank.set(key, toBuffer(context, [data]));
      if (done) {
        worker.terminate();
        resolve(bank);
      }
    };
    worker.onerror = (error) => {
      worker.terminate();
      reject(
        error instanceof ErrorEvent ? new Error(error.message) : new Error("Sample worker failed."),
      );
    };
  });
}

/**
 * Renders every sample: in a worker when the page can start one, else inline, yielding to the
 * page between samples (tests, offline rendering, old browsers).
 */
export async function renderBank(
  context: BaseAudioContext,
  sliced = true,
): Promise<{ bank: Bank; room: AudioBuffer }> {
  // A convolver needs its impulse at the context's own rate (often 48 kHz on real devices).
  const room = toBuffer(context, roomImpulse(context.sampleRate), context.sampleRate);
  if (sliced && typeof Worker !== "undefined") {
    try {
      return { bank: await renderInWorker(context), room };
    } catch {
      // Fall through to rendering here.
    }
  }
  const bank: Bank = new Map();
  for (const [key, make] of bankJobs()) {
    bank.set(key, toBuffer(context, [make()]));
    if (sliced) await yieldToPage();
  }
  return { bank, room };
}

export interface MusicState {
  playing: boolean;
  piece: PieceId | null;
}

export interface Clock {
  setInterval: (run: () => void, ms: number) => number;
  clearInterval: (id: number) => void;
  setTimeout: (run: () => void, ms: number) => number;
  clearTimeout: (id: number) => void;
}

const browserClock: Clock = {
  setInterval: (run, ms) => window.setInterval(run, ms),
  clearInterval: (id) => window.clearInterval(id),
  setTimeout: (run, ms) => window.setTimeout(run, ms),
  clearTimeout: (id) => window.clearTimeout(id),
};

interface Voice {
  source: AudioBufferSourceNode;
  gain: GainNode;
  start: number;
  end: number;
  priority: number;
}

const PRIORITY: Readonly<Record<Note["voice"], number>> = {
  melody: 4,
  bass: 3,
  drone: 2,
  drum: 1,
  chord: 0,
};

export class MusicEngine {
  private readonly output: GainNode;
  private readonly level: GainNode;
  private readonly volume: GainNode;
  private readonly ducker: GainNode;
  private readonly dry: GainNode;
  private readonly room: ConvolverNode;
  private readonly buses = new Map<Instrument, { dry: GainNode; wet: GainNode }>();
  private readonly voices = new Set<Voice>();
  private readonly random: () => number;
  private timer: number | null = null;
  private halt: number | null = null;
  private queue: { id: PieceId; rest: number }[] = [];
  private piece: Piece | null = null;
  private pieceStart = 0;
  private nextNote = 0;
  private playing = false;
  private listeners = new Set<(state: MusicState) => void>();
  private played = 0;

  constructor(
    private readonly context: BaseAudioContext,
    private readonly bank: Bank,
    room: AudioBuffer,
    private readonly seed: string,
    private readonly clock: Clock = browserClock,
  ) {
    this.random = seeded(`${seed}:humanize`);
    this.output = context.createGain();
    this.output.gain.value = 0;
    this.volume = context.createGain();
    this.level = context.createGain();
    this.ducker = context.createGain();
    this.dry = context.createGain();
    this.room = context.createConvolver();
    this.room.normalize = true;
    this.room.buffer = room;
    const wet = context.createGain();
    wet.gain.value = 0.5;
    this.dry.connect(this.output);
    this.room.connect(wet).connect(this.output);
    this.output
      .connect(this.level)
      .connect(this.ducker)
      .connect(this.volume)
      .connect(context.destination);
    for (const instrument of Object.keys(MIX) as Instrument[]) {
      const mix = MIX[instrument];
      const dry = context.createGain();
      const send = context.createGain();
      dry.gain.value = mix.gain;
      send.gain.value = mix.gain * mix.room;
      dry.connect(this.dry);
      send.connect(this.room);
      this.buses.set(instrument, { dry, wet: send });
    }
  }

  get state(): MusicState {
    return { playing: this.playing, piece: this.piece?.id ?? null };
  }

  /** Voices currently held by the engine, for tests and the long-play check. */
  get liveVoices(): number {
    return this.voices.size;
  }

  subscribe(listener: (state: MusicState) => void): () => void {
    this.listeners.add(listener);
    return () => this.listeners.delete(listener);
  }

  private emit() {
    const state = this.state;
    this.listeners.forEach((listener) => listener(state));
  }

  setVolume(value: number): void {
    const now = this.context.currentTime;
    this.volume.gain.cancelScheduledValues(now);
    this.volume.gain.setTargetAtTime(value, now, 0.05);
  }

  /** Dips the music under an important sound effect, then lets it come back. */
  duck(depth = 0.45, hold = 0.9): void {
    const now = this.context.currentTime;
    const gain = this.ducker.gain;
    gain.cancelScheduledValues(now);
    gain.setValueAtTime(gain.value, now);
    gain.linearRampToValueAtTime(depth, now + 0.06);
    gain.setValueAtTime(depth, now + hold);
    gain.linearRampToValueAtTime(1, now + hold + 1.2);
  }

  /** Fades in and starts (or keeps) playing. Calling it again while playing does nothing new. */
  start(piece?: PieceId): void {
    if (this.halt !== null) {
      this.clock.clearTimeout(this.halt);
      this.halt = null;
    }
    const now = this.context.currentTime;
    if (piece) this.begin(piece, now + 0.1);
    else if (!this.piece) this.begin(this.nextPiece(), now + 0.1);
    this.fade(1);
    if (!this.playing) {
      this.playing = true;
      this.timer = this.clock.setInterval(() => this.tick(), TICK_MS);
      this.tick();
    }
    this.emit();
  }

  /** Fades out over two seconds, then releases everything. Safe to call repeatedly. */
  stop(): void {
    if (!this.playing) return;
    this.fade(0);
    if (this.halt !== null) this.clock.clearTimeout(this.halt);
    this.halt = this.clock.setTimeout(() => {
      this.halt = null;
      this.playing = false;
      if (this.timer !== null) this.clock.clearInterval(this.timer);
      this.timer = null;
      this.releaseAll();
      this.piece = null;
      this.emit();
    }, FADE * 1000);
    this.emit();
  }

  /** Moves straight on to another piece (or the next in the shuffle), crossfading briefly. */
  skip(piece?: PieceId): void {
    this.releaseAll(0.4);
    this.begin(piece ?? this.nextPiece(), this.context.currentTime + 0.5);
    if (!this.playing) this.start();
    this.emit();
  }

  dispose(): void {
    if (this.timer !== null) this.clock.clearInterval(this.timer);
    if (this.halt !== null) this.clock.clearTimeout(this.halt);
    this.timer = null;
    this.halt = null;
    this.playing = false;
    this.releaseAll(0);
    this.output.disconnect();
  }

  /** Schedules a whole piece at once, for rendering offline (scripts/music/offline.ts). */
  renderPiece(id: PieceId, at = 0): Piece {
    this.output.gain.value = 1;
    this.begin(id, at);
    const piece = this.piece as Piece;
    for (const note of piece.notes) this.play(note, at + note.start);
    return piece;
  }

  private fade(target: number) {
    const now = this.context.currentTime;
    const gain = this.output.gain;
    gain.cancelScheduledValues(now);
    gain.setValueAtTime(gain.value, now);
    gain.linearRampToValueAtTime(target, now + FADE);
  }

  private nextPiece(): PieceId {
    // Never the piece that is playing now.
    while (this.queue[0] && this.queue[0].id === this.piece?.id) this.queue.shift();
    if (this.queue.length === 0) {
      this.queue = playlist(`${this.seed}:${this.played}`, 6, this.piece?.id ?? null);
    }
    const next = this.queue.shift();
    return next?.id ?? PIECE_IDS[0] ?? "lantern";
  }

  private begin(id: PieceId, at: number) {
    this.played++;
    // A piece picked by hand that also led the shuffle must not come round again right after.
    if (this.queue[0]?.id === id) this.queue.shift();
    this.piece = composePiece(id, `${this.seed}:${this.played}`);
    // A level queued for a piece that never came (skipped during the rest) must not fire later.
    const now = this.context.currentTime;
    this.level.gain.cancelScheduledValues(now);
    this.level.gain.setTargetAtTime(PIECE_LEVEL[id], Math.max(at - 0.5, now), 0.2);
    this.pieceStart = at;
    this.nextNote = 0;
  }

  private tick() {
    const piece = this.piece;
    if (!piece) return;
    const now = this.context.currentTime;
    const horizon = now + LOOKAHEAD;
    while (this.nextNote < piece.notes.length) {
      const note = piece.notes[this.nextNote] as Note;
      const when = this.pieceStart + note.start;
      if (when >= horizon) break;
      this.nextNote++;
      // Time passed while the page slept: skip what is already late instead of bursting it out.
      if (when < now - 0.03) continue;
      this.play(note, when);
    }
    if (this.nextNote >= piece.notes.length && now > this.pieceStart + piece.duration) {
      const rest = this.queue[0]?.rest ?? 6 + this.random() * 9;
      this.begin(this.nextPiece(), now + rest);
      this.emit();
    }
  }

  private play(note: Note, when: number) {
    const instrument = note.instrument;
    const key =
      instrument === "drum"
        ? `drum:${note.midi}`
        : `${instrument}:${nearest(instrument, note.midi).sample}`;
    const buffer = this.bank.get(key);
    const bus = this.buses.get(instrument);
    if (!buffer || !bus) return;
    // Humanize: a few milliseconds late at most, and a slightly uneven touch.
    const start = Math.max(when + this.random() * 0.012, this.context.currentTime);
    const velocity = note.velocity * (0.92 + this.random() * 0.16);
    const release = RELEASE[instrument];
    const end = start + note.duration + release;
    if (!this.makeRoom(start, end, PRIORITY[note.voice])) return;

    const source = this.context.createBufferSource();
    source.buffer = buffer;
    if (instrument !== "drum") source.playbackRate.value = nearest(instrument, note.midi).rate;
    if (instrument === "drone") source.loop = true;
    const gain = this.context.createGain();
    const attack = instrument === "drone" ? 1.2 : instrument === "flute" ? 0.06 : 0.004;
    gain.gain.setValueAtTime(0, start);
    gain.gain.linearRampToValueAtTime(velocity, start + attack);
    gain.gain.setValueAtTime(velocity, Math.max(start + attack, end - release));
    gain.gain.linearRampToValueAtTime(0, end);
    source.connect(gain);
    gain.connect(bus.dry);
    gain.connect(bus.wet);
    source.start(start);
    source.stop(end + 0.02);
    const voice: Voice = { source, gain, start, end, priority: PRIORITY[note.voice] };
    this.voices.add(voice);
    source.onended = () => this.release(voice);
  }

  /**
   * Keeps polyphony under the cap, counting only the voices that sound during the new note:
   * drops the newcomer if it matters least, else steals the weakest voice it overlaps.
   * Voices are released when they really end (onended), never early.
   */
  private makeRoom(start: number, end: number, priority: number): boolean {
    const overlapping = [...this.voices].filter((voice) => voice.start < end && voice.end > start);
    if (overlapping.length < POLYPHONY) return true;
    let weakest: Voice | null = null;
    for (const voice of overlapping) {
      if (
        !weakest ||
        voice.priority < weakest.priority ||
        (voice.priority === weakest.priority && voice.end < weakest.end)
      ) {
        weakest = voice;
      }
    }
    if (!weakest || weakest.priority > priority) return false;
    this.release(weakest, 0.05);
    return true;
  }

  private release(voice: Voice, fade?: number) {
    if (!this.voices.delete(voice)) return;
    if (fade !== undefined) {
      const now = this.context.currentTime;
      try {
        voice.gain.gain.cancelScheduledValues(now);
        voice.gain.gain.setValueAtTime(voice.gain.gain.value, now);
        voice.gain.gain.linearRampToValueAtTime(0, now + fade);
        voice.source.stop(now + fade + 0.02);
      } catch {
        // Already stopped.
      }
    }
    voice.source.onended = null;
    const done = () => {
      voice.source.disconnect();
      voice.gain.disconnect();
    };
    if (fade === undefined) done();
    else this.clock.setTimeout(done, (fade + 0.05) * 1000);
  }

  private releaseAll(fade = 0.2) {
    for (const voice of [...this.voices]) this.release(voice, fade);
  }
}
