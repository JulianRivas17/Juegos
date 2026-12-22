import { createRng } from "@bgp/game-core";
import { describe, expect, it } from "vitest";

import { RESOURCES, hexGame, type HexEvent, type HexState } from "../src/index.js";
import { clone } from "./support/scenario.js";
import { simulateGame } from "./support/simulate.js";

/** Changes only what `viewer` must not know. */
function scramble(original: HexState, viewer: string): HexState {
  const state = clone(original);
  for (const stream of Object.keys(state.rng) as (keyof HexState["rng"])[]) {
    state.rng[stream] = createRng("something else", stream);
  }
  state.deck.reverse();
  for (const player of state.players) {
    if (player === viewer) continue;
    const hand = state.hands[player]!;
    // Trade one card with the supply without changing any availability flag.
    const from = RESOURCES.find((r) => hand.resources[r] > 0 && state.supply[r] > 0);
    const to = RESOURCES.find((r) => r !== from && state.supply[r] > 1);
    if (from && to) {
      hand.resources[from]--;
      state.supply[from]++;
      hand.resources[to]++;
      state.supply[to]--;
    }
    const card = hand.cards[0];
    const other = state.deck.findIndex((kind) => kind !== card?.kind);
    if (card && other >= 0) [card.kind, state.deck[other]] = [state.deck[other]!, card.kind];
  }
  return state;
}

describe("hidden information (section 10)", () => {
  const samples: { state: HexState; events: HexEvent[] }[] = [];
  for (let game = 0; game < 6; game++) {
    let step = 0;
    simulateGame(`hidden-${game}`, {
      observe: (state, events) => {
        if (step++ % 15 === 0 || events.some((e) => e.type === "resourceStolen")) {
          samples.push({ state, events });
        }
      },
    });
  }

  it("views do not depend on secrets", () => {
    let changed = 0;
    for (const { state } of samples) {
      if (state.phase.type === "finished") continue;
      for (const viewer of [...state.players, "spectator"]) {
        const altered = scramble(state, viewer);
        changed += JSON.stringify(altered.hands) === JSON.stringify(state.hands) ? 0 : 1;
        expect(hexGame.viewFor(altered, viewer)).toEqual(hexGame.viewFor(state, viewer));
      }
    }
    expect(changed).toBeGreaterThan(100);
  });

  it("views expose no seed, generator, deck or supply counts", () => {
    for (const { state } of samples) {
      const view = hexGame.viewFor(state, state.players[0]!);
      for (const key of ["rng", "seed", "deck", "supply", "hands"]) {
        expect(view).not.toHaveProperty(key);
      }
      expect(Object.values(view.supplyAvailable).every((v) => typeof v === "boolean")).toBe(true);
    }
  });

  it("redacts stolen resources and bought cards for third parties", () => {
    let secrets = 0;
    for (const { state, events } of samples) {
      for (const event of events) {
        for (const viewer of [...state.players, "spectator"]) {
          const visible = hexGame.eventFor(event, viewer)!;
          if (event.type === "resourceStolen") {
            const party = viewer === event.thief || viewer === event.victim;
            expect("resource" in visible).toBe(party);
            secrets++;
          } else if (event.type === "developmentCardBought") {
            expect("card" in visible).toBe(viewer === event.player);
            secrets++;
          } else {
            expect(visible).toEqual(event);
          }
        }
      }
    }
    expect(secrets).toBeGreaterThan(0);
  });
});
