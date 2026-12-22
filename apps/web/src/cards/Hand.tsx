/**
 * A player's hand: cards grouped by kind and fanned. Each group shows up to three stacked
 * cards and a count, so twenty or more cards still fit a phone. Groups can be selectable.
 */
import { useId, type CSSProperties } from "react";

import { counted, useMessages } from "../i18n/useMessages.js";
import { CardFace } from "./GameCard.js";
import { CARDS, CARD_IDS, type CardId } from "./catalog.js";

export interface HandProps {
  cards: Partial<Record<CardId, number>>;
  /** When given, each group becomes a button. */
  onSelect?: ((id: CardId) => void) | undefined;
  selected?: CardId | null | undefined;
  label?: string | undefined;
  /** Cards that cannot be played right now, each with the reason, read to assistive technology. */
  disabled?: Partial<Record<CardId, string>> | undefined;
}

const VISIBLE = 3;
/** A gentle fan, small enough that wrapped rows never touch. */
const tilt = (offset: number) => Math.max(-6, Math.min(6, offset * 1.5));

export function Hand({ cards, onSelect, selected = null, label, disabled = {} }: HandProps) {
  const t = useMessages();
  const id = useId();
  const groups = CARD_IDS.filter((id) => (cards[id] ?? 0) > 0).map((id) => ({
    id,
    count: cards[id] ?? 0,
  }));
  const total = groups.reduce((sum, group) => sum + group.count, 0);
  const heading = label ?? t("hand.label");
  if (total === 0) {
    return (
      <div className="hand-empty-state" role="group" aria-label={heading}>
        <span className="hand-slot" aria-hidden="true" />
        <p>{t("hand.empty")}</p>
      </div>
    );
  }
  const middle = (groups.length - 1) / 2;
  return (
    <div
      className="hand"
      role="group"
      aria-label={`${heading}, ${t(counted("hand.count", total), { count: total })}`}
    >
      <ul className="hand-fan" style={{ "--groups": groups.length } as CSSProperties}>
        {groups.map(({ id: card, count }, index) => {
          const name = t(CARDS[card].name);
          const spoken = t("hand.group", { count, name });
          const stack = (
            <>
              {onSelect && <span className="visually-hidden">{spoken}</span>}
              {Array.from({ length: Math.min(count, VISIBLE) }, (_, layer) => (
                <span
                  key={layer}
                  aria-hidden={onSelect ? true : undefined}
                  className="hand-card card-face card-front"
                  style={{ "--layer": layer } as CSSProperties}
                >
                  {layer === Math.min(count, VISIBLE) - 1 && <CardFace id={card} size="compact" />}
                </span>
              ))}
              {count > 1 && (
                <b className="hand-count" aria-hidden="true">
                  {count}
                </b>
              )}
            </>
          );
          return (
            <li
              key={card}
              className="hand-group"
              style={
                {
                  "--tilt": `${tilt(index - middle)}deg`,
                  "--lift": `${Math.abs(tilt(index - middle))}px`,
                } as CSSProperties
              }
            >
              {onSelect ? (
                <button
                  type="button"
                  className="hand-button"
                  aria-pressed={selected === card}
                  // Still focusable, so the reason can be found; it just does nothing.
                  aria-disabled={disabled[card] ? true : undefined}
                  aria-describedby={disabled[card] ? `${id}-${card}` : undefined}
                  onClick={() => {
                    if (!disabled[card]) onSelect(card);
                  }}
                >
                  {stack}
                </button>
              ) : (
                <span className="hand-button" role="img" aria-label={spoken}>
                  {stack}
                </span>
              )}
              {/* Outside the button: the reason is its description, never part of its name. */}
              {onSelect && disabled[card] && (
                <span id={`${id}-${card}`} className="visually-hidden">
                  {disabled[card]}
                </span>
              )}
            </li>
          );
        })}
      </ul>
    </div>
  );
}
