import type { PlayerId } from "@bgp/game-core";

import type { ResourceCounts } from "./constants.js";
import { handOf, updateHand, type Draft } from "./context.js";
import { addCards, subtractCards } from "./resources.js";

export function takeFromSupply(
  draft: Draft,
  player: PlayerId,
  cards: Partial<ResourceCounts>,
): void {
  updateHand(draft, player, { resources: addCards(handOf(draft.state, player).resources, cards) });
  draft.state.supply = subtractCards(draft.state.supply, cards);
}

export function returnToSupply(
  draft: Draft,
  player: PlayerId,
  cards: Partial<ResourceCounts>,
): void {
  updateHand(draft, player, {
    resources: subtractCards(handOf(draft.state, player).resources, cards),
  });
  draft.state.supply = addCards(draft.state.supply, cards);
}

export function moveCards(
  draft: Draft,
  from: PlayerId,
  to: PlayerId,
  cards: Partial<ResourceCounts>,
): void {
  updateHand(draft, from, {
    resources: subtractCards(handOf(draft.state, from).resources, cards),
  });
  updateHand(draft, to, { resources: addCards(handOf(draft.state, to).resources, cards) });
}
