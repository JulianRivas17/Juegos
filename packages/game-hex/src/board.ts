import { shuffle, type RngState, nextInt } from "@bgp/game-core";

import { BEGINNER_ROWS, HARBOR_POSITIONS } from "./beginner.js";
import { TERRAINS, TERRAIN_COUNTS, type Terrain } from "./constants.js";
import { HEX_IDS, edgeId, hexId, hexNeighbors, type HexId } from "./geometry.js";
import type { Board, BoardLayout, Harbor, HarborType, HexTile } from "./types.js";

/** Letter order A-R of the standard number tokens. */
export const TOKEN_SEQUENCE: readonly number[] = [
  5, 2, 6, 3, 8, 10, 9, 12, 11, 4, 8, 10, 9, 4, 5, 6, 3, 11,
];

/** Both rings counterclockwise on screen, starting at the top-left corner. */
const OUTER_RING: readonly (readonly [number, number])[] = [
  [0, -2],
  [-1, -1],
  [-2, 0],
  [-2, 1],
  [-2, 2],
  [-1, 2],
  [0, 2],
  [1, 1],
  [2, 0],
  [2, -1],
  [2, -2],
  [1, -2],
];
const INNER_RING: readonly (readonly [number, number])[] = [
  [0, -1],
  [-1, 0],
  [-1, 1],
  [0, 1],
  [1, 0],
  [1, -1],
];

/** Hexes in spiral order from one of the six corners, ending at the center. */
export function spiralFrom(corner: number): HexId[] {
  const rotate = <T>(ring: readonly T[], steps: number): T[] => [
    ...ring.slice(steps),
    ...ring.slice(0, steps),
  ];
  return [...rotate(OUTER_RING, 2 * corner), ...rotate(INNER_RING, corner), [0, 0] as const].map(
    ([q, r]) => hexId(q, r),
  );
}

/** Places the letter-ordered tokens along the spiral, skipping the desert. */
export function spiralTokens(
  terrain: Readonly<Record<HexId, Terrain>>,
  corner: number,
): Record<HexId, number | null> {
  const tokens: Record<HexId, number | null> = {};
  let next = 0;
  for (const hex of spiralFrom(corner)) {
    tokens[hex] = terrain[hex] === "desert" ? null : (TOKEN_SEQUENCE[next++] as number);
  }
  return tokens;
}

export function hasAdjacentRedNumbers(tokens: Readonly<Record<HexId, number | null>>): boolean {
  const isRed = (hex: HexId) => tokens[hex] === 6 || tokens[hex] === 8;
  return HEX_IDS.some((hex) => isRed(hex) && hexNeighbors(hex).some(isRed));
}

function harbors(types: readonly HarborType[]): Harbor[] {
  return HARBOR_POSITIONS.map(([q, r, direction], index) => ({
    edge: edgeId(q, r, direction),
    type: types[index] as HarborType,
  }));
}

function beginnerBoard(): Board {
  const hexes: Record<HexId, HexTile> = {};
  for (const { r, firstQ, tiles } of BEGINNER_ROWS) {
    tiles.forEach(([terrain, token], index) => {
      hexes[hexId(firstQ + index, r)] = { terrain, token };
    });
  }
  return { hexes, harbors: harbors(HARBOR_POSITIONS.map((position) => position[3])) };
}

export function createBoard(layout: BoardLayout, rng: RngState): { board: Board } {
  if (layout === "beginner") return { board: beginnerBoard() };

  const terrainPool = TERRAINS.flatMap((terrain) =>
    Array<Terrain>(TERRAIN_COUNTS[terrain]).fill(terrain),
  );
  const shuffledTerrain = shuffle(terrainPool, rng);
  const shuffledHarbors = shuffle(
    HARBOR_POSITIONS.map((position) => position[3]),
    shuffledTerrain.state,
  );
  const terrain: Record<HexId, Terrain> = {};
  HEX_IDS.forEach((hex, index) => {
    terrain[hex] = shuffledTerrain.items[index] as Terrain;
  });

  let state = shuffledHarbors.state;
  let tokens: Record<HexId, number | null>;
  if (layout === "standard") {
    tokens = spiralTokens(terrain, nextInt(state, 6).value);
  } else {
    do {
      const shuffled = shuffle(TOKEN_SEQUENCE, state);
      state = shuffled.state;
      let next = 0;
      tokens = {};
      for (const hex of HEX_IDS) {
        tokens[hex] = terrain[hex] === "desert" ? null : (shuffled.items[next++] as number);
      }
    } while (hasAdjacentRedNumbers(tokens));
  }

  const hexes: Record<HexId, HexTile> = {};
  for (const hex of HEX_IDS) {
    hexes[hex] = { terrain: terrain[hex] as Terrain, token: tokens[hex] ?? null };
  }
  return { board: { hexes, harbors: harbors(shuffledHarbors.items) } };
}
