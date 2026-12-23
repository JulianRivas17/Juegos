/**
 * Plays registry sounds through Howler with per-category volume and mute, saved locally.
 * Howler itself loads on the first play, which always follows a user gesture, so the audio
 * context starts unlocked. Ambience stays off until the player turns it on.
 */
import { useSyncExternalStore } from "react";

import { SOUNDS, SOUND_CATEGORIES, type SoundCategory, type SoundId } from "./registry.js";

export interface SoundSettings {
  muted: boolean;
  volume: Record<SoundCategory, number>;
  enabled: Record<SoundCategory, boolean>;
}

export const STORAGE_KEY = "bgp.sound.v1";

export const DEFAULT_SETTINGS: SoundSettings = {
  muted: false,
  // Music is on but low: every effect stays clearly above it.
  volume: { effects: 0.8, interface: 0.7, ambience: 0.5, music: 0.35 },
  enabled: { effects: true, interface: true, ambience: false, music: true },
};

const clamp = (value: unknown, fallback: number) =>
  typeof value === "number" && Number.isFinite(value) ? Math.min(1, Math.max(0, value)) : fallback;

/** Reads stored settings, repairing anything missing or malformed. */
export function parseSettings(raw: string | null): SoundSettings {
  let stored: Partial<SoundSettings> = {};
  try {
    const parsed: unknown = raw ? JSON.parse(raw) : null;
    // Only a plain object can hold settings; "null", numbers, strings and arrays count as empty.
    if (typeof parsed === "object" && parsed !== null && !Array.isArray(parsed)) {
      stored = parsed as Partial<SoundSettings>;
    }
  } catch {
    stored = {};
  }
  const volume = { ...DEFAULT_SETTINGS.volume };
  const enabled = { ...DEFAULT_SETTINGS.enabled };
  for (const category of SOUND_CATEGORIES) {
    volume[category] = clamp(stored.volume?.[category], volume[category]);
    if (typeof stored.enabled?.[category] === "boolean")
      enabled[category] = stored.enabled[category];
  }
  return { muted: stored.muted === true, volume, enabled };
}

/** Final gain for a sound under the given settings, 0 when it must stay silent. */
export function gainFor(id: SoundId, settings: SoundSettings): number {
  const { category, volume } = SOUNDS[id];
  if (settings.muted || !settings.enabled[category]) return 0;
  return volume * settings.volume[category];
}

type HowlerModule = typeof import("howler");

const storage = (): Storage | null => {
  try {
    return typeof localStorage === "undefined" ? null : localStorage;
  } catch {
    return null;
  }
};

let settings = parseSettings(storage()?.getItem(STORAGE_KEY) ?? null);
const listeners = new Set<() => void>();

type Howl = import("howler").Howl;
let howler: Promise<HowlerModule> | null = null;
/** One load per sound, shared by every caller; dropped on failure so the next use retries. */
const loads = new Map<SoundId, Promise<Howl | null>>();
const ready = new Map<SoundId, Howl>();
/** Loops that have been started, so concurrent callers never start a second one. */
const looping = new Set<SoundId>();

const isLoop = (id: SoundId) => "loop" in SOUNDS[id];

function loadHowler(): Promise<HowlerModule> {
  howler ??= import("howler").catch((error: unknown) => {
    howler = null;
    throw error;
  });
  return howler;
}

function howlFor(id: SoundId): Promise<Howl | null> {
  let load = loads.get(id);
  if (!load) {
    load = loadHowler()
      .then(
        ({ Howl }) =>
          new Promise<Howl | null>((resolve) => {
            const spec: { src: string; loop?: boolean } = SOUNDS[id];
            const howl: Howl = new Howl({
              src: [spec.src],
              loop: spec.loop ?? false,
              preload: true,
              onload: () => {
                ready.set(id, howl);
                resolve(howl);
              },
              onloaderror: () => {
                howl.unload();
                resolve(null);
              },
            });
          }),
      )
      .catch(() => null)
      .then((howl) => {
        if (!howl) loads.delete(id);
        return howl;
      });
    loads.set(id, load);
  }
  return load;
}

/** Brings every loaded loop in line with the settings: playing, paused, at the right volume. */
function syncLoops() {
  for (const [id, howl] of ready) {
    const gain = gainFor(id, settings);
    howl.volume(gain);
    if (!isLoop(id)) continue;
    if (gain === 0) {
      howl.pause();
      looping.delete(id);
    } else if (!looping.has(id)) {
      looping.add(id);
      howl.play();
    }
  }
}

function save() {
  try {
    storage()?.setItem(STORAGE_KEY, JSON.stringify(settings));
  } catch {
    // Private mode or a full quota: the settings still apply for this visit.
  }
}

/** Settings changes, for players outside this module (the music). */
export function subscribeSoundSettings(listener: () => void): () => void {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

/** The music level the settings allow, 0 when muted or switched off. */
export function musicGain(current: SoundSettings = settings): number {
  return current.muted || !current.enabled.music ? 0 : current.volume.music;
}

/** Sounds the music makes room for. */
const DUCKING: ReadonlySet<SoundId> = new Set(["dice", "robber", "award", "victory"]);
let duck: (() => void) | null = null;

/** The music registers how to dip itself; this module never loads the music on its own. */
export function setMusicDuck(handler: (() => void) | null): void {
  duck = handler;
}

export function getSoundSettings(): SoundSettings {
  return settings;
}

export function updateSoundSettings(change: (current: SoundSettings) => SoundSettings): void {
  settings = parseSettings(JSON.stringify(change(settings)));
  save();
  syncLoops();
  // Turning ambience on starts it; the click that did so has already unlocked audio.
  if (gainFor("sea", settings) > 0) void startAmbience();
  listeners.forEach((listener) => listener());
}

/** Plays a sound if the settings allow it. Never rejects: a sound that cannot play is skipped. */
export async function playSound(id: SoundId): Promise<void> {
  if (gainFor(id, settings) === 0) return;
  if (isLoop(id) && looping.has(id)) return;
  const howl = await howlFor(id);
  // The settings may have changed while the file loaded.
  const gain = gainFor(id, settings);
  if (!howl || gain === 0) return;
  if (DUCKING.has(id)) duck?.();
  howl.volume(gain);
  if (isLoop(id)) {
    if (looping.has(id)) return;
    looping.add(id);
  }
  howl.play();
}

export function startAmbience(): Promise<void> {
  return playSound("sea");
}

// Ambience saved as on cannot start before the visitor interacts (browsers keep audio locked),
// so it waits for the first press or key.
if (typeof document !== "undefined" && gainFor("sea", settings) > 0) {
  const first = () => {
    document.removeEventListener("pointerdown", first, true);
    document.removeEventListener("keydown", first, true);
    void startAmbience();
  };
  document.addEventListener("pointerdown", first, true);
  document.addEventListener("keydown", first, true);
}

export function useSoundSettings(): SoundSettings {
  return useSyncExternalStore(
    (listener) => {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
    getSoundSettings,
    getSoundSettings,
  );
}
