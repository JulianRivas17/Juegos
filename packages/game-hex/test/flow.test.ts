import { describe, expect, it } from "vitest";

import { hexGame, type HexState } from "../src/index.js";
import { PLAYERS, act, clone } from "./support/scenario.js";
import { simulateGame } from "./support/simulate.js";

const start = (seed = "flow-seed") => hexGame.setup(PLAYERS, { board: "standard" }, seed);

/** Rolls for every player still owed, returning each intermediate state. */
function rollAll(state: HexState): HexState[] {
  const states = [state];
  for (const player of hexGame.waitingOn(state).players) {
    state = act(state, { type: "rollForStart" }, player).state;
    states.push(state);
  }
  return states;
}

describe("flow contract", () => {
  it("keeps one period while starting rolls arrive, and opens a new one after a tie", () => {
    let ties = 0;
    for (let seed = 0; ties === 0 && seed < 50; seed++) {
      const states = rollAll(start(`tie-${seed}`));
      const last = states.at(-1)!;
      const keys = new Set(states.slice(0, -1).map((s) => hexGame.waitingOn(s).key));
      expect(keys.size).toBe(1);
      expect(keys.has(hexGame.waitingOn(last).key)).toBe(false);
      if (last.phase.type === "startingRoll") ties++;
    }
    expect(ties).toBe(1);
  });

  it("does not change the key for builds and trades in the main phase", () => {
    let checked = 0;
    let previous: HexState | null = null;
    simulateGame("flow-keys", {
      observe: (state) => {
        const sameTurn = previous?.turn === state.turn;
        if (sameTurn && previous?.phase.type === "main" && state.phase.type === "main") {
          expect(hexGame.waitingOn(state).key).toBe(hexGame.waitingOn(previous).key);
          checked++;
        }
        previous = state;
      },
    });
    expect(checked).toBeGreaterThan(20);
  });

  it("names every player who owes a discard under one key", () => {
    const state = clone(start());
    state.turn = 3;
    state.phase = { type: "discard", owed: { b: 4, c: 5 } };
    expect(hexGame.waitingOn(state)).toEqual({ players: ["b", "c"], key: "3:discard" });
  });

  it("applies automatic actions to whoever is owed", () => {
    let state = start();
    for (let i = 0; i < 200; i++) {
      const [player] = hexGame.waitingOn(state).players;
      state = act(state, hexGame.autoAction(player!), "system").state;
    }
    expect(state.turn).toBeGreaterThan(10);
  });

  it("reports the result only once the game is over", () => {
    expect(hexGame.result(start())).toBeNull();
    let last = start();
    simulateGame("flow-result", { observe: (state) => (last = state) });
    const result = hexGame.result(last)!;
    expect(result.scores).toHaveLength(last.players.length);
    expect(last.players).toContain(result.winner);
    expect(hexGame.waitingOn(last).players).toEqual([]);
  });

  it("only lets simultaneous actions be stale", () => {
    expect(hexGame.allowsStale({ type: "rollForStart" })).toBe(true);
    expect(hexGame.allowsStale({ type: "discard", resources: {} })).toBe(true);
    expect(hexGame.allowsStale({ type: "proposeTrade", give: {}, receive: {} })).toBe(true);
    expect(hexGame.allowsStale({ type: "respondToTrade", offerId: 1, response: "accept" })).toBe(
      true,
    );
    expect(hexGame.allowsStale({ type: "endTurn" })).toBe(false);
    expect(hexGame.allowsStale({ type: "confirmTrade", offerId: 1, partner: "b" })).toBe(false);
  });
});
