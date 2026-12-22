/** Every terrain in every variant, at board size and at phone size, with a number token. */
import { TERRAINS, type Terrain } from "@bgp/game-hex";

import { BoardDefs } from "../../board/Board.js";
import { NumberToken } from "../../board/NumberToken.js";
import { TileAmbient, TileBase } from "../../board/Tile.js";
import { VARIANT_COUNTS } from "../../board/terrain/variant.js";
import { useMessages } from "../../i18n/useMessages.js";
import { useStudioMessages } from "../messages.js";

const TOKENS: Record<Terrain, number | null> = {
  hills: 6,
  forest: 9,
  pasture: 4,
  fields: 8,
  mountains: 10,
  desert: null,
};

function Sample({
  terrain,
  variant,
  size,
}: {
  terrain: Terrain;
  variant: number;
  size: "board" | "phone";
}) {
  const t = useMessages();
  const ts = useStudioMessages();
  const name = ts("terrain.variant", { terrain: t(`terrain.${terrain}`), variant: variant + 1 });
  const seed = `${size}-${terrain}-${variant}`;
  const token = TOKENS[terrain];
  return (
    <figure
      className={`tile-sample tile-sample-${size}`}
      data-terrain-sample={terrain}
      data-variant={variant}
    >
      <div className="tile-sample-art" role="img" aria-label={name}>
        <svg viewBox="-112 -112 224 236" aria-hidden="true">
          <TileBase hex="h0,0" terrain={terrain} variant={variant} seed={seed} />
          {token !== null && <NumberToken token={token} />}
        </svg>
        <div className="tile-sample-ambient" aria-hidden="true">
          <TileAmbient hex="h0,0" terrain={terrain} variant={variant} seed={seed} />
        </div>
      </div>
      {size === "board" && <figcaption>{name}</figcaption>}
    </figure>
  );
}

export function TerrainSection() {
  const t = useMessages();
  const ts = useStudioMessages();
  return (
    <div className="section-stack">
      <BoardDefs />
      <p className="section-intro">{ts("terrain.intro")}</p>
      {TERRAINS.map((terrain) => (
        <section key={terrain} className="panel" aria-labelledby={`terrain-${terrain}`}>
          <h2 id={`terrain-${terrain}`} className="panel-title">
            {t(`terrain.${terrain}`)}
          </h2>
          <div className="tile-row">
            {Array.from({ length: VARIANT_COUNTS[terrain] }, (_, variant) => (
              <Sample key={variant} terrain={terrain} variant={variant} size="board" />
            ))}
          </div>
          <p className="tile-row-label">{ts("terrain.phone")}</p>
          <div className="tile-row tile-row-phone">
            {Array.from({ length: VARIANT_COUNTS[terrain] }, (_, variant) => (
              <Sample key={variant} terrain={terrain} variant={variant} size="phone" />
            ))}
          </div>
        </section>
      ))}
    </div>
  );
}
