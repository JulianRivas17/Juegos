import type { PlayerId } from "@bgp/game-core";

import { RESOURCES, type Resource, type ResourceCounts } from "../constants.js";
import { activePlayer, handOf, type Draft, type RuleResult } from "../context.js";
import { edgeVertices } from "../geometry.js";
import { hasCards, isResource, parseCounts, totalCards } from "../resources.js";
import { moveCards, returnToSupply, takeFromSupply } from "../transfers.js";
import type { HexState, TradeOffer } from "../types.js";

/** M4, T3: the best rate the player's harbors give for a resource. */
export function supplyRatio(state: HexState, player: PlayerId, resource: Resource): number {
  let ratio = 4;
  for (const harbor of state.board.harbors) {
    if (harbor.type !== "generic" && harbor.type !== resource) continue;
    if (!edgeVertices(harbor.edge).some((v) => state.buildings[v]?.owner === player)) continue;
    ratio = Math.min(ratio, harbor.type === "generic" ? 3 : 2);
  }
  return ratio;
}

/** M5: only the active player trades with the supply. */
export function tradeWithSupply(
  draft: Draft,
  actor: PlayerId,
  give: unknown,
  receive: unknown,
): RuleResult {
  const { state } = draft;
  if (state.phase.type !== "main") return "WRONG_PHASE";
  if (actor !== activePlayer(state)) return "NOT_YOUR_TURN";
  if (!isResource(give) || !isResource(receive)) return "MALFORMED_ACTION";
  if (give === receive) return "INVALID_TRADE";
  const amount = supplyRatio(state, actor, give);
  if (handOf(state, actor).resources[give] < amount) return "INSUFFICIENT_RESOURCES";
  if (state.supply[receive] < 1) return "SUPPLY_EMPTY";
  returnToSupply(draft, actor, { [give]: amount });
  takeFromSupply(draft, actor, { [receive]: 1 });
  draft.events.push({ type: "supplyTraded", player: actor, give, amount, receive });
  return null;
}

/** M2: both sides give something and share no resource. */
function isFairShape(give: ResourceCounts, receive: ResourceCounts): boolean {
  return (
    totalCards(give) > 0 &&
    totalCards(receive) > 0 &&
    RESOURCES.every((resource) => give[resource] === 0 || receive[resource] === 0)
  );
}

/** M1: the active player offers to everyone; others counter the active player. */
export function proposeTrade(
  draft: Draft,
  actor: PlayerId,
  givePayload: unknown,
  receivePayload: unknown,
): RuleResult {
  const { state } = draft;
  if (state.phase.type !== "main") return "WRONG_PHASE";
  const active = activePlayer(state);
  if (actor !== active && !state.offers.some((offer) => offer.from === active)) {
    return "NOT_YOUR_TURN";
  }
  const give = parseCounts(givePayload);
  const receive = parseCounts(receivePayload);
  if (!give || !receive) return "MALFORMED_ACTION";
  if (!isFairShape(give, receive)) return "INVALID_TRADE";
  if (!hasCards(handOf(state, actor).resources, give)) return "INSUFFICIENT_RESOURCES";
  const offer: TradeOffer = {
    id: state.nextOfferId,
    from: actor,
    give,
    receive,
    responses: {},
  };
  state.nextOfferId++;
  state.offers = [...state.offers.filter((open) => open.from !== actor), offer];
  draft.events.push({ type: "tradeProposed", offer });
  return null;
}

export function respondToTrade(
  draft: Draft,
  actor: PlayerId,
  offerId: unknown,
  response: unknown,
): RuleResult {
  const { state } = draft;
  if (state.phase.type !== "main") return "WRONG_PHASE";
  if (response !== "accept" && response !== "decline") return "MALFORMED_ACTION";
  const offer = state.offers.find((open) => open.id === offerId);
  if (!offer) return "UNKNOWN_OFFER";
  if (offer.from === actor) return "INVALID_TRADE";
  const active = activePlayer(state);
  if (offer.from !== active) {
    // A counteroffer: only the active player answers it, and accepts by confirming.
    if (actor !== active) return "NOT_YOUR_TURN";
    if (response === "accept") return "INVALID_TRADE";
    state.offers = state.offers.filter((open) => open !== offer);
  } else {
    if (response === "accept" && !hasCards(handOf(state, actor).resources, offer.receive)) {
      return "INSUFFICIENT_RESOURCES";
    }
    const updated: TradeOffer = { ...offer, responses: { ...offer.responses, [actor]: response } };
    state.offers = state.offers.map((open) => (open === offer ? updated : open));
  }
  draft.events.push({ type: "tradeResponded", offerId: offer.id, player: actor, response });
  return null;
}

export function confirmTrade(
  draft: Draft,
  actor: PlayerId,
  offerId: unknown,
  partner: unknown,
): RuleResult {
  const { state } = draft;
  if (state.phase.type !== "main") return "WRONG_PHASE";
  if (actor !== activePlayer(state)) return "NOT_YOUR_TURN";
  const offer = state.offers.find((open) => open.id === offerId);
  if (!offer) return "UNKNOWN_OFFER";
  if (typeof partner !== "string" || partner === actor || !state.players.includes(partner)) {
    return "INVALID_TRADE";
  }
  const own = offer.from === actor;
  if (own ? offer.responses[partner] !== "accept" : offer.from !== partner) {
    return "INVALID_TRADE";
  }
  // Express the deal from the active player's side.
  const give = own ? offer.give : offer.receive;
  const receive = own ? offer.receive : offer.give;
  if (!hasCards(handOf(state, actor).resources, give)) return "INSUFFICIENT_RESOURCES";
  if (!hasCards(handOf(state, partner).resources, receive)) return "TRADE_UNAVAILABLE";
  moveCards(draft, actor, partner, give);
  moveCards(draft, partner, actor, receive);
  state.offers = state.offers.filter((open) => open !== offer);
  draft.events.push({
    type: "tradeCompleted",
    offerId: offer.id,
    from: actor,
    to: partner,
    give,
    receive,
  });
  return null;
}

export function cancelTrade(draft: Draft, actor: PlayerId): RuleResult {
  const { state } = draft;
  if (state.phase.type !== "main") return "WRONG_PHASE";
  const offer = state.offers.find((open) => open.from === actor);
  if (!offer) return "UNKNOWN_OFFER";
  state.offers = state.offers.filter((open) => open !== offer);
  draft.events.push({ type: "tradeCancelled", offerId: offer.id });
  return null;
}
