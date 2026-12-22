import type { PlayerId } from "@bgp/game-core";

import { RESOURCES, type DevelopmentCard } from "../constants.js";
import { activePlayer, handOf, updateHand, type Draft, type RuleResult } from "../context.js";
import { roadSpots } from "../placement.js";
import { emptyCounts, isResource, totalCards } from "../resources.js";
import { piecesLeft, updateLargestArmy } from "../scoring.js";
import { moveCards, takeFromSupply } from "../transfers.js";
import type { HexState, ResumePhase } from "../types.js";

type PlayableCard = Exclude<DevelopmentCard, "victoryPoint">;

/** T2: one card per turn, before or after rolling, never a card bought this turn. */
export function checkPlayable(state: HexState, actor: PlayerId, kind: PlayableCard): RuleResult {
  if (state.phase.type !== "preRoll" && state.phase.type !== "main") return "WRONG_PHASE";
  if (actor !== activePlayer(state)) return "NOT_YOUR_TURN";
  if (state.cardPlayedThisTurn) return "CARD_ALREADY_PLAYED";
  const held = handOf(state, actor).cards.some(
    (card) => card.kind === kind && card.boughtTurn < state.turn,
  );
  return held ? null : "NO_PLAYABLE_CARD";
}

/** Removes the card from the hand and returns the phase to resume afterwards. */
function consume(draft: Draft, actor: PlayerId, kind: PlayableCard): ResumePhase {
  const { state } = draft;
  const cards = [...handOf(state, actor).cards];
  cards.splice(
    cards.findIndex((card) => card.kind === kind && card.boughtTurn < state.turn),
    1,
  );
  updateHand(draft, actor, { cards });
  if (kind !== "knight") {
    state.playedProgress = { ...state.playedProgress, [kind]: state.playedProgress[kind] + 1 };
  }
  state.cardPlayedThisTurn = true;
  draft.events.push({ type: "developmentCardPlayed", player: actor, card: kind });
  return state.phase.type === "preRoll" ? "preRoll" : "main";
}

/** D1, A1. */
export function playKnight(draft: Draft, actor: PlayerId): RuleResult {
  const error = checkPlayable(draft.state, actor, "knight");
  if (error) return error;
  const returnTo = consume(draft, actor, "knight");
  updateHand(draft, actor, { knightsPlayed: handOf(draft.state, actor).knightsPlayed + 1 });
  draft.state.phase = { type: "moveRobber", returnTo };
  updateLargestArmy(draft, actor);
  return null;
}

export function playRoadBuilding(draft: Draft, actor: PlayerId): RuleResult {
  const error = checkPlayable(draft.state, actor, "roadBuilding");
  if (error) return error;
  const left = piecesLeft(draft.state, actor).road;
  if (left === 0) return "NO_PIECES_LEFT";
  if (roadSpots(draft.state, actor).length === 0) return "INVALID_LOCATION";
  const returnTo = consume(draft, actor, "roadBuilding");
  draft.state.phase = { type: "roadBuilding", remaining: Math.min(2, left), returnTo };
  return null;
}

/** D3: exactly two cards, or all that is left when the supply holds fewer. */
export function playYearOfPlenty(draft: Draft, actor: PlayerId, resources: unknown): RuleResult {
  const error = checkPlayable(draft.state, actor, "yearOfPlenty");
  if (error) return error;
  if (!Array.isArray(resources) || resources.length > 2) return "MALFORMED_ACTION";
  // Array.from turns holes in a sparse array into values that get checked.
  const picks: unknown[] = Array.from(resources);
  if (!picks.every(isResource)) return "MALFORMED_ACTION";
  const available = Math.min(2, totalCards(draft.state.supply));
  if (available === 0 || picks.length !== available) return "SUPPLY_EMPTY";
  const cards = emptyCounts();
  for (const resource of picks) cards[resource]++;
  if (RESOURCES.some((resource) => cards[resource] > draft.state.supply[resource])) {
    return "SUPPLY_EMPTY";
  }
  consume(draft, actor, "yearOfPlenty");
  takeFromSupply(draft, actor, cards);
  draft.events.push({ type: "yearOfPlentyTaken", player: actor, resources: cards });
  return null;
}

/** D4. */
export function playMonopoly(draft: Draft, actor: PlayerId, resource: unknown): RuleResult {
  const error = checkPlayable(draft.state, actor, "monopoly");
  if (error) return error;
  if (!isResource(resource)) return "MALFORMED_ACTION";
  consume(draft, actor, "monopoly");
  const taken: Record<PlayerId, number> = {};
  for (const player of draft.state.players) {
    if (player === actor) continue;
    const amount = handOf(draft.state, player).resources[resource];
    if (amount === 0) continue;
    moveCards(draft, player, actor, { [resource]: amount });
    taken[player] = amount;
  }
  draft.events.push({ type: "monopolyTaken", player: actor, resource, taken });
  return null;
}
