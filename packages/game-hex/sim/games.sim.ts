import { expect, inject, it } from "vitest";

import { ACTION_TYPES, simulateGame } from "../test/support/simulate.js";

declare module "vitest" {
  interface ProvidedContext {
    shard: { index: number; count: number; games: number };
  }
  interface TaskMeta {
    games?: number;
    turns?: number;
    actions?: number;
  }
}

const { index, count, games } = inject("shard");

it(`simulates shard ${index + 1} of ${count}`, ({ task }) => {
  const used = new Set<string>();
  let turns = 0;
  let actions = 0;
  let played = 0;
  for (let game = index; game < games; game += count) {
    const result = simulateGame(`full-${game}`, { legalEvery: 20 });
    for (const type of result.used) used.add(type);
    turns += result.turns;
    actions += result.actions;
    played++;
  }
  task.meta.games = played;
  task.meta.turns = turns;
  task.meta.actions = actions;
  expect([...used].sort()).toEqual([...ACTION_TYPES].sort());
});
