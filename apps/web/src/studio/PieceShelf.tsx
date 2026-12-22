import { useMessages } from "../i18n/useMessages.js";
import { City, Road, Robber, Settlement } from "../pieces/Pieces.js";
import { PLAYER_COLORS } from "../pieces/palette.js";

/** Every piece in every color, standing on a felt tray. */
export function PieceShelf() {
  const t = useMessages();
  return (
    <div className="shelf">
      {PLAYER_COLORS.map((color) => (
        <figure key={color} className="shelf-set">
          <svg
            viewBox="-42 -46 214 92"
            overflow="visible"
            role="img"
            aria-label={t(`color.${color}`)}
          >
            <Road color={color} angle={-60} />
            <g transform="translate(46 4)">
              <Settlement color={color} />
            </g>
            <g transform="translate(116 2)">
              <City color={color} />
            </g>
          </svg>
          <figcaption>{t(`color.${color}`)}</figcaption>
        </figure>
      ))}
      <figure className="shelf-set shelf-robber">
        <svg viewBox="-36 -54 84 96" role="img" aria-label={t("piece.robber")}>
          <Robber />
        </svg>
        <figcaption>{t("piece.robber")}</figcaption>
      </figure>
    </div>
  );
}
