/** Every card at full and compact size, the backs, the cost reference and hands of many sizes. */
import { CardBack, CostsCard, FlippableCard, StaticCard } from "../../cards/GameCard.js";
import { Hand } from "../../cards/Hand.js";
import { CARD_IDS, type CardId } from "../../cards/catalog.js";
import { useStudioMessages } from "../messages.js";

const HANDS: readonly Partial<Record<CardId, number>>[] = [
  {},
  { brick: 1, lumber: 1, wool: 1 },
  { brick: 2, lumber: 3, wool: 1, grain: 2, ore: 1, knight: 1 },
  {
    brick: 4,
    lumber: 5,
    wool: 3,
    grain: 4,
    ore: 3,
    knight: 2,
    roadBuilding: 1,
    yearOfPlenty: 1,
    monopoly: 1,
    victoryPoint: 2,
  },
];

const total = (hand: Partial<Record<CardId, number>>) =>
  Object.values(hand).reduce((sum, count) => sum + (count ?? 0), 0);

export function CardsSection() {
  const ts = useStudioMessages();
  return (
    <div className="section-stack">
      <section className="panel" aria-labelledby="cards-full">
        <h2 id="cards-full" className="panel-title">
          {ts("cards.full")}
        </h2>
        <p className="section-intro">{ts("cards.intro")}</p>
        <div className="card-grid">
          {CARD_IDS.map((id) => (
            <FlippableCard key={id} id={id} />
          ))}
        </div>
      </section>
      <section className="panel" aria-labelledby="cards-compact">
        <h2 id="cards-compact" className="panel-title">
          {ts("cards.compact")}
        </h2>
        <div className="card-grid card-grid-compact">
          {CARD_IDS.map((id) => (
            <StaticCard key={id} id={id} size="compact" />
          ))}
        </div>
        <h3 className="sub-title">{ts("cards.backs")}</h3>
        <div className="card-grid card-grid-compact">
          <CardBack kind="resource" />
          <CardBack kind="development" />
        </div>
      </section>
      <section className="panel" aria-labelledby="costs-title">
        <div className="costs-wrap">
          <CostsCard />
        </div>
      </section>
      <section className="panel" aria-labelledby="cards-hands">
        <h2 id="cards-hands" className="panel-title">
          {ts("cards.hands")}
        </h2>
        <div className="hands">
          {HANDS.map((hand, i) => (
            <div key={i} className="hand-demo">
              <p className="tile-row-label">
                {ts(total(hand) === 1 ? "cards.handOf.one" : "cards.handOf", {
                  count: total(hand),
                })}
              </p>
              <Hand
                cards={hand}
                label={ts(total(hand) === 1 ? "cards.handOf.one" : "cards.handOf", {
                  count: total(hand),
                })}
                onSelect={i === 2 ? () => {} : undefined}
                disabled={i === 2 ? { knight: ts("cards.boughtThisTurn") } : undefined}
              />
            </div>
          ))}
        </div>
      </section>
    </div>
  );
}
