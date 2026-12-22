import type { PlayerId } from "@bgp/game-core";

import { COSTS, RESOURCES } from "./constants.js";
import { activePlayer, handOf, isPlayer } from "./context.js";
import { HEX_IDS } from "./geometry.js";
import { openVertices, roadSpots, settlementSpots, setupRoadSpots } from "./placement.js";
import { hasCards, totalCards } from "./resources.js";
import { checkPlayable } from "./rules/dev-cards.js";
import { supplyRatio } from "./rules/trade.js";
import { piecesLeft } from "./scoring.js";
import type { HexAction, HexState } from "./types.js";

/** Plays of held development cards that `apply` would accept right now. */
export function cardPlays(state: HexState, player: PlayerId): HexAction[] {
  const actions: HexAction[] = [];
  if (!checkPlayable(state, player, "knight")) actions.push({ type: "playKnight" });
  if (
    !checkPlayable(state, player, "roadBuilding") &&
    piecesLeft(state, player).road > 0 &&
    roadSpots(state, player).length > 0
  ) {
    actions.push({ type: "playRoadBuilding" });
  }
  if (!checkPlayable(state, player, "monopoly")) {
    for (const resource of RESOURCES) actions.push({ type: "playMonopoly", resource });
  }
  if (!checkPlayable(state, player, "yearOfPlenty")) {
    const { supply } = state;
    const total = totalCards(supply);
    RESOURCES.forEach((first, i) => {
      if (total === 1 && supply[first] > 0) {
        actions.push({ type: "playYearOfPlenty", resources: [first] });
      }
      if (total < 2) return;
      for (const second of RESOURCES.slice(i)) {
        const enough =
          first === second ? supply[first] >= 2 : supply[first] > 0 && supply[second] > 0;
        if (enough) actions.push({ type: "playYearOfPlenty", resources: [first, second] });
      }
    });
  }
  return actions;
}

function buildActions(state: HexState, player: PlayerId): HexAction[] {
  const actions: HexAction[] = [];
  const hand = handOf(state, player).resources;
  const left = piecesLeft(state, player);
  if (left.road > 0 && hasCards(hand, COSTS.road)) {
    for (const edge of roadSpots(state, player)) actions.push({ type: "buildRoad", edge });
  }
  if (left.settlement > 0 && hasCards(hand, COSTS.settlement)) {
    for (const vertex of settlementSpots(state, player)) {
      actions.push({ type: "buildSettlement", vertex });
    }
  }
  if (left.city > 0 && hasCards(hand, COSTS.city)) {
    for (const [vertex, building] of Object.entries(state.buildings)) {
      if (building.owner === player && building.kind === "settlement") {
        actions.push({ type: "buildCity", vertex });
      }
    }
  }
  if (state.deck.length > 0 && hasCards(hand, COSTS.developmentCard)) {
    actions.push({ type: "buyDevelopmentCard" });
  }
  for (const give of RESOURCES) {
    if (hand[give] < supplyRatio(state, player, give)) continue;
    for (const receive of RESOURCES) {
      if (give !== receive && state.supply[receive] > 0) {
        actions.push({ type: "tradeWithSupply", give, receive });
      }
    }
  }
  return actions;
}

/** Answers to open offers. New proposals are open-ended and not listed. */
function tradeActions(state: HexState, player: PlayerId): HexAction[] {
  const actions: HexAction[] = [];
  const active = activePlayer(state);
  const hand = handOf(state, player).resources;
  for (const offer of state.offers) {
    if (offer.from === player) {
      actions.push({ type: "cancelTrade" });
      if (player !== active) continue;
      for (const partner of state.players) {
        if (
          offer.responses[partner] === "accept" &&
          hasCards(hand, offer.give) &&
          hasCards(handOf(state, partner).resources, offer.receive)
        ) {
          actions.push({ type: "confirmTrade", offerId: offer.id, partner });
        }
      }
    } else if (offer.from === active) {
      actions.push({ type: "respondToTrade", offerId: offer.id, response: "decline" });
      if (hasCards(hand, offer.receive)) {
        actions.push({ type: "respondToTrade", offerId: offer.id, response: "accept" });
      }
    } else if (player === active) {
      actions.push({ type: "respondToTrade", offerId: offer.id, response: "decline" });
      if (
        hasCards(hand, offer.receive) &&
        hasCards(handOf(state, offer.from).resources, offer.give)
      ) {
        actions.push({ type: "confirmTrade", offerId: offer.id, partner: offer.from });
      }
    }
  }
  return actions;
}

/**
 * Discards and trade proposals (including counteroffers) are omitted because they
 * are open-ended; the view's phase requirements describe them.
 */
export function legalActionsFor(state: HexState, player: PlayerId): HexAction[] {
  const { phase } = state;
  if (!isPlayer(state, player) || phase.type === "finished") return [];
  if (phase.type === "startingRoll") {
    return phase.contenders.includes(player) && !Object.hasOwn(phase.rolls, player)
      ? [{ type: "rollForStart" }]
      : [];
  }
  if (phase.type === "discard") return [];
  const active = player === activePlayer(state);
  if (phase.type === "main") {
    const trades = tradeActions(state, player);
    if (!active) return trades;
    return [
      ...buildActions(state, player),
      ...cardPlays(state, player),
      ...trades,
      { type: "endTurn" },
    ];
  }
  if (!active) return [];
  switch (phase.type) {
    case "setupSettlement":
      return openVertices(state).map((vertex) => ({ type: "placeSettlement", vertex }));
    case "setupRoad":
      return setupRoadSpots(state, phase.vertex).map((edge) => ({ type: "placeRoad", edge }));
    case "preRoll":
      return [{ type: "rollDice" }, ...cardPlays(state, player)];
    case "moveRobber":
      return HEX_IDS.filter((hex) => hex !== state.robber).map((hex) => ({
        type: "moveRobber",
        hex,
      }));
    case "steal":
      return phase.candidates.map((victim) => ({ type: "stealFrom", victim }));
    case "roadBuilding":
      return roadSpots(state, player).map((edge) => ({ type: "placeFreeRoad", edge }));
  }
}
