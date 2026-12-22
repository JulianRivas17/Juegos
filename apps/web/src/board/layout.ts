import type { HexId } from "@bgp/game-hex/board";

import { hexCenter, type Point } from "./coordinates.js";

/** The robber stands beside the number so both stay readable. */
export function robberPoint(hex: HexId, hasToken: boolean): Point {
  const center = hexCenter(hex);
  return hasToken ? { x: center.x - 55, y: center.y - 14 } : center;
}
