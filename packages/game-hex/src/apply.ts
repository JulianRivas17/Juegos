import type { PlayerId, Result } from "@bgp/game-core";

import { isPlayer, type Draft, type RuleResult } from "./context.js";
import { gameError, type ErrorCode } from "./errors.js";
import { defaultAction } from "./rules/auto.js";
import {
  buildCity,
  buildRoad,
  buildSettlement,
  buyDevelopmentCard,
  placeFreeRoad,
} from "./rules/build.js";
import { playKnight, playMonopoly, playRoadBuilding, playYearOfPlenty } from "./rules/dev-cards.js";
import { discard, moveRobber, stealFrom } from "./rules/robber.js";
import { placeSetupRoad, placeSetupSettlement, rollForStart } from "./rules/setup.js";
import {
  cancelTrade,
  confirmTrade,
  proposeTrade,
  respondToTrade,
  tradeWithSupply,
} from "./rules/trade.js";
import { endTurn, rollDice } from "./rules/turn.js";
import { checkVictory } from "./scoring.js";
import type { HexAction, HexEvent, HexState } from "./types.js";

type PlayerAction = Exclude<HexAction, { type: "autoPlay" }>;

type Handlers = {
  [T in PlayerAction["type"]]: (
    draft: Draft,
    actor: PlayerId,
    action: Extract<PlayerAction, { type: T }>,
  ) => RuleResult;
};

const HANDLERS: Handlers = {
  rollForStart: (d, p) => rollForStart(d, p),
  placeSettlement: (d, p, a) => placeSetupSettlement(d, p, a.vertex),
  placeRoad: (d, p, a) => placeSetupRoad(d, p, a.edge),
  rollDice: (d, p) => rollDice(d, p),
  discard: (d, p, a) => discard(d, p, a.resources),
  moveRobber: (d, p, a) => moveRobber(d, p, a.hex),
  stealFrom: (d, p, a) => stealFrom(d, p, a.victim),
  buildRoad: (d, p, a) => buildRoad(d, p, a.edge),
  buildSettlement: (d, p, a) => buildSettlement(d, p, a.vertex),
  buildCity: (d, p, a) => buildCity(d, p, a.vertex),
  buyDevelopmentCard: (d, p) => buyDevelopmentCard(d, p),
  playKnight: (d, p) => playKnight(d, p),
  playRoadBuilding: (d, p) => playRoadBuilding(d, p),
  placeFreeRoad: (d, p, a) => placeFreeRoad(d, p, a.edge),
  playYearOfPlenty: (d, p, a) => playYearOfPlenty(d, p, a.resources),
  playMonopoly: (d, p, a) => playMonopoly(d, p, a.resource),
  tradeWithSupply: (d, p, a) => tradeWithSupply(d, p, a.give, a.receive),
  proposeTrade: (d, p, a) => proposeTrade(d, p, a.give, a.receive),
  respondToTrade: (d, p, a) => respondToTrade(d, p, a.offerId, a.response),
  confirmTrade: (d, p, a) => confirmTrade(d, p, a.offerId, a.partner),
  cancelTrade: (d, p) => cancelTrade(d, p),
  endTurn: (d, p) => endTurn(d, p),
};

function dispatch(draft: Draft, action: PlayerAction, actor: PlayerId): RuleResult {
  if (typeof action.type !== "string" || !Object.hasOwn(HANDLERS, action.type)) {
    return "MALFORMED_ACTION";
  }
  const handler = HANDLERS[action.type] as (d: Draft, p: PlayerId, a: PlayerAction) => RuleResult;
  return handler(draft, actor, action);
}

function run(draft: Draft, action: HexAction, actor: PlayerId | "system"): RuleResult {
  if (typeof action !== "object" || action === null) return "MALFORMED_ACTION";
  if (draft.state.phase.type === "finished") return "GAME_FINISHED";
  if (actor === "system") {
    if (action.type !== "autoPlay") return "PLAYER_ONLY";
    if (!isPlayer(draft.state, action.player)) return "UNKNOWN_PLAYER";
    const owed = defaultAction(draft, action.player);
    if ("error" in owed) return owed.error;
    return dispatch(draft, owed.action as PlayerAction, action.player);
  }
  if (!isPlayer(draft.state, actor)) return "UNKNOWN_PLAYER";
  if (action.type === "autoPlay") return "SYSTEM_ONLY";
  return dispatch(draft, action, actor);
}

export function applyAction(
  state: HexState,
  action: HexAction,
  actor: PlayerId | "system",
): Result<{ state: HexState; events: HexEvent[] }> {
  const draft: Draft = { state: { ...state }, events: [] };
  const error: ErrorCode | null = run(draft, action, actor);
  if (error) return { ok: false, error: gameError(error) };
  checkVictory(draft);
  return { ok: true, value: { state: draft.state, events: draft.events } };
}
