import type { PlayerId } from "@bgp/game-core";

import { RESOURCES, type Resource } from "../constants.js";
import { activePlayer, handOf, randomInt, type Draft, type RuleResult } from "../context.js";
import { hexVertices, isHexId, type HexId } from "../geometry.js";
import { hasCards, parseCounts, totalCards } from "../resources.js";
import { moveCards, returnToSupply } from "../transfers.js";
import type { HexState, ResumePhase } from "../types.js";

export function discard(draft: Draft, actor: PlayerId, payload: unknown): RuleResult {
  const { state } = draft;
  const { phase } = state;
  if (phase.type !== "discard") return "WRONG_PHASE";
  if (!Object.hasOwn(phase.owed, actor)) return "NOTHING_OWED";
  const cards = parseCounts(payload);
  if (
    !cards ||
    totalCards(cards) !== phase.owed[actor] ||
    !hasCards(handOf(state, actor).resources, cards)
  ) {
    return "INVALID_DISCARD";
  }
  returnToSupply(draft, actor, cards);
  draft.events.push({ type: "cardsDiscarded", player: actor, resources: cards });
  const owed = Object.fromEntries(
    Object.entries(phase.owed).filter(([player]) => player !== actor),
  );
  state.phase =
    Object.keys(owed).length > 0
      ? { type: "discard", owed }
      : { type: "moveRobber", returnTo: "main" };
  return null;
}

/** R3: opponents with a building on the hex, with or without cards. */
function stealCandidates(state: HexState, hex: HexId, thief: PlayerId): PlayerId[] {
  const owners = new Set(hexVertices(hex).map((vertex) => state.buildings[vertex]?.owner));
  return state.players.filter((player) => player !== thief && owners.has(player));
}

function steal(draft: Draft, thief: PlayerId, victim: PlayerId): void {
  const hand = handOf(draft.state, victim).resources;
  const total = totalCards(hand);
  let resource: Resource | null = null;
  if (total > 0) {
    let index = randomInt(draft, "steal", total);
    for (const candidate of RESOURCES) {
      if (index < hand[candidate]) {
        resource = candidate;
        break;
      }
      index -= hand[candidate];
    }
  }
  if (resource) moveCards(draft, victim, thief, { [resource]: 1 });
  draft.events.push({
    type: "resourceStolen",
    thief,
    victim,
    stolen: resource !== null,
    resource,
  });
}

function resume(draft: Draft, phase: ResumePhase): void {
  draft.state.phase = { type: phase };
}

/** R2: the robber must move to a different hex. */
export function moveRobber(draft: Draft, actor: PlayerId, hex: unknown): RuleResult {
  const { state } = draft;
  const { phase } = state;
  if (phase.type !== "moveRobber") return "WRONG_PHASE";
  if (actor !== activePlayer(state)) return "NOT_YOUR_TURN";
  if (!isHexId(hex) || hex === state.robber) return "INVALID_LOCATION";
  state.robber = hex;
  draft.events.push({ type: "robberMoved", player: actor, hex });
  const candidates = stealCandidates(state, hex, actor);
  if (candidates.length > 1) {
    state.phase = { type: "steal", candidates, returnTo: phase.returnTo };
    return null;
  }
  if (candidates[0] !== undefined) steal(draft, actor, candidates[0]);
  resume(draft, phase.returnTo);
  return null;
}

export function stealFrom(draft: Draft, actor: PlayerId, victim: unknown): RuleResult {
  const { phase } = draft.state;
  if (phase.type !== "steal") return "WRONG_PHASE";
  if (actor !== activePlayer(draft.state)) return "NOT_YOUR_TURN";
  if (typeof victim !== "string" || !phase.candidates.includes(victim)) return "INVALID_VICTIM";
  steal(draft, actor, victim);
  resume(draft, phase.returnTo);
  return null;
}
