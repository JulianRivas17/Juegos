// @vitest-environment jsdom
import { describe, expect, it } from "vitest";

import { SAMPLED } from "../src/sound/music/instruments.js";
import {
  FADE,
  MusicEngine,
  PIECE_LEVEL,
  POLYPHONY,
  TICK_MS,
  type Clock,
} from "../src/sound/music/engine.js";
import { playlist } from "../src/sound/music/score.js";
import { parseSettings } from "../src/sound/player.js";

/** Just enough of Web Audio to run the engine on a clock the test controls. */
class FakeContext {
  currentTime = 0;
  state = "running";
  started = 0;
  ended = 0;
  disconnected = 0;
  readonly sources = new Set<FakeSource>();
  readonly destination = node(this);
  readonly gains: ReturnType<typeof node>[] = [];
  createGain() {
    const gain = node(this);
    this.gains.push(gain);
    return gain;
  }
  createConvolver() {
    return { ...node(this), buffer: null as unknown, normalize: true };
  }
  sampleRate = 48000;
  createBuffer(_channels: number, length: number) {
    return { length, getChannelData: () => new Float32Array(length) };
  }
  createBufferSource() {
    const source = new FakeSource(this);
    this.sources.add(source);
    return source;
  }
  /** Moves the audio clock, ending every source whose stop time has passed. */
  advance(seconds: number) {
    this.currentTime += seconds;
    for (const source of [...this.sources]) {
      if (source.stopAt !== null && source.stopAt <= this.currentTime) {
        this.sources.delete(source);
        this.ended++;
        source.onended?.();
      }
    }
  }
}

/** An audio parameter that logs its automation in order. */
function param() {
  const log: [string, number, number][] = [];
  const record = (kind: string) => (value: number, time: number) => {
    log.push([kind, value, time]);
  };
  return {
    value: 1,
    log,
    setValueAtTime: record("set"),
    linearRampToValueAtTime: record("ramp"),
    setTargetAtTime: record("target"),
    cancelScheduledValues: (time: number) => {
      log.push(["cancel", 0, time]);
    },
  };
}

function node(context: FakeContext) {
  const self = {
    gain: param(),
    connect: (target: unknown) => target ?? self,
    disconnect: () => {
      context.disconnected++;
    },
  };
  return self;
}

class FakeSource {
  buffer: unknown = null;
  loop = false;
  playbackRate = param();
  startAt: number | null = null;
  stopAt: number | null = null;
  onended: (() => void) | null = null;
  constructor(private readonly context: FakeContext) {}
  connect(target: unknown) {
    return target;
  }
  disconnect() {
    this.context.disconnected++;
  }
  start(at: number) {
    this.startAt = at;
    this.context.started++;
  }
  stop(at: number) {
    this.stopAt = at;
  }
}

/** Timers that fire as the test moves time forward. */
function fakeClock(context: FakeContext) {
  let id = 0;
  const intervals = new Map<number, { run: () => void; every: number; next: number }>();
  const timeouts = new Map<number, { run: () => void; at: number }>();
  let now = 0;
  const clock: Clock = {
    setInterval: (run, ms) => (intervals.set(++id, { run, every: ms, next: now + ms }), id),
    clearInterval: (key) => void intervals.delete(key),
    setTimeout: (run, ms) => (timeouts.set(++id, { run, at: now + ms }), id),
    clearTimeout: (key) => void timeouts.delete(key),
  };
  const advance = (ms: number) => {
    const end = now + ms;
    while (now < end) {
      now = Math.min(end, now + TICK_MS);
      context.advance(TICK_MS / 1000);
      for (const [key, timeout] of [...timeouts]) {
        if (timeout.at <= now) {
          timeouts.delete(key);
          timeout.run();
        }
      }
      for (const interval of intervals.values()) {
        while (interval.next <= now) {
          interval.next += interval.every;
          interval.run();
        }
      }
    }
  };
  return { clock, advance, pending: () => intervals.size + timeouts.size };
}

function setup() {
  const context = new FakeContext();
  const buffer = context.createBuffer(1, 10);
  const bank = new Map<string, AudioBuffer>();
  for (const [instrument, pitches] of Object.entries(SAMPLED)) {
    for (const pitch of pitches)
      bank.set(`${instrument}:${pitch}`, buffer as unknown as AudioBuffer);
  }
  bank.set("drum:0", buffer as unknown as AudioBuffer);
  bank.set("drum:1", buffer as unknown as AudioBuffer);
  const timers = fakeClock(context);
  const engine = new MusicEngine(
    context as unknown as BaseAudioContext,
    bank,
    buffer as unknown as AudioBuffer,
    "test",
    timers.clock,
  );
  return { context, engine, ...timers };
}

