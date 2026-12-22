import { describe, expect, it } from "vitest";

import { ACTION_TYPES, simulateGame } from "./support/simulate.js";

describe("seeded games (sample)", () => {
  it("hold every invariant, replay exactly, finish and cover every action", () => {
    const used = new Set<string>();
    for (let game = 0; game < 200; game++) {
      const result = simulateGame(`sample-${game}`, { legalEvery: 7 });
      for (const type of result.used) used.add(type);
    }
    expect([...used].sort()).toEqual([...ACTION_TYPES].sort());
  }, 120_000);
});
