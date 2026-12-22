/**
 * The shape of one island, derived only from the hexes it holds: corners, paths, coast,
 * the order tiles are dealt in and the view that frames it. Nothing here assumes a radius.
 */
import {
  edgeBetween,
  hexId,
  vertexId,
  type EdgeId,
  type HexId,
  type VertexId,
} from "@bgp/game-hex/board";

import {
  HEX_RADIUS,
  VERTEX_DIRECTIONS,
  edgeGeometry,
  hexAxial,
  hexCenter,
  type Point,
} from "./coordinates.js";

export interface ViewBox {
  readonly x: number;
  readonly y: number;
  readonly width: number;
  readonly height: number;
}

export interface Island {
  readonly hexes: readonly HexId[];
  readonly vertices: readonly VertexId[];
  readonly edges: readonly EdgeId[];
  /** Hexes touching the sea. */
  readonly coastal: ReadonlySet<HexId>;
  /** Outer ring first, counterclockwise from the top left, like the number tokens are laid. */
  readonly spiral: readonly HexId[];
  /** Back to front, so each tile hides the side of the one behind it. */
  readonly depth: readonly HexId[];
  /** Corner radius of the flat-topped wooden frame that holds the sea. */
  readonly seaRadius: number;
  readonly wideView: ViewBox;
  /** Phones trim the open sea so the numbers stay legible. */
  readonly compactView: ViewBox;
  /** Unit vector away from the land, for a path on the coast. */
  outward(edge: EdgeId): Point;
}

const NEIGHBORS = [
  [1, 0],
  [1, -1],
  [0, -1],
  [-1, 0],
  [-1, 1],
  [0, 1],
] as const;

const cache = new Map<string, Island>();

export function islandOf(hexes: readonly HexId[]): Island {
  const key = [...hexes].sort().join(" ");
  let island = cache.get(key);
  if (!island) {
    island = buildIsland(hexes);
    cache.set(key, island);
  }
  return island;
}

function buildIsland(hexList: readonly HexId[]): Island {
  const hexes = [...hexList];
  const land = new Set(hexes);
  const vertices = new Set<VertexId>();
  const edgeLand = new Map<EdgeId, HexId[]>();
  for (const hex of hexes) {
    const { q, r } = hexAxial(hex);
    const corners = VERTEX_DIRECTIONS.map((direction) => vertexId(q, r, direction));
    corners.forEach((corner) => vertices.add(corner));
    corners.forEach((corner, i) => {
      const edge = edgeBetween(corner, corners[(i + 1) % corners.length] as VertexId);
      edgeLand.set(edge, [...(edgeLand.get(edge) ?? []), hex]);
    });
  }
  const coastal = new Set(
    hexes.filter((hex) => {
      const { q, r } = hexAxial(hex);
      return NEIGHBORS.some(([dq, dr]) => !land.has(hexId(q + dq, r + dr)));
    }),
  );

  const centers = hexes.map(hexCenter);
  const extent = Math.max(...centers.map(({ x, y }) => Math.hypot(x, y)), 0);
  // The frame clears the outermost tiles by almost three hexes: room for the coast and harbors.
  const seaRadius = Math.round(extent + 2.94 * HEX_RADIUS);
  const flat = (seaRadius * Math.sqrt(3)) / 2;
  const frameDepth = 30;
  const wideView = {
    x: -seaRadius - 22,
    y: -flat - 24,
    width: 2 * seaRadius + 44,
    height: 2 * flat + 24 + frameDepth,
  };
  const trim = seaRadius - extent - 2 * HEX_RADIUS;
  const compactView = {
    x: wideView.x + trim,
    y: wideView.y + trim * 0.45,
    width: wideView.width - 2 * trim,
    height: wideView.height - trim * 0.9,
  };

  const ring = (hex: HexId) => {
    const { q, r } = hexAxial(hex);
    return Math.max(Math.abs(q), Math.abs(r), Math.abs(q + r));
  };
  const turn = (hex: HexId) => {
    const { x, y } = hexCenter(hex);
    return ((-Math.atan2(y, x) * 180) / Math.PI - 115 + 720) % 360;
  };
  const spiral = [...hexes].sort((a, b) => ring(b) - ring(a) || turn(a) - turn(b));
  const depth = [...hexes].sort(
    (a, b) => hexCenter(a).y - hexCenter(b).y || hexCenter(a).x - hexCenter(b).x,
  );

  return {
    hexes,
    vertices: [...vertices],
    edges: [...edgeLand.keys()],
    coastal,
    spiral,
    depth,
    seaRadius,
    wideView,
    compactView,
    outward(edge) {
      const [hex] = edgeLand.get(edge) ?? [];
      if (!hex) throw new RangeError(`Path ${edge} is not on this island.`);
      const { middle } = edgeGeometry(edge);
      const center = hexCenter(hex);
      const length = Math.hypot(middle.x - center.x, middle.y - center.y);
      return { x: (middle.x - center.x) / length, y: (middle.y - center.y) / length };
    },
  };
}

export const viewBoxString = ({ x, y, width, height }: ViewBox): string =>
  `${x} ${y} ${width} ${height}`;
