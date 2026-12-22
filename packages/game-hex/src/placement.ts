/** Board legality shared by setup, building and the legal action list. */
import type { PlayerId } from "@bgp/game-core";

import {
  EDGE_IDS,
  VERTEX_IDS,
  edgeVertices,
  vertexEdges,
  vertexNeighbors,
  type EdgeId,
  type VertexId,
} from "./geometry.js";
import type { HexState } from "./types.js";

/** S5, C2: the intersection and all its neighbors are empty. */
export function isOpenVertex(state: HexState, vertex: VertexId): boolean {
  return (
    !state.buildings[vertex] &&
    vertexNeighbors(vertex).every((neighbor) => !state.buildings[neighbor])
  );
}

export function canPlaceSettlement(state: HexState, player: PlayerId, vertex: VertexId): boolean {
  return (
    isOpenVertex(state, vertex) && vertexEdges(vertex).some((edge) => state.roads[edge] === player)
  );
}

/** C1: connected to an own piece, never through an opponent's building. */
export function canPlaceRoad(state: HexState, player: PlayerId, edge: EdgeId): boolean {
  if (state.roads[edge] !== undefined) return false;
  return edgeVertices(edge).some((vertex) => {
    const building = state.buildings[vertex];
    if (building) return building.owner === player;
    return vertexEdges(vertex).some((other) => state.roads[other] === player);
  });
}

export const openVertices = (state: HexState): VertexId[] =>
  VERTEX_IDS.filter((vertex) => isOpenVertex(state, vertex));

export const settlementSpots = (state: HexState, player: PlayerId): VertexId[] =>
  VERTEX_IDS.filter((vertex) => canPlaceSettlement(state, player, vertex));

export const roadSpots = (state: HexState, player: PlayerId): EdgeId[] =>
  EDGE_IDS.filter((edge) => canPlaceRoad(state, player, edge));

export const setupRoadSpots = (state: HexState, vertex: VertexId): EdgeId[] =>
  vertexEdges(vertex).filter((edge) => state.roads[edge] === undefined);
