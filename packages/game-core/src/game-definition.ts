import type { Result } from "./result.js";

export type PlayerId = string;

export interface WaitingOn {
  /** Players who must act now. Empty once the game is over. */
  players: PlayerId[];
  /**
   * Identifies the current decision period. It changes when a new one starts, so
   * the server restarts the turn timer only then. It never contains secrets.
   */
  key: string;
}

export interface GameResult {
  winner: PlayerId;
  /** Game specific, and public once the game is over. */
  scores: unknown;
}

export interface GameDefinition<State, Action, Event, View, VisibleEvent, Options> {
  /** `seed` must be 32 bytes from a secure random source, supplied by the server. */
  setup(players: readonly PlayerId[], options: Options, seed: string): State;
  apply(
    state: State,
    action: Action,
    actor: PlayerId | "system",
  ): Result<{ state: State; events: Event[] }>;
  viewFor(state: State, viewer: PlayerId): View;
  eventFor(event: Event, viewer: PlayerId): VisibleEvent | null;
  /**
   * Enumerable actions that `apply` accepts. Open-ended actions, such as discards
   * and trade proposals, are omitted; the view's phase requirements describe them.
   */
  legalActions(state: State, player: PlayerId): Action[];
  waitingOn(state: State): WaitingOn;
  /** The system action that applies one safe default for a player in `waitingOn`. */
  autoAction(player: PlayerId): Action;
  /**
   * True for actions that players may send simultaneously. The server applies them
   * even when the sender has not seen the latest version; `apply` still validates.
   */
  allowsStale(action: Action): boolean;
  /** Null while the game is running. */
  result(state: State): GameResult | null;
}
