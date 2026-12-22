import { describe, expect, it } from "vitest";

import {
  DIE_VALUES,
  FACE_NORMALS,
  UP,
  dieRotation,
  rotateVector,
  type DieValue,
} from "../src/dice/orientation.js";

const faceUp = (value: DieValue, throwIndex: number, spin: 1 | -1): DieValue[] =>
  DIE_VALUES.filter((face) => {
    const turned = rotateVector(FACE_NORMALS[face], dieRotation(value, throwIndex, spin));
    return turned.every((component, axis) => Math.abs(component - UP[axis]!) < 1e-9);
  });

const pairs = DIE_VALUES.flatMap((first) => DIE_VALUES.map((second) => [first, second] as const));

describe("die orientation", () => {
  it.each(pairs)("lands %i and %i face up on every throw", (first, second) => {
    for (const throwIndex of [0, 1, 2, 7]) {
      expect(faceUp(first, throwIndex, 1)).toEqual([first]);
      expect(faceUp(second, throwIndex, -1)).toEqual([second]);
    }
  });

  it("keeps opposite faces summing to seven", () => {
    for (const face of DIE_VALUES) {
      const opposite = FACE_NORMALS[(7 - face) as DieValue];
      expect(FACE_NORMALS[face].map((v, i) => v + opposite[i]!)).toEqual([0, 0, 0]);
    }
  });

  it("turns at least one full revolution between throws", () => {
    for (const value of DIE_VALUES) {
      const before = dieRotation(value, 1);
      const after = dieRotation(value, 2);
      expect(Math.abs(after.rotateX - before.rotateX)).toBeGreaterThanOrEqual(360);
    }
  });
});
