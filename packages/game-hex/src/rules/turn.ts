import type { PlayerId } from "@bgp/game-core";

import { MAX_HAND_ON_SEVEN, RESOURCES, TERRAIN_RESOURCE, type Resource } from "../constants.js";
import { activePlayer, handOf, tileOf, type Draft, type RuleResult } from "../context.js";
import { HEX_IDS, hexVertices } from "../geometry.js";
import { emptyCounts, totalCards } from "../resources.js";
import { takeFromSupply } from "../transfers.js";
import type { ResourceCounts } from "../constants.js";
import { rollPair } from "./setup.js";

/** P1-P3: each resource is checked against the supply on its own. */
export function produce(draft: Draft, roll: number): void {
  const { state } = draft;
  const demand: Record<PlayerId, ResourceCounts> = {};
  for (const hex of HEX_IDS) {
    const tile = tileOf(state, hex);
    const resource = TERRAIN_RESOURCE[tile.terrain];
    if (tile.token !== roll || hex === state.robber || !resource) continue;
    for (const vertex of hexVertices(hex)) {
      const building = state.buildings[vertex];
      if (!building) continue;
      const owed = (demand[building.owner] ??= emptyCounts());
      owed[resource] += building.kind === "city" ? 2 : 1;
    }
  }

  const shortages: Resource[] = [];
  for (const resource of RESOURCES) {
    const claimants = Object.values(demand).filter((owed) => owed[resource] > 0);
    const total = claimants.reduce((sum, owed) => sum + owed[resource], 0);
    if (total <= state.supply[resource]) continue;
    shortages.push(resource);
    const remainder = claimants.length === 1 ? state.supply[resource] : 0;
    for (const owed of claimants) owed[resource] = remainder;
  }

  const gains: Record<PlayerId, ResourceCounts> = {};
  for (const [player, owed] of Object.entries(demand)) {
    if (totalCards(owed) === 0) continue;
    gains[player] = owed;
    takeFromSupply(draft, player, owed);
  }
  draft.events.push({ type: "resourcesProduced", gains, shortages });
}

export function rollDice(draft: Draft, actor: PlayerId): RuleResult {
  const { state } = draft;
  if (state.phase.type !== "preRoll") return "WRONG_PHASE";
  if (actor !== activePlayer(state)) return "NOT_YOUR_TURN";
  const dice = rollPair(draft, "dice");
  state.lastRoll = dice;
  draft.events.push({ type: "diceRolled", player: actor, dice });
  const roll = dice[0] + dice[1];
  if (roll !== 7) {
    produce(draft, roll);
    state.phase = { type: "main" };
    return null;
  }
  // R1: half of every large hand, rounded down.
  const owed: Record<PlayerId, number> = {};
  for (const player of state.players) {
    const total = totalCards(handOf(state, player).resources);
    if (total > MAX_HAND_ON_SEVEN) owed[player] = Math.floor(total / 2);
  }
  state.phase =
    Object.keys(owed).length > 0
      ? { type: "discard", owed }
      : { type: "moveRobber", returnTo: "main" };
  return null;
}

export function endTurn(draft: Draft, actor: PlayerId): RuleResult {
  const { state } = draft;
  if (state.phase.type !== "main") return "WRONG_PHASE";
  if (actor !== activePlayer(state)) return "NOT_YOUR_TURN";
  state.activeSeat = (state.activeSeat + 1) % state.players.length;
  state.turn++;
  state.cardPlayedThisTurn = false;
  state.offers = [];
  state.lastRoll = null;
  state.phase = { type: "preRoll" };
  draft.events.push({ type: "turnStarted", player: activePlayer(state), turn: state.turn });
  return null;
}
