import { hexGame, longestRoadPath } from "@bgp/game-hex";
import { describe, expect, it } from "vitest";

import { studioGame } from "../src/studio/states.js";

const pieces = (view: { buildings: object; roads: object }) =>
  Object.keys(view.buildings).length + Object.keys(view.roads).length;

describe("studio states", () => {
  it("plays seeded games forward with the real engine", () => {
    const setup = studioGame("s1", 4, "random", "setup");
    const mid = studioGame("s1", 4, "random", "midgame");
    const late = studioGame("s1", 4, "random", "late");
    expect(pieces(setup.view)).toBe(0);
    expect(pieces(mid.view)).toBeGreaterThan(16);
    expect(pieces(late.view)).toBeGreaterThan(pieces(mid.view));
    expect(late.moves).toBeGreaterThan(mid.moves);
    // Every state came from legal moves, so the engine still accepts the position.
    expect(hexGame.waitingOn(late.state).key).toBeTruthy();
  });

  it("is deterministic for a seed", () => {
    const a = studioGame("same", 3, "standard", "midgame");
    const b = studioGame("same", 3, "standard", "midgame");
    expect(JSON.stringify(a.view)).toBe(JSON.stringify(b.view));
    expect(Object.keys(a.colors)).toHaveLength(3);
  });

  it("fills the crowded board as densely as the corners allow", () => {
    const { view } = studioGame("crowd", 4, "random", "crowded");
    for (const player of ["you", "ana", "ben", "cleo"]) {
      const roads = Object.values(view.roads).filter((owner) => owner === player).length;
      const buildings = Object.values(view.buildings).filter((b) => b.owner === player);
      expect(roads).toBe(15);
      expect(buildings.length).toBeGreaterThanOrEqual(4);
      expect(buildings.filter((b) => b.kind === "city").length).toBeGreaterThanOrEqual(1);
    }
    // Greedy filling reaches about 21 of the 27 corners the spacing rule could hold at best.
    expect(Object.keys(view.buildings).length).toBeGreaterThanOrEqual(20);
  });

  it("finds a longest trail made of the player's own connected roads", () => {
    const { view } = studioGame("s1", 4, "random", "late");
    const path = longestRoadPath(view.roads, view.buildings, "you");
    expect(path.length).toBeGreaterThan(0);
    for (const edge of path) expect(view.roads[edge]).toBe("you");
  });
});
