import type { Result } from "./result.js";

export type PlayerId = string;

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
}
