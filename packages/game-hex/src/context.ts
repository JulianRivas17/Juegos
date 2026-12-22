import { nextInt, type PlayerId } from "@bgp/game-core";

import type { ErrorCode } from "./errors.js";
import type { HexId } from "./geometry.js";
import type { HexEvent, HexState, HexTile, PlayerState, RngStream } from "./types.js";

/**
 * Working copy of one action. `state` is a shallow copy of the input, so rules
 * must replace nested objects and never write into them. A rejected action
 * discards the whole draft.
 */
export interface Draft {
  state: HexState;
  events: HexEvent[];
}

/** A rule returns an error code to reject the action, or null to accept it. */
export type RuleResult = ErrorCode | null;

export function activePlayer(state: HexState): PlayerId {
  return state.players[state.activeSeat] as PlayerId;
}

export function handOf(state: HexState, player: PlayerId): PlayerState {
  return state.hands[player] as PlayerState;
}

export function tileOf(state: HexState, hex: HexId): HexTile {
  return state.board.hexes[hex] as HexTile;
}

export function isPlayer(state: HexState, player: unknown): player is PlayerId {
  return typeof player === "string" && state.players.includes(player);
}

/** Draws from one stream, advancing only that stream. */
export function randomInt(draft: Draft, stream: RngStream, maxExclusive: number): number {
  const draw = nextInt(draft.state.rng[stream], maxExclusive);
  draft.state.rng = { ...draft.state.rng, [stream]: draw.state };
  return draw.value;
}

export function updateHand(draft: Draft, player: PlayerId, change: Partial<PlayerState>): void {
  draft.state.hands = {
    ...draft.state.hands,
    [player]: { ...handOf(draft.state, player), ...change },
  };
}