describe("music engine", () => {
  it("never holds more voices than the cap", () => {
    const { context, engine, advance } = setup();
    engine.start("lantern");
    let most = 0;
    for (let step = 0; step < 900; step++) {
      advance(TICK_MS);
      most = Math.max(most, engine.liveVoices, context.sources.size);
    }
    expect(most).toBeGreaterThan(3);
    expect(most).toBeLessThanOrEqual(POLYPHONY);
  });

  it("stays bounded and releases every node over 90 minutes of play", () => {
    const { context, engine, advance, pending } = setup();
    engine.start();
    const samples: number[] = [];
    for (let minute = 0; minute < 90; minute++) {
      advance(60_000);
      samples.push(engine.liveVoices);
    }
    // Many pieces were played, yet the live voices never grew.
    expect(context.started).toBeGreaterThan(2000);
    expect(Math.max(...samples)).toBeLessThanOrEqual(POLYPHONY);
    // Every source that ended was also disconnected, and the timers did not pile up.
    expect(context.started - context.ended).toBeLessThanOrEqual(POLYPHONY + 5);
    expect(context.disconnected).toBeGreaterThanOrEqual(context.ended * 2);
    expect(pending()).toBeLessThanOrEqual(3);
    engine.dispose();
    expect(engine.liveVoices).toBe(0);
  });

  it("survives rapid starts and stops, ending in the last state asked for", () => {
    const { context, engine, advance } = setup();
    engine.start();
    engine.stop();
    engine.stop();
    engine.start();
    advance(FADE * 1000 + 500);
    expect(engine.state.playing).toBe(true);
    engine.stop();
    advance(500);
    engine.start();
    engine.stop();
    advance(FADE * 1000 + 500);
    expect(engine.state).toEqual({ playing: false, piece: null });
    expect(engine.liveVoices).toBe(0);
    const before = context.started;
    advance(10_000);
    expect(context.started).toBe(before);
    engine.start();
    advance(2000);
    expect(context.started).toBeGreaterThan(before);
  });

  it("plays no burst of late notes after the page slept", () => {
    const { context, engine, advance } = setup();
    engine.start("lantern");
    advance(5000);
    const before = context.started;
    // Thirty seconds pass on the audio clock with no scheduler ticks (a throttled tab).
    context.currentTime += 30;
    advance(TICK_MS);
    const burst = context.started - before;
    // Only what falls inside the look-ahead window may start: a handful of notes, not 30 s worth.
    expect(burst).toBeLessThanOrEqual(12);
  });
});

describe("sound settings with music", () => {
  it("migrates settings saved before music existed", () => {
    const old = JSON.stringify({
      muted: false,
      volume: { effects: 0.6, interface: 0.4, ambience: 0.2 },
      enabled: { effects: true, interface: false, ambience: true },
    });
    const settings = parseSettings(old);
    expect(settings.volume).toEqual({ effects: 0.6, interface: 0.4, ambience: 0.2, music: 0.35 });
    expect(settings.enabled).toEqual({
      effects: true,
      interface: false,
      ambience: true,
      music: true,
    });
  });
});

describe("music engine controls", () => {
  // Gains in the order the engine creates them: output, volume, level, ducker, then buses.
  const OUTPUT = 0;
  const VOLUME = 1;
  const LEVEL = 2;
  const DUCKER = 3;

  it("starts real notes once started, and none before", () => {
    const { context, engine, advance } = setup();
    advance(2000);
    expect(context.started).toBe(0);
    engine.start("tide");
    advance(1500);
    expect(context.started).toBeGreaterThan(0);
    expect(engine.state).toEqual({ playing: true, piece: "tide" });
    // The output fades in over the fade time.
    expect(
      context.gains[OUTPUT]!.gain.log.some(([kind, value]) => kind === "ramp" && value === 1),
    ).toBe(true);
  });

  it("passes the volume straight to its gain", () => {
    const { context, engine } = setup();
    engine.setVolume(0.4);
    engine.setVolume(0);
    const log = context.gains[VOLUME]!.gain.log.filter(([kind]) => kind === "target");
    expect(log.map(([, value]) => value)).toEqual([0.4, 0]);
  });

  it("dips under a sound effect and comes back", () => {
    const { context, engine } = setup();
    engine.duck();
    const ramps = context.gains[DUCKER]!.gain.log.filter(([kind]) => kind === "ramp");
    expect(ramps.map(([, value]) => value)).toEqual([0.45, 1]);
    expect(ramps[1]![2]).toBeGreaterThan(ramps[0]![2] + 1);
  });

  it("cancels the level queued for the next piece when skipping during the rest", () => {
    const { context, engine, advance } = setup();
    engine.start("lantern");
    // Play to the end of the piece: the next one is queued after a rest, its level set ahead.
    for (let i = 0; i < 1200 && engine.state.piece === "lantern"; i++) advance(TICK_MS);
    const queued = engine.state.piece;
    expect(queued).not.toBe("lantern");
    const target = queued === "night" ? "tide" : "night";
    engine.skip(target);
    const log = context.gains[LEVEL]!.gain.log;
    const lastCancel = log.map(([kind]) => kind).lastIndexOf("cancel");
    const after = log.slice(lastCancel + 1).filter(([kind]) => kind === "target");
    expect(lastCancel).toBeGreaterThanOrEqual(0);
    expect(after.map(([, value]) => value)).toEqual([PIECE_LEVEL[target]]);
  });

  it("never plays a hand-picked piece twice in a row, even when it led the shuffle", () => {
    const { engine, advance } = setup();
    engine.start();
    const first = engine.state.piece;
    // The piece the shuffle would play next, picked by hand now.
    const head = playlist("test:0", 6, null).find((entry, i) => i > 0 && entry.id !== first)?.id;
    // Every piece start emits a state; record each one, repeats included.
    const starts: string[] = [];
    engine.subscribe((state) => starts.push(state.piece ?? ""));
    engine.skip(head);
    for (let i = 0; i < 6000 && starts.length < 3; i++) advance(TICK_MS);
    expect(starts[0]).toBe(head);
    // The piece begun when the hand-picked one ended.
    expect(starts[1]).toBeDefined();
    expect(starts[1]).not.toBe(head);
  });
});
