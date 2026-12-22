import { createRng } from "@bgp/game-core";
import { describe, expect, it } from "vitest";

import { EDGE_IDS, edgeVertices, hexGame, vertexEdges, type HexState } from "../src/index.js";
import { longestRoadPath, roadLength } from "../src/longest-road.js";
import { chooseMove, createDice } from "./support/policy.js";

/** States sampled along seeded games, at every road built. */
function sampleStates(seed: string, every = 25): HexState[] {
  const dice = createDice(createRng(seed, "policy"));
  let state = hexGame.setup(
    ["a", "b", "c", "d"].slice(0, 3 + dice.below(2)),
    { board: "random" },
    seed,
  );
  const samples: HexState[] = [];
  for (let step = 0; step < 6000 && state.phase.type !== "finished"; step++) {
    const { action, actor } = chooseMove(dice, state);
    const result = hexGame.apply(state, action, actor);
    if (!result.ok) throw new Error(result.error.message);
    state = result.value.state;
    if (step % every === 0) samples.push(state);
  }
  samples.push(state);
  return samples;
}

describe("longestRoadPath", () => {
  it("returns a connected trail of the player's own roads as long as roadLength, over many games", () => {
    let checked = 0;
    for (let game = 0; game < 40; game++) {
      for (const state of sampleStates(`path-${game}`)) {
        for (const player of state.players) {
          const path = longestRoadPath(state.roads, state.buildings, player);
          expect(path.length).toBe(roadLength(state.roads, state.buildings, player));
          expect(new Set(path).size).toBe(path.length);
          for (const edge of path) expect(state.roads[edge]).toBe(player);
          // Consecutive paths share a corner: it is one trail, not loose pieces.
          for (let i = 1; i < path.length; i++) {
            const shared = edgeVertices(path[i - 1]!).filter((v) =>
              edgeVertices(path[i]!).includes(v),
            );
            expect(shared.length).toBeGreaterThan(0);
          }
          checked++;
        }
      }
    }
    expect(checked).toBeGreaterThan(1000);
  }, 120_000);

  it("is empty without roads and stops at another player's building", () => {
    expect(longestRoadPath({}, {}, "a")).toEqual([]);
    // Three roads in a row: v0 - v1 - v2 - v3, with a rival settlement on v1.
    const [v0, v1] = edgeVertices(EDGE_IDS[0]!);
    const second = vertexEdges(v1).find((e) => e !== EDGE_IDS[0])!;
    const v2 = edgeVertices(second).find((v) => v !== v1)!;
    const third = vertexEdges(v2).find((e) => e !== second && !edgeVertices(e).includes(v1))!;
    const roads = { [EDGE_IDS[0]!]: "a", [second]: "a", [third]: "a" };
    expect(v0).not.toBe(v2);
    expect(longestRoadPath(roads, {}, "a")).toHaveLength(3);
    const blocked = longestRoadPath(roads, { [v1]: { owner: "b", kind: "settlement" } }, "a");
    expect(new Set(blocked)).toEqual(new Set([second, third]));
  });
});
