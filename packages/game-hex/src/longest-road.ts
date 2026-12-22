import type { PlayerId } from "@bgp/game-core";

import { LONGEST_ROAD_MINIMUM } from "./constants.js";
import { edgeVertices, vertexEdges, type EdgeId, type VertexId } from "./geometry.js";
import type { Building } from "./types.js";

/**
 * Longest trail over a set of roads: no segment is reused, intersections may be
 * revisited, and a trail cannot continue through a blocked intersection (it may
 * start or end there).
 */
export function longestTrail(
  edges: readonly EdgeId[],
  isBlocked: (vertex: VertexId) => boolean,
): number {
  const owned = new Set(edges);
  const used = new Set<EdgeId>();
  let best = 0;

  const walk = (vertex: VertexId, length: number): void => {
    if (length > best) best = length;
    if (length > 0 && isBlocked(vertex)) return;
    for (const edge of vertexEdges(vertex)) {
      if (!owned.has(edge) || used.has(edge)) continue;
      const [a, b] = edgeVertices(edge);
      used.add(edge);
      walk(a === vertex ? b : a, length + 1);
      used.delete(edge);
    }
  };

  const starts = new Set(edges.flatMap((edge) => edgeVertices(edge)));
  for (const start of starts) {
    walk(start, 0);
    if (best === owned.size) break;
  }
  return best;
}

export function roadLength(
  roads: Readonly<Record<EdgeId, PlayerId>>,
  buildings: Readonly<Record<VertexId, Building>>,
  player: PlayerId,
): number {
  const edges = Object.keys(roads).filter((edge) => roads[edge] === player);
  return longestTrail(edges, (vertex) => {
    const building = buildings[vertex];
    return building !== undefined && building.owner !== player;
  });
}

/** L1-L4: the holder keeps ties; otherwise only a sole leader qualifies. */
export function longestRoadHolder(
  lengths: ReadonlyMap<PlayerId, number>,
  holder: PlayerId | null,
): PlayerId | null {
  const longest = Math.max(0, ...lengths.values());
  if (longest < LONGEST_ROAD_MINIMUM) return null;
  if (holder !== null && lengths.get(holder) === longest) return holder;
  const leaders = [...lengths].filter(([, length]) => length === longest);
  return leaders.length === 1 ? (leaders[0]?.[0] ?? null) : null;
}

/**
 * The paths of one longest trail, by the same rules as `longestTrail`: no segment reused,
 * intersections may be revisited, and a trail cannot pass through a blocked intersection.
 * Its length always equals `longestTrail` for the same input. Ties pick the first trail found.
 */
export function longestTrailPath(
  edges: readonly EdgeId[],
  isBlocked: (vertex: VertexId) => boolean,
): EdgeId[] {
  const owned = new Set(edges);
  const used = new Set<EdgeId>();
  const path: EdgeId[] = [];
  let best: EdgeId[] = [];

  const walk = (vertex: VertexId): void => {
    if (path.length > best.length) best = [...path];
    if (path.length > 0 && isBlocked(vertex)) return;
    for (const edge of vertexEdges(vertex)) {
      if (!owned.has(edge) || used.has(edge)) continue;
      const [a, b] = edgeVertices(edge);
      used.add(edge);
      path.push(edge);
      walk(a === vertex ? b : a);
      path.pop();
      used.delete(edge);
    }
  };

  const starts = new Set(edges.flatMap((edge) => edgeVertices(edge)));
  for (const start of starts) {
    walk(start);
    if (best.length === owned.size) break;
  }
  return best;
}

/** A player's longest road as its paths, from public data only: roads, buildings, player. */
export function longestRoadPath(
  roads: Readonly<Record<EdgeId, PlayerId>>,
  buildings: Readonly<Record<VertexId, Building>>,
  player: PlayerId,
): EdgeId[] {
  const edges = Object.keys(roads).filter((edge) => roads[edge] === player);
  return longestTrailPath(edges, (vertex) => {
    const building = buildings[vertex];
    return building !== undefined && building.owner !== player;
  });
}
