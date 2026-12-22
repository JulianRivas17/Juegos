/** Words for board places, for screen readers and target labels. */
import { vertexId, type Board, type EdgeId, type HexId, type VertexId } from "@bgp/game-hex/board";

import type { Translate } from "../i18n/useMessages.js";
import { VERTEX_DIRECTIONS, edgeEnds, hexAxial } from "./coordinates.js";

const cornerIndex = new WeakMap<Board, Map<VertexId, HexId[]>>();

/** The land hexes that share a corner. */
export function cornerHexes(board: Board, vertex: VertexId): HexId[] {
  let index = cornerIndex.get(board);
  if (!index) {
    index = new Map();
    for (const hex of Object.keys(board.hexes)) {
      const { q, r } = hexAxial(hex);
      for (const direction of VERTEX_DIRECTIONS) {
        const corner = vertexId(q, r, direction);
        index.set(corner, [...(index.get(corner) ?? []), hex]);
      }
    }
    cornerIndex.set(board, index);
  }
  return index.get(vertex) ?? [];
}

/** The land hexes on either side of a path. */
export function pathHexes(board: Board, edge: EdgeId): HexId[] {
  const [a, b] = edgeEnds(edge);
  const second = new Set(cornerHexes(board, b));
  return cornerHexes(board, a).filter((hex) => second.has(hex));
}

export function describeHex(t: Translate, board: Board, hex: HexId): string {
  const tile = board.hexes[hex];
  if (!tile) return t("board.sea");
  const terrain = t(`terrain.${tile.terrain}`);
  return tile.token === null
    ? t("board.hexNoToken", { terrain })
    : t("board.hex", { terrain, token: tile.token });
}

export function describeHexes(t: Translate, board: Board, hexes: readonly HexId[]): string {
  const names = hexes.map((hex) => describeHex(t, board, hex));
  return [...names, ...(hexes.length < 2 ? [t("board.sea")] : [])].join("; ");
}
