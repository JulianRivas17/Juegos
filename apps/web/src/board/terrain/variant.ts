import type { HexId, Terrain } from "@bgp/game-hex/board";

import { hexAxial } from "../coordinates.js";

/** How many hand-drawn variants each terrain has. The desert needs two, for the larger island. */
export const VARIANT_COUNTS: Readonly<Record<Terrain, number>> = {
  forest: 3,
  fields: 3,
  pasture: 3,
  hills: 3,
  mountains: 3,
  desert: 2,
};

/**
 * Deterministic art variant from the hex position alone. (q - r) mod 3 colors the hex grid
 * so that neighbors never share a value, which keeps two tiles of one terrain distinct.
 */
export function terrainVariant(hex: HexId, terrain?: Terrain): number {
  const { q, r } = hexAxial(hex);
  const variant = (((q - r) % 3) + 3) % 3;
  return terrain ? variant % VARIANT_COUNTS[terrain] : variant;
}
