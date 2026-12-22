/** What the server needs to drive a match without knowing the rules. */
import type { GameResult, PlayerId, WaitingOn } from "@bgp/game-core";

import { activePlayer } from "./context.js";
import type { HexAction, HexState } from "./types.js";

export function waitingOn(state: HexState): WaitingOn {
  const { phase, turn } = state;
  switch (phase.type) {
    case "finished":
      return { players: [], key: "finished" };
    case "startingRoll": {
      // Draws made before this round of rolls, so a tie starts a new period.
      const round = state.rng.start.counter - 2 * Object.keys(phase.rolls).length;
      return {
        players: phase.contenders.filter((player) => !Object.hasOwn(phase.rolls, player)),
        key: `startingRoll:${round}`,
      };
    }
    case "discard":
      return { players: Object.keys(phase.owed), key: `${turn}:discard` };
    case "setupSettlement":
    case "setupRoad":
      return { players: [activePlayer(state)], key: `${phase.type}:${phase.index}` };
    default:
      return { players: [activePlayer(state)], key: `${turn}:${phase.type}` };
  }
}

export function autoAction(player: PlayerId): HexAction {
  return { type: "autoPlay", player };
}

const STALE_SAFE: ReadonlySet<HexAction["type"]> = new Set([
  "rollForStart",
  "discard",
  "proposeTrade",
  "respondToTrade",
]);

export function allowsStale(action: HexAction): boolean {
  return STALE_SAFE.has(action.type);
}

export function gameResult(state: HexState): GameResult | null {
  const { phase } = state;
  return phase.type === "finished" ? { winner: phase.winner, scores: phase.scores } : null;
}
