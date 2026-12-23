// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

/** A stand-in engine module: records what the front end asks of it, and can fail on purpose. */
const fake = vi.hoisted(() => {
  const state = {
    renders: 0,
    fail: false,
    engines: [] as FakeEngine[],
  };
  class FakeEngine {
    playing = false;
    piece: string | null = null;
    volume = -1;
    starts: (string | undefined)[] = [];
    stops = 0;
    skips: (string | undefined)[] = [];
    private listener: ((s: { playing: boolean; piece: string | null }) => void) | null = null;
    constructor() {
      state.engines.push(this);
    }
    get state() {
      return { playing: this.playing, piece: this.piece };
    }
    subscribe(listener: (s: { playing: boolean; piece: string | null }) => void) {
      this.listener = listener;
      return () => (this.listener = null);
    }
    setVolume(value: number) {
      this.volume = value;
    }
    duck() {}
    start(piece?: string) {
      this.starts.push(piece);
      this.playing = true;
      this.piece = piece ?? "lantern";
      this.listener?.(this.state);
    }
    /** Like the real engine: still playing during the two-second fade, then reports the end. */
    stop() {
      this.stops++;
      setTimeout(() => {
        this.playing = false;
        this.listener?.(this.state);
      }, 2000);
    }
    skip(piece?: string) {
      this.skips.push(piece);
    }
  }
  return { state, FakeEngine };
});

vi.mock("../src/sound/music/engine.js", () => ({
  MusicEngine: fake.FakeEngine,
  renderBank: async () => {
    fake.state.renders++;
    if (fake.state.fail) throw new Error("no samples");
    return { bank: new Map(), room: {} };
  },
}));

class FakeContext {
  static made: FakeContext[] = [];
  state = "suspended";
  resumes = 0;
  suspends = 0;
  sampleRate = 48000;
  onstatechange: (() => void) | null = null;
  /** Whether resume() switches the clock on (false imitates a context iOS has not unlocked). */
  static unlocks = true;
  constructor() {
    FakeContext.made.push(this);
  }
  resume() {
    this.resumes++;
    if (FakeContext.unlocks) this.state = "running";
    this.onstatechange?.();
    return Promise.resolve();
  }
  suspend() {
    this.suspends++;
    this.state = "suspended";
    this.onstatechange?.();
    return Promise.resolve();
  }
}

const settle = async () => {
  for (let i = 0; i < 6; i++) await new Promise((resolve) => setTimeout(resolve, 0));
};
const gesture = () => document.dispatchEvent(new Event("pointerdown"));
const setHidden = (hidden: boolean) =>
  Object.defineProperty(document, "hidden", { configurable: true, get: () => hidden });

async function load() {
  vi.resetModules();
  const player = await import("../src/sound/player.js");
  const music = await import("../src/sound/music.js");
  return { player, music };
}

beforeEach(() => {
  FakeContext.made = [];
  FakeContext.unlocks = true;
  fake.state.renders = 0;
  fake.state.fail = false;
  fake.state.engines = [];
  localStorage.clear();
  setHidden(false);
  vi.stubGlobal("AudioContext", FakeContext);
});

afterEach(() => vi.unstubAllGlobals());

