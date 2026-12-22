import { createRng } from "@bgp/game-core";

import {
  hexGame,
  type BoardLayout,
  type HexAction,
  type HexEvent,
  type HexState,
} from "../../src/index.js";
import { createInvariantChecker } from "./invariants.js";
import { checkTransition } from "./oracle.js";
import { chooseMove, createDice, type Move } from "./policy.js";
import { deepFreeze } from "./scenario.js";

export const ACTION_CAP = 20_000;
const LAYOUTS: readonly BoardLayout[] = ["beginner", "standard", "random"];

export interface GameResult {
  turns: number;
  actions: number;
  used: Set<HexAction["type"]>;
}

export interface SimulationOptions {
  /** Check that every legal action is accepted on each n-th step. */
  legalEvery?: number;
  observe?: (state: HexState, events: HexEvent[]) => void;
}

function checkLegalActions(state: HexState): void {
  for (const player of state.players) {
    for (const action of hexGame.legalActions(state, player)) {
      const result = hexGame.apply(state, action, player);
      if (!result.ok) {
        throw new Error(`Legal ${JSON.stringify(action)} rejected: ${result.error.code}`);
      }
    }
  }
}

function checkRedaction(state: HexState, events: readonly HexEvent[]): void {
  for (const event of events) {
    if (event.type !== "resourceStolen" && event.type !== "developmentCardBought") continue;
    for (const viewer of state.players) {
      const party =
        event.type === "resourceStolen"
          ? viewer === event.thief || viewer === event.victim
          : viewer === event.player;
      const visible = hexGame.eventFor(event, viewer)!;
      if (!party && ("resource" in visible || "card" in visible)) {
        throw new Error(`Secret leaked to ${viewer}`);
      }
    }
  }
}

/**
 * Plays one seeded game to the end, then replays it. Every state is deep-frozen,
 * so mutation throws, and every transition is checked by the oracle.
 */
export function simulateGame(seed: string, options: SimulationOptions = {}): GameResult {
  const dice = createDice(createRng(seed, "policy"));
  const players = ["a", "b", "c", "d"].slice(0, 3 + dice.below(2));
  const settings = { board: dice.pick(LAYOUTS) };
  const initial = () => hexGame.setup(players, settings, seed);
  const invariants = createInvariantChecker();
  const log: Move[] = [];
  const used = new Set<HexAction["type"]>();
  let state = deepFreeze(initial());
  invariants(state);

  while (state.phase.type !== "finished") {
    if (log.length >= ACTION_CAP) throw new Error(`Game ${seed} hit the action cap`);
    if (options.legalEvery && log.length % options.legalEvery === 0) checkLegalActions(state);
    const move = chooseMove(dice, state);
    const result = hexGame.apply(state, move.action, move.actor);
    if (!result.ok) {
      throw new Error(`Game ${seed}: ${JSON.stringify(move)} rejected: ${result.error.code}`);
    }
    // Freezing skips what is already frozen, so only new objects cost anything.
    const next = deepFreeze(result.value.state);
    checkTransition(state, next, move, result.value.events);
    state = next;
    log.push(move);
    used.add(move.action.type);
    invariants(state);
    checkRedaction(state, result.value.events);
    options.observe?.(state, result.value.events);
  }

  let replay = initial();
  for (const { action, actor } of log) {
    const result = hexGame.apply(replay, action, actor);
    if (!result.ok) throw new Error(`Game ${seed}: replay rejected ${action.type}`);
    replay = result.value.state;
  }
  if (JSON.stringify(replay) !== JSON.stringify(state)) {
    throw new Error(`Game ${seed}: replay diverged`);
  }
  return { turns: state.turn, actions: log.length, used };
}

export const ACTION_TYPES: readonly HexAction["type"][] = [
  "rollForStart",
  "placeSettlement",
  "placeRoad",
  "rollDice",
  "discard",
  "moveRobber",
  "stealFrom",
  "buildRoad",
  "buildSettlement",
  "buildCity",
  "buyDevelopmentCard",
  "playKnight",
  "playRoadBuilding",
  "placeFreeRoad",
  "playYearOfPlenty",
  "playMonopoly",
  "tradeWithSupply",
  "proposeTrade",
  "respondToTrade",
  "confirmTrade",
  "cancelTrade",
  "endTurn",
  "autoPlay",
];
