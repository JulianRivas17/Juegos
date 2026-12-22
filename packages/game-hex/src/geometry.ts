/**
 * Static board topology on axial coordinates. Every point is kept in thirds of a
 * hex step, so a vertex is the integer average of its three surrounding hexes.
 */
export type HexId = string;
export type VertexId = string;
export type EdgeId = string;

export type EdgeDirection = "E" | "NE" | "NW" | "W" | "SW" | "SE";
export type VertexDirection = "N" | "NE" | "SE" | "S" | "SW" | "NW";

export interface Axial {
  readonly q: number;
  readonly r: number;
}

export const ISLAND_RADIUS = 2;

export const NEIGHBOR_OFFSETS: Readonly<Record<EdgeDirection, Axial>> = {
  E: { q: 1, r: 0 },
  NE: { q: 1, r: -1 },
  NW: { q: 0, r: -1 },
  W: { q: -1, r: 0 },
  SW: { q: -1, r: 1 },
  SE: { q: 0, r: 1 },
};

const VERTEX_OFFSETS: Readonly<Record<VertexDirection, Axial>> = {
  N: { q: 1, r: -2 },
  NE: { q: 2, r: -1 },
  SE: { q: 1, r: 1 },
  S: { q: -1, r: 2 },
  SW: { q: -2, r: 1 },
  NW: { q: -1, r: -1 },
};

const EDGE_ENDS: Readonly<Record<EdgeDirection, readonly [VertexDirection, VertexDirection]>> = {
  E: ["NE", "SE"],
  NE: ["N", "NE"],
  NW: ["NW", "N"],
  W: ["SW", "NW"],
  SW: ["S", "SW"],
  SE: ["SE", "S"],
};

export function hexId(q: number, r: number): HexId {
  return `h${q},${r}`;
}

export function vertexId(q: number, r: number, direction: VertexDirection): VertexId {
  const offset = VERTEX_OFFSETS[direction];
  return `v${3 * q + offset.q},${3 * r + offset.r}`;
}

export function edgeBetween(a: VertexId, b: VertexId): EdgeId {
  return a < b ? `e${a}|${b}` : `e${b}|${a}`;
}

export function edgeId(q: number, r: number, direction: EdgeDirection): EdgeId {
  const [from, to] = EDGE_ENDS[direction];
  return edgeBetween(vertexId(q, r, from), vertexId(q, r, to));
}

export function isOnIsland(q: number, r: number): boolean {
  return Math.max(Math.abs(q), Math.abs(r), Math.abs(q + r)) <= ISLAND_RADIUS;
}

function buildTopology() {
  const hexIds: HexId[] = [];
  const hexCoords = new Map<HexId, Axial>();
  const hexVertices = new Map<HexId, VertexId[]>();
  const hexEdges = new Map<HexId, EdgeId[]>();
  const hexNeighbors = new Map<HexId, HexId[]>();
  const vertexHexes = new Map<VertexId, HexId[]>();
  const vertexEdges = new Map<VertexId, EdgeId[]>();
  const vertexNeighbors = new Map<VertexId, VertexId[]>();
  const edgeVertices = new Map<EdgeId, readonly [VertexId, VertexId]>();
  const edgeHexes = new Map<EdgeId, HexId[]>();

  const push = <K, V>(map: Map<K, V[]>, key: K, value: V): void => {
    const list = map.get(key);
    if (list) list.push(value);
    else map.set(key, [value]);
  };

  for (let r = -ISLAND_RADIUS; r <= ISLAND_RADIUS; r++) {
    for (let q = -ISLAND_RADIUS; q <= ISLAND_RADIUS; q++) {
      if (!isOnIsland(q, r)) continue;
      const hex = hexId(q, r);
      hexIds.push(hex);
      hexCoords.set(hex, { q, r });
      for (const offset of Object.values(NEIGHBOR_OFFSETS)) {
        if (isOnIsland(q + offset.q, r + offset.r)) {
          push(hexNeighbors, hex, hexId(q + offset.q, r + offset.r));
        }
      }
      for (const direction of Object.keys(VERTEX_OFFSETS) as VertexDirection[]) {
        const vertex = vertexId(q, r, direction);
        push(hexVertices, hex, vertex);
        push(vertexHexes, vertex, hex);
      }
      for (const [from, to] of Object.values(EDGE_ENDS)) {
        const a = vertexId(q, r, from);
        const b = vertexId(q, r, to);
        const edge = edgeBetween(a, b);
        push(hexEdges, hex, edge);
        push(edgeHexes, edge, hex);
        if (edgeVertices.has(edge)) continue;
        edgeVertices.set(edge, [a, b]);
        push(vertexEdges, a, edge);
        push(vertexEdges, b, edge);
        push(vertexNeighbors, a, b);
        push(vertexNeighbors, b, a);
      }
    }
  }

  return {
    hexIds,
    hexCoords,
    hexVertices,
    hexEdges,
    hexNeighbors,
    vertexIds: [...vertexHexes.keys()],
    vertexHexes,
    vertexEdges,
    vertexNeighbors,
    edgeIds: [...edgeVertices.keys()],
    edgeVertices,
    edgeHexes,
  };
}

const topology = buildTopology();

function lookup<V>(map: ReadonlyMap<string, V>, id: string): V {
  const value = map.get(id);
  if (value === undefined) throw new RangeError(`Unknown board ID: ${id}`);
  return value;
}

export const HEX_IDS: readonly HexId[] = topology.hexIds;
export const VERTEX_IDS: readonly VertexId[] = topology.vertexIds;
export const EDGE_IDS: readonly EdgeId[] = topology.edgeIds;

export const isHexId = (id: unknown): id is HexId =>
  typeof id === "string" && topology.hexCoords.has(id);
export const isVertexId = (id: unknown): id is VertexId =>
  typeof id === "string" && topology.vertexHexes.has(id);
export const isEdgeId = (id: unknown): id is EdgeId =>
  typeof id === "string" && topology.edgeVertices.has(id);

export const hexCoords = (id: HexId): Axial => lookup(topology.hexCoords, id);
export const hexVertices = (id: HexId): readonly VertexId[] => lookup(topology.hexVertices, id);
export const hexEdges = (id: HexId): readonly EdgeId[] => lookup(topology.hexEdges, id);
export const hexNeighbors = (id: HexId): readonly HexId[] => lookup(topology.hexNeighbors, id);
export const vertexHexes = (id: VertexId): readonly HexId[] => lookup(topology.vertexHexes, id);
export const vertexEdges = (id: VertexId): readonly EdgeId[] => lookup(topology.vertexEdges, id);
export const vertexNeighbors = (id: VertexId): readonly VertexId[] =>
  lookup(topology.vertexNeighbors, id);
export const edgeVertices = (id: EdgeId): readonly [VertexId, VertexId] =>
  lookup(topology.edgeVertices, id);
export const edgeHexes = (id: EdgeId): readonly HexId[] => lookup(topology.edgeHexes, id);
