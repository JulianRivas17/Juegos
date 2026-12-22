/** Fixed board data from Appendix A of the rules specification. */
import type { Resource, Terrain } from "./constants.js";
import type { EdgeDirection, VertexDirection } from "./geometry.js";
import type { HarborType } from "./types.js";

export const HARBOR_POSITIONS: readonly (readonly [number, number, EdgeDirection, HarborType])[] = [
  [0, -2, "NW", "generic"],
  [1, -2, "NE", "grain"],
  [2, -1, "NE", "ore"],
  [2, 0, "E", "generic"],
  [1, 1, "SE", "wool"],
  [-1, 2, "SE", "generic"],
  [-2, 2, "SW", "generic"],
  [-2, 1, "W", "brick"],
  [-1, -1, "W", "lumber"],
];

type Tile = readonly [Terrain, number | null];

export const BEGINNER_ROWS: readonly { r: number; firstQ: number; tiles: readonly Tile[] }[] = [
  {
    r: -2,
    firstQ: 0,
    tiles: [
      ["mountains", 10],
      ["pasture", 2],
      ["forest", 9],
    ],
  },
  {
    r: -1,
    firstQ: -1,
    tiles: [
      ["fields", 12],
      ["hills", 6],
      ["pasture", 4],
      ["hills", 10],
    ],
  },
  {
    r: 0,
    firstQ: -2,
    tiles: [
      ["fields", 9],
      ["forest", 11],
      ["desert", null],
      ["forest", 3],
      ["mountains", 8],
    ],
  },
  {
    r: 1,
    firstQ: -2,
    tiles: [
      ["forest", 8],
      ["mountains", 3],
      ["fields", 4],
      ["pasture", 5],
    ],
  },
  {
    r: 2,
    firstQ: -2,
    tiles: [
      ["hills", 5],
      ["fields", 6],
      ["pasture", 11],
    ],
  },
];

type Spot = readonly [number, number];
type VertexSpot = readonly [...Spot, VertexDirection];
type EdgeSpot = readonly [...Spot, EdgeDirection];

interface BeginnerPosition {
  /** This settlement grants the starting resources. */
  starred: VertexSpot;
  other: VertexSpot;
  roads: readonly [EdgeSpot, EdgeSpot];
  resources: readonly Resource[];
}

export const BEGINNER_POSITIONS: readonly BeginnerPosition[] = [
  {
    starred: [-1, -1, "SE"],
    other: [1, 0, "SE"],
    roads: [
      [-1, 0, "NW"],
      [1, 0, "E"],
    ],
    resources: ["grain", "brick", "lumber"],
  },
  {
    starred: [-1, 1, "SE"],
    other: [2, -2, "S"],
    roads: [
      [-1, 2, "NE"],
      [2, -2, "SW"],
    ],
    resources: ["ore", "grain", "grain"],
  },
  {
    starred: [-2, 1, "SE"],
    other: [0, 1, "SE"],
    roads: [
      [-2, 2, "NE"],
      [0, 1, "E"],
    ],
    resources: ["lumber", "ore", "brick"],
  },
  {
    starred: [-2, 0, "SE"],
    other: [0, -2, "SE"],
    roads: [
      [-2, 1, "NE"],
      [0, -1, "NE"],
    ],
    resources: ["grain", "lumber", "lumber"],
  },
];
