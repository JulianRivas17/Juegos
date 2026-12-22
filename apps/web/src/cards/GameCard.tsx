/**
 * A printed card face in two sizes. Full shows art, name, kind and text; compact keeps the
 * art and the name for hands and tight rails. `FlippableCard` adds the turn-over in place.
 */
import { COSTS, RESOURCES, type Resource } from "@bgp/game-hex/board";

import { counted, useMessages } from "../i18n/useMessages.js";
import { Card } from "./Card.js";
import { DevelopmentBack, ResourceBack } from "./art.js";
import { CARDS, type CardId } from "./catalog.js";
import { ResourceChip } from "./icons.js";

export type CardSize = "full" | "compact";

export function CardFace({ id, size = "full" }: { id: CardId; size?: CardSize }) {
  const t = useMessages();
  const card = CARDS[id];
  const { Art } = card;
  const kind = t(
    card.kind === "resource"
      ? "cards.resource"
      : card.kind === "award"
        ? "cards.award"
        : "cards.development",
  );
  return (
    <span className={`card-face-body card-${size} card-kind-${card.kind}`} data-card={id}>
      <span className="card-art">
        <Art />
      </span>
      <strong className="card-title">{t(card.name)}</strong>
      {size === "full" && (
        <>
          <span className="card-kind">{kind}</span>
          <span className="card-text">{t(card.text)}</span>
          {card.points !== undefined && (
            <span className="card-points">
              {t(counted("cards.points", card.points), { count: card.points })}
            </span>
          )}
        </>
      )}
    </span>
  );
}

/** A face-up card that is not interactive: for hands, rails and reference. */
export function StaticCard({ id, size = "full" }: { id: CardId; size?: CardSize }) {
  const t = useMessages();
  return (
    <span
      className={`static-card static-card-${size}`}
      role="img"
      aria-label={`${t(CARDS[id].name)}: ${t(CARDS[id].text)}`}
    >
      <span className="card-face card-front" aria-hidden="true">
        <CardFace id={id} size={size} />
      </span>
    </span>
  );
}

export function FlippableCard({ id }: { id: CardId }) {
  const t = useMessages();
  const card = CARDS[id];
  return (
    <Card
      label={t("cards.flip", { name: t(card.name) })}
      front={<CardFace id={id} />}
      back={card.kind === "resource" ? <ResourceBack /> : <DevelopmentBack />}
    />
  );
}

export function CardBack({ kind }: { kind: "resource" | "development" }) {
  const t = useMessages();
  return (
    <span
      className="static-card static-card-compact"
      role="img"
      aria-label={t(kind === "resource" ? "cards.back.resource" : "cards.back.development")}
    >
      <span className="card-face card-back-static" aria-hidden="true">
        {kind === "resource" ? <ResourceBack /> : <DevelopmentBack />}
      </span>
    </span>
  );
}

const COST_ROWS = [
  { key: "road", name: "piece.road", points: 0 },
  { key: "settlement", name: "piece.settlement", points: 1 },
  { key: "city", name: "piece.city", points: 2 },
  { key: "developmentCard", name: "cards.costs.development", points: null },
] as const;

/** The reference card: what each piece costs and what it is worth. */
export function CostsCard() {
  const t = useMessages();
  return (
    <section className="costs-card" aria-labelledby="costs-title">
      <h3 id="costs-title" className="costs-title">
        {t("cards.costs.title")}
      </h3>
      <dl className="costs">
        {COST_ROWS.map((row) => {
          const cost = COSTS[row.key] as Partial<Record<Resource, number>>;
          const parts = RESOURCES.filter((resource) => cost[resource]);
          const spoken = parts
            .map((resource) => `${cost[resource]} ${t(`resource.${resource}`)}`)
            .join(", ");
          return (
            <div key={row.key} className="costs-row">
              <dt>
                {t(row.name)}
                {row.points !== null && row.points > 0 && (
                  <span className="costs-points">
                    {t(counted("cards.points", row.points), { count: row.points })}
                  </span>
                )}
              </dt>
              <dd>
                <span className="visually-hidden">{spoken}</span>
                {parts.flatMap((resource) =>
                  Array.from({ length: cost[resource] ?? 0 }, (_, i) => (
                    <ResourceChip key={`${resource}-${i}`} resource={resource} />
                  )),
                )}
              </dd>
            </div>
          );
        })}
      </dl>
    </section>
  );
}
