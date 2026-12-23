import { describe, expect, it } from "vitest";

import {
  DESIGNS,
  PIECE_IDS,
  RANGES,
  composePiece,
  playlist,
  sustained,
  type Piece,
} from "../src/sound/music/score.js";

const SEEDS = ["table-1", "table-2", "harbor", "a", "b", "c", "d", "e"];
const pieces = (): Piece[] =>
  SEEDS.flatMap((seed) => PIECE_IDS.map((id) => composePiece(id, seed)));
const pc = (value: number) => ((value % 12) + 12) % 12;

describe("music score", () => {
  it("is the same for the same seed and varies between seeds", () => {
    for (const id of PIECE_IDS) {
      expect(composePiece(id, "x")).toEqual(composePiece(id, "x"));
    }
    const variants = new Set(
      SEEDS.map((seed) => JSON.stringify(composePiece("lantern", seed).notes)),
    );
    expect(variants.size).toBeGreaterThan(1);
  });

  it("keeps every note in its instrument's range and in the piece's mode", () => {
    for (const piece of pieces()) {
      for (const note of piece.notes) {
        const [low, high] = RANGES[note.instrument];
        expect(note.midi, `${piece.id} ${note.instrument}`).toBeGreaterThanOrEqual(low);
        expect(note.midi, `${piece.id} ${note.instrument}`).toBeLessThanOrEqual(high);
        if (note.instrument !== "drum") {
          expect([...piece.mode, ...piece.chromatic], `${piece.id} ${note.midi}`).toContain(
            pc(note.midi),
          );
        }
        expect(note.velocity).toBeGreaterThan(0);
        expect(note.velocity).toBeLessThanOrEqual(1);
      }
    }
  });

  it("ends every phrase on its cadence tone", () => {
    for (const piece of pieces()) {
      expect(piece.phrases.length).toBeGreaterThanOrEqual(4);
      for (const phrase of piece.phrases) expect(pc(phrase.last), piece.id).toBe(phrase.cadence);
    }
  });

  it("never sounds a semitone against another held voice", () => {
    let compared = 0;
    for (const piece of pieces()) {
      const held = piece.notes.filter((note) => sustained(piece, note));
      for (let i = 0; i < held.length; i++) {
        for (let j = i + 1; j < held.length; j++) {
          const a = held[i]!;
          const b = held[j]!;
          const overlap =
            Math.min(a.start + a.duration, b.start + b.duration) - Math.max(a.start, b.start);
          if (overlap <= 0.05) continue;
          compared++;
          const interval = Math.abs(a.midi - b.midi);
          expect(
            [1, 11, 13],
            `${piece.id} ${a.midi}/${b.midi} at ${a.start.toFixed(2)}`,
          ).not.toContain(interval);
        }
      }
    }
    // The check really ran over melody, bass and drone overlapping each other.
    expect(compared).toBeGreaterThan(500);
  });

  it("would notice a clash if one were written", () => {
    const piece = composePiece("night", "probe");
    const drone = piece.notes.find((note) => note.voice === "drone")!;
    const clash = { ...drone, midi: drone.midi + 1, voice: "melody" as const };
    expect(sustained(piece, clash)).toBe(true);
    expect(Math.abs(clash.midi - drone.midi)).toBe(1);
  });

  it("fills every bar exactly and keeps the tempo in range", () => {
    for (const id of PIECE_IDS) {
      const design = DESIGNS[id];
      expect(design.bpm).toBeGreaterThanOrEqual(60);
      expect(design.bpm).toBeLessThanOrEqual(100);
      for (const section of Object.values(design.sections)) {
        for (const bar of section.melody.split("|")) {
          const units = bar
            .trim()
            .split(/\s+/)
            .reduce((sum, token) => sum + Number(token.split("-")[1]), 0);
          expect(units, `${id}: ${bar}`).toBe(design.bar);
        }
        expect(section.chords.split(/\s+/)).toHaveLength(section.melody.split("|").length);
      }
      const piece = composePiece(id, "len");
      expect(piece.duration).toBeGreaterThan(45);
      expect(piece.duration).toBeLessThan(200);
    }
  });

  it("never plays a piece twice in a row and rests 6 to 15 s between pieces", () => {
    for (const seed of SEEDS) {
      const list = playlist(seed, 60, "lantern");
      expect(list[0]?.id).not.toBe("lantern");
      for (let i = 1; i < list.length; i++) expect(list[i]?.id).not.toBe(list[i - 1]?.id);
      for (const { rest } of list) {
        expect(rest).toBeGreaterThanOrEqual(6);
        expect(rest).toBeLessThanOrEqual(15);
      }
      expect(new Set(list.map((entry) => entry.id)).size).toBe(3);
    }
  });
});
