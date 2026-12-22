/** Safe defaults the system applies for an absent player. */
import { shuffle, type PlayerId } from "@bgp/game-core";

import { RESOURCES, type Resource } from "../constants.js";
import { activePlayer, handOf, randomInt, type Draft } from "../context.js";
import { HEX_IDS } from "../geometry.js";
import { openVertices, roadSpots, setupRoadSpots } from "../placement.js";
import { emptyCounts } from "../resources.js";
import type { HexAction, HexState } from "../types.js";

type Default = { action: HexAction } | { error: "NOTHING_OWED" | "NO_SAFE_DEFAULT" };

function pickOne<T>(draft: Draft, items: readonly T[], toAction: (item: T) => HexAction): Default {
  if (items.length === 0) return { error: "NO_SAFE_DEFAULT" };
  return { action: toAction(items[randomInt(draft, "auto", items.length)] as T) };
}

function randomDiscard(draft: Draft, player: PlayerId, amount: number): HexAction {
  const hand = handOf(draft.state, player).resources;
  const pool = RESOURCES.flatMap((resource) => Array<Resource>(hand[resource]).fill(resource));
  const shuffled = shuffle(pool, draft.state.rng.auto);
  draft.state.rng = { ...draft.state.rng, auto: shuffled.state };
  const resources = emptyCounts();
  for (const resource of shuffled.items.slice(0, amount)) resources[resource]++;
  return { type: "discard", resources };
}

function owesTurnAction(state: HexState, player: PlayerId): boolean {
  return state.phase.type !== "startingRoll" && player === activePlayer(state);
}

/** The action the player currently owes. */
export function defaultAction(draft: Draft, player: PlayerId): Default {
  const { state } = draft;
  const { phase } = state;
  const nothing: Default = { error: "NOTHING_OWED" };
  if (phase.type === "startingRoll") {
    return phase.contenders.includes(player) && !Object.hasOwn(phase.rolls, player)
      ? { action: { type: "rollForStart" } }
      : nothing;
  }
  if (phase.type === "discard") {
    return Object.hasOwn(phase.owed, player)
      ? { action: randomDiscard(draft, player, phase.owed[player] as number) }
      : nothing;
  }
  if (!owesTurnAction(state, player)) return nothing;
  switch (phase.type) {
    case "setupSettlement":
      return pickOne(draft, openVertices(state), (vertex) => ({ type: "placeSettlement", vertex }));
    case "setupRoad":
      return pickOne(draft, setupRoadSpots(state, phase.vertex), (edge) => ({
        type: "placeRoad",
        edge,
      }));
    case "preRoll":
      return { action: { type: "rollDice" } };
    case "moveRobber":
      return pickOne(
        draft,
        HEX_IDS.filter((hex) => hex !== state.robber),
        (hex) => ({ type: "moveRobber", hex }),
      );
    case "steal":
      return pickOne(draft, phase.candidates, (victim) => ({ type: "stealFrom", victim }));
    case "roadBuilding":
      return pickOne(draft, roadSpots(state, player), (edge) => ({ type: "placeFreeRoad", edge }));
    case "main":
      return { action: { type: "endTurn" } };
    case "finished":
      return nothing;
  }
}
