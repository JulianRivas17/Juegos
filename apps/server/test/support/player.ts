/** A mildly greedy player that knows only what the server sent. */
import { createRng, nextInt } from "@bgp/game-core";
import { RESOURCES, type HexView, type Resource } from "@bgp/game-hex";
import type { MatchUpdate } from "@bgp/protocol";

type Action = { type: string; [key: string]: unknown };

export function createPlayer(seed: string) {
  let rng = createRng(seed, "test-player");
  const below = (max: number) => {
    const next = nextInt(rng, max);
    rng = next.state;
    return next.value;
  };
  const chance = (percent: number) => below(100) < percent;
  const pick = <T>(items: readonly T[]) => items[below(items.length)] as T;

  /** What the receiver of `update` does next, or null. */
  return function choose(update: MatchUpdate): Action | null {
    const view = update.view as HexView;
    const legal = update.legalActions as Action[];
    const hand = view.you?.resources;
    if (!hand || !view.viewer) return null;
    const cards = RESOURCES.flatMap((r) => Array<Resource>(hand[r]).fill(r));

    if (view.phase.type === "discard") {
      const owed = view.phase.owed[view.viewer] ?? 0;
      if (owed === 0) return null;
      const resources: Partial<Record<Resource, number>> = {};
      for (let i = 0; i < owed; i++) {
        const [card] = cards.splice(below(cards.length), 1) as [Resource];
        resources[card] = (resources[card] ?? 0) + 1;
      }
      return { type: "discard", resources };
    }
    if (legal.length === 0) return null;
    if (view.phase.type === "preRoll") {
      return legal.length > 1 && chance(20) ? pick(legal) : (legal[0] as Action);
    }
    if (view.phase.type !== "main") return pick(legal);

    if (cards.length > 0 && view.offers.length === 0 && chance(4)) {
      const give = pick(cards);
      const receive = pick(RESOURCES.filter((r) => r !== give));
      return { type: "proposeTrade", give: { [give]: 1 }, receive: { [receive]: 1 } };
    }
    const of = (type: string) => legal.filter((action) => action.type === type);
    const settlementSpot = of("buildSettlement").length > 0;
    const preferences: [string, number][] = [
      ["confirmTrade", 80],
      ["buildCity", 95],
      ["buildSettlement", 95],
      ["playKnight", 40],
      ["playRoadBuilding", 40],
      ["playYearOfPlenty", 40],
      ["playMonopoly", 40],
      ["buyDevelopmentCard", 60],
      ["buildRoad", settlementSpot ? 5 : 40],
      ["tradeWithSupply", 70],
    ];
    for (const [type, percent] of preferences) {
      let options = of(type);
      if (type === "tradeWithSupply") {
        options = options.filter((action) => hand[action["receive"] as Resource] < 3);
      }
      if (options.length > 0 && chance(percent)) return pick(options);
    }
    return of("endTurn")[0] ?? null;
  };
}
