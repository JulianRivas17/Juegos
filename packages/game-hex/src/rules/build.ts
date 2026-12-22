import type { PlayerId } from "@bgp/game-core";

import { COSTS, type ResourceCounts } from "../constants.js";
import { activePlayer, handOf, updateHand, type Draft, type RuleResult } from "../context.js";
import { isEdgeId, isVertexId } from "../geometry.js";
import { canPlaceRoad, canPlaceSettlement, roadSpots } from "../placement.js";
import { hasCards } from "../resources.js";
import { piecesLeft, updateLongestRoad } from "../scoring.js";
import { returnToSupply } from "../transfers.js";

function checkMainTurn(draft: Draft, actor: PlayerId): RuleResult {
  if (draft.state.phase.type !== "main") return "WRONG_PHASE";
  return actor === activePlayer(draft.state) ? null : "NOT_YOUR_TURN";
}

function canPay(draft: Draft, actor: PlayerId, cost: Partial<ResourceCounts>): boolean {
  return hasCards(handOf(draft.state, actor).resources, cost);
}

export function buildRoad(draft: Draft, actor: PlayerId, edge: unknown): RuleResult {
  const error = checkMainTurn(draft, actor);
  if (error) return error;
  if (piecesLeft(draft.state, actor).road === 0) return "NO_PIECES_LEFT";
  if (!isEdgeId(edge) || !canPlaceRoad(draft.state, actor, edge)) return "INVALID_LOCATION";
  if (!canPay(draft, actor, COSTS.road)) return "INSUFFICIENT_RESOURCES";
  returnToSupply(draft, actor, COSTS.road);
  draft.state.roads = { ...draft.state.roads, [edge]: actor };
  draft.events.push({ type: "roadBuilt", player: actor, edge });
  updateLongestRoad(draft);
  return null;
}

export function buildSettlement(draft: Draft, actor: PlayerId, vertex: unknown): RuleResult {
  const error = checkMainTurn(draft, actor);
  if (error) return error;
  if (piecesLeft(draft.state, actor).settlement === 0) return "NO_PIECES_LEFT";
  if (!isVertexId(vertex) || !canPlaceSettlement(draft.state, actor, vertex)) {
    return "INVALID_LOCATION";
  }
  if (!canPay(draft, actor, COSTS.settlement)) return "INSUFFICIENT_RESOURCES";
  returnToSupply(draft, actor, COSTS.settlement);
  draft.state.buildings = {
    ...draft.state.buildings,
    [vertex]: { owner: actor, kind: "settlement" },
  };
  draft.events.push({ type: "settlementBuilt", player: actor, vertex });
  updateLongestRoad(draft);
  return null;
}

export function buildCity(draft: Draft, actor: PlayerId, vertex: unknown): RuleResult {
  const error = checkMainTurn(draft, actor);
  if (error) return error;
  if (piecesLeft(draft.state, actor).city === 0) return "NO_PIECES_LEFT";
  const building = isVertexId(vertex) ? draft.state.buildings[vertex] : undefined;
  if (!isVertexId(vertex) || building?.owner !== actor || building.kind !== "settlement") {
    return "INVALID_LOCATION";
  }
  if (!canPay(draft, actor, COSTS.city)) return "INSUFFICIENT_RESOURCES";
  returnToSupply(draft, actor, COSTS.city);
  draft.state.buildings = { ...draft.state.buildings, [vertex]: { owner: actor, kind: "city" } };
  draft.events.push({ type: "cityBuilt", player: actor, vertex });
  return null;
}

export function buyDevelopmentCard(draft: Draft, actor: PlayerId): RuleResult {
  const error = checkMainTurn(draft, actor);
  if (error) return error;
  const card = draft.state.deck.at(-1);
  if (!card) return "DECK_EMPTY";
  if (!canPay(draft, actor, COSTS.developmentCard)) return "INSUFFICIENT_RESOURCES";
  returnToSupply(draft, actor, COSTS.developmentCard);
  draft.state.deck = draft.state.deck.slice(0, -1);
  updateHand(draft, actor, {
    cards: [...handOf(draft.state, actor).cards, { kind: card, boughtTurn: draft.state.turn }],
  });
  draft.events.push({ type: "developmentCardBought", player: actor, card });
  return null;
}

/** D2: free roads, ending early when no piece or legal edge remains. */
export function placeFreeRoad(draft: Draft, actor: PlayerId, edge: unknown): RuleResult {
  const { state } = draft;
  const { phase } = state;
  if (phase.type !== "roadBuilding") return "WRONG_PHASE";
  if (actor !== activePlayer(state)) return "NOT_YOUR_TURN";
  if (!isEdgeId(edge) || !canPlaceRoad(state, actor, edge)) return "INVALID_LOCATION";
  state.roads = { ...state.roads, [edge]: actor };
  draft.events.push({ type: "roadBuilt", player: actor, edge });
  updateLongestRoad(draft);
  const remaining = phase.remaining - 1;
  const canContinue =
    remaining > 0 && piecesLeft(state, actor).road > 0 && roadSpots(state, actor).length > 0;
  state.phase = canContinue ? { ...phase, remaining } : { type: phase.returnTo };
  return null;
}
