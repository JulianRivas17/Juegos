/**
 * `@bgp/game-hex/board`: what a user interface needs to draw a table, and nothing that plays
 * the game. Constants, board geometry, the types of a player's view and the longest-road path
 * read from public data. No rules, no random numbers, no hidden state.
 */
export * from "./constants.js";
export {
  EDGE_IDS,
  HEX_IDS,
  ISLAND_RADIUS,
  NEIGHBOR_OFFSETS,
  VERTEX_IDS,
  edgeBetween,
  edgeHexes,
  edgeId,
  edgeVertices,
  hexCoords,
  hexEdges,
  hexId,
  hexNeighbors,
  hexVertices,
  isEdgeId,
  isHexId,
  isVertexId,
  vertexEdges,
  vertexHexes,
  vertexId,
  vertexNeighbors,
  type Axial,
  type EdgeDirection,
  type EdgeId,
  type HexId,
  type VertexDirection,
  type VertexId,
} from "./geometry.js";
export { longestRoadPath } from "./longest-road.js";
export type {
  Awards,
  Board,
  BoardLayout,
  Building,
  Harbor,
  HarborType,
  HexTile,
  Phase,
  TradeOffer,
  VisibleHexEvent,
} from "./types.js";
export type { HexView, OwnHand, PublicPlayer } from "./views.js";
