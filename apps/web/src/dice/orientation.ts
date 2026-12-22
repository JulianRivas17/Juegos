/** Which way a CSS cube must be turned to roll each value face up. */
export type DieValue = 1 | 2 | 3 | 4 | 5 | 6;
export const DIE_VALUES: readonly DieValue[] = [1, 2, 3, 4, 5, 6];

export interface Rotation {
  readonly rotateX: number;
  readonly rotateY: number;
}

export type Vector = readonly [number, number, number];

/** Outward normal of each face on the unturned cube (CSS axes: y down, z to the viewer). */
export const FACE_NORMALS: Readonly<Record<DieValue, Vector>> = {
  1: [0, 0, 1],
  2: [1, 0, 0],
  3: [0, -1, 0],
  4: [0, 1, 0],
  5: [-1, 0, 0],
  6: [0, 0, -1],
};

/** Turns that lay each face upward, where a real die shows its result. */
const RESTING: Readonly<Record<DieValue, Rotation>> = {
  1: { rotateX: 90, rotateY: 0 },
  2: { rotateX: 90, rotateY: -90 },
  3: { rotateX: 0, rotateY: 0 },
  4: { rotateX: 180, rotateY: 0 },
  5: { rotateX: 90, rotateY: 90 },
  6: { rotateX: -90, rotateY: 0 },
};

/** The outward direction of the face that counts as the result. */
export const UP: Vector = [0, -1, 0];

/** Full turns are added per throw so every roll tumbles, then lands on `value`. */
export function dieRotation(value: DieValue, throwIndex: number, spin: 1 | -1 = 1): Rotation {
  const base = RESTING[value];
  return {
    rotateX: base.rotateX + 720 * throwIndex,
    rotateY: base.rotateY + 360 * throwIndex * spin,
  };
}

/** Applies `rotateX(a) rotateY(b)` as CSS composes it: Y first, then X. */
export function rotateVector([x, y, z]: Vector, { rotateX, rotateY }: Rotation): Vector {
  const a = (rotateX * Math.PI) / 180;
  const b = (rotateY * Math.PI) / 180;
  const x1 = x * Math.cos(b) + z * Math.sin(b);
  const z1 = -x * Math.sin(b) + z * Math.cos(b);
  return [x1, y * Math.cos(a) - z1 * Math.sin(a), y * Math.sin(a) + z1 * Math.cos(a)];
}
