/**
 * Renders a whole piece through the real engine into an OfflineAudioContext, faster than real
 * time. Loaded in Chromium by scripts/measure-music.mjs (served by the Vite dev server); not
 * part of the product.
 */
import { MusicEngine, renderBank, type Clock } from "../../src/sound/music/engine.js";
import type { Note, PieceId } from "../../src/sound/music/score.js";

const still: Clock = {
  setInterval: () => 0,
  clearInterval: () => {},
  setTimeout: () => 0,
  clearTimeout: () => {},
};

export interface Rendered {
  sampleRate: number;
  left: Float32Array;
  right: Float32Array;
  notes: readonly Note[];
  duration: number;
}

export async function renderOffline(
  id: PieceId,
  seed: string,
  volume = 1,
  sampleRate = 44100,
): Promise<Rendered> {
  // Long enough for any piece and its last reverb tail.
  const length = Math.round(200 * sampleRate);
  const context = new OfflineAudioContext(2, length, sampleRate);
  const { bank, room } = await renderBank(context, false);
  const engine = new MusicEngine(context, bank, room, seed, still);
  engine.setVolume(volume);
  const piece = engine.renderPiece(id, 0.05);
  const rendered = await context.startRendering();
  const end = Math.min(length, Math.round((piece.duration + 2) * sampleRate));
  return {
    sampleRate,
    left: rendered.getChannelData(0).slice(0, end),
    right: rendered.getChannelData(1).slice(0, end),
    notes: piece.notes,
    duration: end / sampleRate,
  };
}
