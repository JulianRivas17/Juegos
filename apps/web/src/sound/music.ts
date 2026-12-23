/**
 * Background music for matches. This small module is all that loads up front; the engine and
 * its instruments arrive only when music is first wanted and allowed by the settings.
 *
 *   startMusic()   asks for music: fades in over about two seconds. While music is already
 *                  playing it changes nothing, unless a piece is named, which plays that piece.
 *   stopMusic()    fades out over about two seconds; safe to call repeatedly or mid-fade.
 *
 * Browsers, iOS above all, only let audio start inside a user gesture, so the audio context is
 * created and resumed synchronously in the gesture (or in startMusic when called from one);
 * the slower loading happens afterwards.
 */
import { useSyncExternalStore } from "react";

import { musicGain, setMusicDuck, subscribeSoundSettings } from "./player.js";
import type { MusicEngine } from "./music/engine.js";
import type { PieceId } from "./music/score.js";

export type { PieceId } from "./music/score.js";
export { PIECE_IDS } from "./music/score.js";

export interface MusicStatus {
  /** The music is wanted, allowed by the settings and actually sounding. */
  playing: boolean;
  piece: PieceId | null;
  /** False when the browser has no Web Audio. */
  available: boolean;
  /** The engine could not be prepared; retryMusic() tries again. */
  failed: boolean;
}

let status: MusicStatus = { playing: false, piece: null, available: true, failed: false };
const listeners = new Set<() => void>();

let wanted = false;
let request: PieceId | undefined;
let context: AudioContext | null = null;
let loading: Promise<MusicEngine | null> | null = null;
let engine: MusicEngine | null = null;
let gestured = false;

const allowed = () => musicGain() > 0;
const hidden = () => typeof document !== "undefined" && document.hidden;

/** Recomputes the status from the facts, so it never claims more than is true. */
function publish(next: Partial<MusicStatus> = {}) {
  const sounding =
    wanted && allowed() && context?.state === "running" && (engine?.state.playing ?? false);
  status = {
    ...status,
    ...next,
    playing: sounding,
    piece: sounding ? (engine?.state.piece ?? null) : null,
  };
  listeners.forEach((listener) => listener());
}

function createContext(): AudioContext | null {
  const Context =
    typeof window === "undefined"
      ? undefined
      : (window.AudioContext ??
        (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext);
  if (!Context) return null;
  try {
    const created = new Context({ latencyHint: "playback" });
    created.onstatechange = () => publish();
    return created;
  } catch {
    return null;
  }
}

/** Synchronous: creates the context if needed and wakes it, unless the tab is hidden. */
function wake(): AudioContext | null {
  context ??= createContext();
  if (!context) {
    publish({ available: false });
    return null;
  }
  if (hidden()) void context.suspend().catch(() => {});
  else if (context.state !== "running") void context.resume().catch(() => {});
  return context;
}

/** Loads the engine once; a failure is published and forgotten so a retry starts afresh. */
function load(audio: AudioContext): Promise<MusicEngine | null> {
  loading ??= (async () => {
    const { MusicEngine: Engine, renderBank } = await import("./music/engine.js");
    const { bank, room } = await renderBank(audio);
    // Each step in its own task, so none of them holds the page for long.
    await new Promise<void>((resolve) => setTimeout(resolve, 0));
    const created = new Engine(audio, bank, room, `table-${Date.now() % 100000}`);
    created.subscribe((state) => {
      // Once a fade-out has finished and nobody wants music, the audio clock can rest.
      if (!state.playing && !wanted) void audio.suspend().catch(() => {});
      publish();
    });
    setMusicDuck(() => created.duck());
    engine = created;
    publish({ failed: false });
    return created;
  })().catch(() => {
    loading = null;
    publish({ failed: true });
    return null;
  });
  return loading;
}

/** Starts or keeps music going if it is wanted and allowed; never sounds before a gesture. */
function begin() {
  if (!wanted || !allowed() || !gestured) return publish();
  const audio = wake();
  if (!audio) return;
  void load(audio).then((ready) => {
    if (!ready || !wanted || !allowed()) return publish();
    if (hidden()) void audio.suspend().catch(() => {});
    ready.setVolume(musicGain());
    ready.start(request);
    request = undefined;
    publish();
  });
}

function onGesture() {
  gestured = true;
  // An interrupted or suspended context (iOS calls, other apps) comes back on the next press.
  if (wanted) begin();
}

if (typeof document !== "undefined") {
  for (const type of ["pointerdown", "keydown", "touchend"]) {
    document.addEventListener(type, onGesture, true);
  }
  // A hidden tab sleeps: suspending the audio clock means the scheduler simply resumes where it
  // was, with no late notes to catch up on.
  document.addEventListener("visibilitychange", () => {
    if (!context) return;
    if (document.hidden) void context.suspend().catch(() => {});
    else if (wanted && allowed()) void context.resume().catch(() => {});
  });
}

subscribeSoundSettings(() => {
  engine?.setVolume(musicGain());
  if (!wanted) return publish();
  // Muted, off or at zero: stop the scheduler; allowed again: carry on.
  if (allowed()) begin();
  else engine?.stop();
  publish();
});

export function startMusic(piece?: PieceId): void {
  wanted = true;
  if (piece) request = piece;
  if (engine && piece && engine.state.playing) {
    engine.skip(piece);
    request = undefined;
  }
  begin();
}

export function stopMusic(): void {
  wanted = false;
  request = undefined;
  engine?.stop();
  publish();
}

/** Moves on to another piece now (or the next one in the shuffle). */
export function skipMusic(piece?: PieceId): void {
  if (!wanted || !engine) return startMusic(piece);
  engine.skip(piece);
  publish();
}

/** Tries again after a failed load. */
export function retryMusic(): void {
  publish({ failed: false });
  begin();
}

export function getMusicStatus(): MusicStatus {
  return status;
}

export function useMusic(): MusicStatus {
  return useSyncExternalStore(
    (listener) => {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
    getMusicStatus,
    getMusicStatus,
  );
}