describe("music front end", () => {
  it("creates and resumes the audio context inside the gesture, before any wait", async () => {
    const { music } = await load();
    gesture();
    music.startMusic();
    // Synchronously, still inside the gesture: iOS only unlocks audio there.
    expect(FakeContext.made).toHaveLength(1);
    expect(FakeContext.made[0]?.resumes).toBe(1);
    await settle();
    expect(fake.state.engines[0]?.starts).toHaveLength(1);
    expect(music.getMusicStatus().playing).toBe(true);
  });

  it("starts after the first gesture when asked earlier, still inside that gesture", async () => {
    const { music } = await load();
    music.startMusic();
    await settle();
    expect(FakeContext.made).toHaveLength(0);
    gesture();
    expect(FakeContext.made[0]?.resumes).toBe(1);
    await settle();
    expect(music.getMusicStatus().playing).toBe(true);
  });

  it("does not report playing while the context is not running", async () => {
    FakeContext.unlocks = false;
    const { music } = await load();
    gesture();
    music.startMusic();
    await settle();
    expect(music.getMusicStatus().playing).toBe(false);
  });

  it("does not restart after skip then stop before the engine is ready", async () => {
    const { music } = await load();
    gesture();
    music.skipMusic("tide");
    music.stopMusic();
    await settle();
    expect(fake.state.engines.flatMap((engine) => engine.starts)).toEqual([]);
    expect(music.getMusicStatus().playing).toBe(false);
  });

  it("suspends instead of playing when the tab is hidden while loading", async () => {
    const { music } = await load();
    gesture();
    music.startMusic();
    setHidden(true);
    document.dispatchEvent(new Event("visibilitychange"));
    await settle();
    const context = FakeContext.made[0];
    expect(context?.state).toBe("suspended");
    expect(music.getMusicStatus().playing).toBe(false);
    setHidden(false);
    document.dispatchEvent(new Event("visibilitychange"));
    await settle();
    expect(context?.state).toBe("running");
  });

  it("suspends the context once the fade-out has finished and resumes it on start", async () => {
    vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout"] });
    try {
      const { music } = await load();
      gesture();
      music.startMusic();
      await vi.runAllTimersAsync();
      const context = FakeContext.made[0]!;
      music.stopMusic();
      expect(context.suspends).toBe(0);
      await vi.advanceTimersByTimeAsync(2500);
      expect(context.suspends).toBe(1);
      const resumes = context.resumes;
      gesture();
      music.startMusic();
      expect(context.resumes).toBeGreaterThan(resumes);
    } finally {
      vi.useRealTimers();
    }
  });

  it("publishes a failed load, lets it be retried, and leaks no rejection", async () => {
    const rejections: unknown[] = [];
    const onRejection = (event: PromiseRejectionEvent) => rejections.push(event.reason);
    window.addEventListener("unhandledrejection", onRejection);
    fake.state.fail = true;
    const { music } = await load();
    gesture();
    music.startMusic();
    await settle();
    expect(music.getMusicStatus().failed).toBe(true);
    fake.state.fail = false;
    music.retryMusic();
    await settle();
    expect(music.getMusicStatus()).toMatchObject({ failed: false, playing: true });
    window.removeEventListener("unhandledrejection", onRejection);
    expect(rejections).toEqual([]);
  });

  it("renders nothing while music is muted, off or at zero, and begins once allowed", async () => {
    const { music, player } = await load();
    for (const silence of [
      (s: ReturnType<typeof player.getSoundSettings>) => ({ ...s, muted: true }),
      (s: ReturnType<typeof player.getSoundSettings>) => ({
        ...s,
        enabled: { ...s.enabled, music: false },
      }),
      (s: ReturnType<typeof player.getSoundSettings>) => ({
        ...s,
        volume: { ...s.volume, music: 0 },
      }),
    ]) {
      music.stopMusic();
      player.updateSoundSettings(() => silence(player.parseSettings(null)));
      gesture();
      music.startMusic();
      await settle();
      expect(fake.state.renders).toBe(0);
      expect(music.getMusicStatus().playing).toBe(false);
    }
    gesture();
    player.updateSoundSettings(() => player.parseSettings(null));
    await settle();
    expect(fake.state.renders).toBe(1);
    expect(music.getMusicStatus().playing).toBe(true);
  });

  it("shows the intent at once: off as soon as stop is pressed, during the fade-out", async () => {
    const { music } = await load();
    gesture();
    music.startMusic();
    await settle();
    expect(music.getMusicStatus().playing).toBe(true);
    // The engine is still fading out, yet the switch must already read off.
    fake.state.engines[0]!.stop = () => {};
    music.stopMusic();
    expect(music.getMusicStatus().playing).toBe(false);
  });

  it("passes the music volume through, and silence when muted", async () => {
    const { music, player } = await load();
    gesture();
    music.startMusic();
    await settle();
    const engine = fake.state.engines[0]!;
    expect(engine.volume).toBeCloseTo(0.35);
    player.updateSoundSettings((s) => ({ ...s, volume: { ...s.volume, music: 0.6 } }));
    expect(engine.volume).toBeCloseTo(0.6);
    player.updateSoundSettings((s) => ({ ...s, muted: true }));
    expect(engine.volume).toBe(0);
  });

  it("reports no music where Web Audio is missing", async () => {
    vi.stubGlobal("AudioContext", undefined);
    const { music } = await load();
    gesture();
    music.startMusic();
    await settle();
    expect(music.getMusicStatus()).toMatchObject({ available: false, playing: false });
  });
});

describe("stored sound settings", () => {
  it("treats a stored non-object as empty instead of throwing", async () => {
    const { parseSettings, DEFAULT_SETTINGS } = await import("../src/sound/player.js");
    for (const raw of ["null", "42", '"text"', "[]", "true"])
      expect(parseSettings(raw)).toEqual(DEFAULT_SETTINGS);
    localStorage.setItem("bgp.sound.v1", "null");
    vi.resetModules();
    await expect(import("../src/sound/player.js")).resolves.toBeDefined();
  });
});
