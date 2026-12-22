/** One hex as a thick painted piece: side, beveled sand rim and recessed artwork. */
import type { HexId, Terrain } from "@bgp/game-hex/board";
import { memo } from "react";

import { polar } from "./coordinates.js";
import { hexPath, wobblyHexPath } from "./shapes.js";
import { DesertAmbient, DesertGround } from "./terrain/Desert.js";
import { FieldsGround, FieldsWheat } from "./terrain/Fields.js";
import { ForestCanopy, ForestGround } from "./terrain/Forest.js";
import { HillsAmbient, HillsGround } from "./terrain/Hills.js";
import { MountainsAmbient, MountainsGround } from "./terrain/Mountains.js";
import { PastureAmbient, PastureGround } from "./terrain/Pasture.js";
import { terrainVariant } from "./terrain/variant.js";

const TILE_RADIUS = 98;
const ART_RADIUS = 90;
export const ART_CLIP_ID = "tile-art";

const corner = (angle: number) => {
  const { x, y } = polar({ x: 0, y: 0 }, TILE_RADIUS - 2.5, angle);
  return `${x.toFixed(1)} ${y.toFixed(1)}`;
};
const inner = (angle: number) => {
  const { x, y } = polar({ x: 0, y: 0 }, ART_RADIUS + 1, angle);
  return `${x.toFixed(1)} ${y.toFixed(1)}`;
};
const INNER_SHADOW = `M${inner(120)}L${inner(150)}L${inner(210)}L${inner(270)}L${inner(330)}L${inner(345)}`;
const INNER_LIGHT = `M${inner(345)}L${inner(30)}L${inner(90)}L${inner(120)}`;
const LIT_EDGES = `M${corner(150)}L${corner(210)}L${corner(270)}L${corner(330)}`;
const SHADED_EDGES = `M${corner(330)}L${corner(30)}L${corner(90)}L${corner(150)}`;

export function ArtClip() {
  return (
    <clipPath id={ART_CLIP_ID}>
      <path d={wobblyHexPath("art-outline", ART_RADIUS, 1.6)} />
    </clipPath>
  );
}

interface TileProps {
  hex: HexId;
  terrain: Terrain;
  /** Overrides the variant chosen from the position, for the studio. */
  variant?: number | undefined;
  /** Makes IDs inside the art unique when one hex is drawn twice on a page. */
  seed?: string | undefined;
}

const GROUNDS = {
  forest: ForestGround,
  fields: FieldsGround,
  pasture: PastureGround,
  hills: HillsGround,
  mountains: MountainsGround,
  desert: DesertGround,
} as const;

export const TileBase = memo(function TileBase({
  hex,
  terrain,
  variant: chosen,
  seed = hex,
}: TileProps) {
  const variant = chosen ?? terrainVariant(hex, terrain);
  const Ground = GROUNDS[terrain];
  return (
    <g data-terrain={terrain} data-variant={variant}>
      {/* Contact shadow on the table, then the shaded lower-right side of the board piece. */}
      <path
        d={hexPath(TILE_RADIUS)}
        transform="translate(9 16)"
        fill="#1c0f03"
        fillOpacity="0.22"
      />
      <path
        d={hexPath(TILE_RADIUS)}
        transform="translate(5 12)"
        fill="#1c0f03"
        fillOpacity="0.32"
      />
      <path d={hexPath(TILE_RADIUS)} transform="translate(2.5 9)" fill="#5e4220" />
      <path d={hexPath(TILE_RADIUS)} transform="translate(1.2 4.5)" fill="#7f5f30" />
      <path d={hexPath(TILE_RADIUS)} fill="#d9bd80" />
      <path d={LIT_EDGES} fill="none" stroke="#fbefc8" strokeWidth="5" strokeLinejoin="round" />
      <path d={SHADED_EDGES} fill="none" stroke="#9e7b43" strokeWidth="5" strokeLinejoin="round" />
      <g clipPath={`url(#${ART_CLIP_ID})`}>
        <Ground variant={variant} seed={seed} />
      </g>
      {/* The artwork sits recessed: its upper-left wall is in shadow, the lower-right one lit. */}
      <g clipPath={`url(#${ART_CLIP_ID})`} fill="none" strokeLinejoin="round">
        <path d={INNER_SHADOW} stroke="#1f1205" strokeWidth="9" opacity="0.28" />
        <path d={INNER_SHADOW} stroke="#1f1205" strokeWidth="3.5" opacity="0.3" />
        <path d={INNER_LIGHT} stroke="#fff2c6" strokeWidth="3" opacity="0.3" />
      </g>
      <path
        d={wobblyHexPath("art-outline", ART_RADIUS, 1.6)}
        fill="none"
        stroke="#5b431d"
        strokeWidth="1.6"
        strokeOpacity="0.85"
      />
    </g>
  );
});

const STILL_AMBIENT = {
  pasture: { Art: PastureAmbient, className: "graze", period: 9 },
  hills: { Art: HillsAmbient, className: "smoke", period: 5 },
  mountains: { Art: MountainsAmbient, className: "mist", period: 16 },
  desert: { Art: DesertAmbient, className: "sand", period: 7 },
} as const;

/**
 * The moving part of a tile, clipped to its artwork. Each moving group is one SVG moved as a
 * whole, so the compositor animates it without repainting. Forest and fields sway in two
 * layers out of step; the other terrains have a single, slower motion.
 */
export const TileAmbient = memo(function TileAmbient({
  hex,
  terrain,
  variant: chosen,
  seed = hex,
  single = false,
}: TileProps & {
  /** One moving layer instead of two, where the parallax would not be seen (phones). */
  single?: boolean;
}) {
  const variant = chosen ?? terrainVariant(hex, terrain);
  if (terrain === "forest" || terrain === "fields") {
    const Art = terrain === "forest" ? ForestCanopy : FieldsWheat;
    const period = terrain === "forest" ? 7 : 3.6;
    return (
      <div className="ambient-clip">
        {(single ? [[0, 1] as const] : ([[0], [1]] as const)).map((layers) => (
          <svg
            key={layers[0]}
            className={terrain === "forest" ? "sway-tree" : "sway-wheat"}
            style={{ animationDelay: `${-(layers[0] * period) / 3 - variant * 0.9}s` }}
            viewBox="-100 -100 200 200"
          >
            {layers.map((layer) => (
              <Art key={layer} variant={variant} seed={seed} layer={layer} />
            ))}
          </svg>
        ))}
      </div>
    );
  }
  const { Art, className, period } = STILL_AMBIENT[terrain];
  return (
    <div className="ambient-clip">
      <svg
        className={className}
        style={{ animationDelay: `${-variant * (period / 3)}s` }}
        viewBox="-100 -100 200 200"
      >
        <Art variant={variant} />
      </svg>
    </div>
  );
});
