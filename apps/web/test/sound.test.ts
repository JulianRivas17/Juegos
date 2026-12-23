// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

/** A stand-in for Howler that records what the player asks of it. */
const fake = vi.hoisted(() => {
  const state = {
    created: [] as { src: string[]; plays: number; volume: number; playing: boolean }[],
    failLoad: false,
  };
  class Howl {
    record: (typeof state.created)[number];
    private listeners = new Map<string, () => void>();
    constructor(options: { src: string[]; onload?: () => void; onloaderror?: () => void }) {
      this.record = { src: options.src, plays: 0, volume: 1, playing: false };
      state.created.push(this.record);
      const fail = state.failLoad;
      queueMicrotask(() => (fail ? options.onloaderror?.() : options.onload?.()));
    }
    play() {
      this.record.plays++;
      this.record.playing = true;
      return 1;
    }
    pause() {
      this.record.playing = false;
      return this;
    }
    playing() {
      return this.record.playing;
    }
    volume(value?: number) {
      if (value !== undefined) this.record.volume = value;
      return this.record.volume;
    }
    unload() {}
    on(event: string, listener: () => void) {
      this.listeners.set(event, listener);
      return this;
    }
  }
  return { state, Howl };
});

vi.mock("howler", () => ({ Howl: fake.Howl, Howler: {} }));

async function load() {
  vi.resetModules();
  return import("../src/sound/player.js");
}

const flush = () => new Promise((resolve) => setTimeout(resolve, 0));

beforeEach(() => {
  vi.doMock("howler", () => ({ Howl: fake.Howl, Howler: {} }));
  fake.state.created.length = 0;
  fake.state.failLoad = false;
  localStorage.clear();
});

afterEach(() => vi.restoreAllMocks());

describe("sound player", () => {
  it("creates one sea loop however many times it is started at once", async () => {
    const player = await load();
    player.updateSoundSettings((s) => ({ ...s, enabled: { ...s.enabled, ambience: true } }));
    await Promise.all([player.playSound("sea"), player.playSound("sea"), player.startAmbience()]);
    await flush();
    const seas = fake.state.created.filter((h) => h.src[0]?.includes("sea"));
    expect(seas).toHaveLength(1);
    expect(seas[0]?.plays).toBe(1);
  });

  it("stays silent when muted while the sound was still loading", async () => {
    const player = await load();
    const pending = player.playSound("dice");
    player.updateSoundSettings((s) => ({ ...s, muted: true }));
    await pending;
    await flush();
    expect(fake.state.created.flatMap((h) => (h.plays > 0 ? [h] : []))).toHaveLength(0);
  });

  it("starts saved ambience on the first user gesture after a reload", async () => {
    localStorage.setItem(
      "bgp.sound.v1",
      JSON.stringify({ enabled: { effects: true, interface: true, ambience: true } }),
    );
    await load();
    await flush();
    expect(fake.state.created).toHaveLength(0);
    document.dispatchEvent(new Event("pointerdown"));
    await flush();
    await flush();
    const sea = fake.state.created.find((h) => h.src[0]?.includes("sea"));
    expect(sea?.plays).toBe(1);
  });

  it("keeps working when local storage refuses writes", async () => {
    const player = await load();
    vi.spyOn(Storage.prototype, "setItem").mockImplementation(() => {
      throw new Error("quota");
    });
    expect(() => player.updateSoundSettings((s) => ({ ...s, muted: true }))).not.toThrow();
    expect(player.getSoundSettings().muted).toBe(true);
  });

  it("recovers from a failed Howler download on the next play", async () => {
    vi.doMock("howler", () => {
      throw new Error("network down");
    });
    const player = await load();
    await expect(player.playSound("dice")).resolves.toBeUndefined();
    // The download really failed: nothing was created.
    expect(fake.state.created).toHaveLength(0);
    vi.doMock("howler", () => ({ Howl: fake.Howl, Howler: {} }));
    await player.playSound("dice");
    await flush();
    expect(fake.state.created.filter((h) => h.plays > 0)).toHaveLength(1);
  });

  it("dips the music under important sounds only", async () => {
    const player = await load();
    const duck = vi.fn();
    player.setMusicDuck(duck);
    await player.playSound("card");
    expect(duck).not.toHaveBeenCalled();
    for (const id of ["dice", "robber", "award", "victory"] as const) await player.playSound(id);
    expect(duck).toHaveBeenCalledTimes(4);
  });

  it("retries a sound whose file failed to load", async () => {
    const player = await load();
    fake.state.failLoad = true;
    await expect(player.playSound("card")).resolves.toBeUndefined();
    await flush();
    fake.state.failLoad = false;
    await player.playSound("card");
    await flush();
    expect(fake.state.created.length).toBe(2);
    expect(fake.state.created.at(-1)?.plays).toBe(1);
  });
});
