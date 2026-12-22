import { availableParallelism } from "node:os";

import { defineConfig } from "vitest/config";
import type { Reporter, TestModule } from "vitest/node";

const GAMES = 10_000;
// Leave two cores free for the rest of the machine.
const WORKERS = Math.max(1, availableParallelism() - 2);
// More shards than workers evens out the load.
const SHARDS = WORKERS * 4;

class Summary implements Reporter {
  private started = 0;

  onTestRunStart(): void {
    this.started = performance.now();
  }

  onTestRunEnd(modules: readonly TestModule[]): void {
    const total = { games: 0, turns: 0, actions: 0 };
    for (const module of modules) {
      for (const test of module.children.allTests()) {
        const meta = test.meta() as Partial<typeof total>;
        total.games += meta.games ?? 0;
        total.turns += meta.turns ?? 0;
        total.actions += meta.actions ?? 0;
      }
    }
    const seconds = ((performance.now() - this.started) / 1000).toFixed(1);
    const average = (value: number) => (value / Math.max(1, total.games)).toFixed(1);
    console.log(
      `Finished ${total.games}/${GAMES} games, average ${average(total.turns)} turns and ` +
        `${average(total.actions)} actions, ${WORKERS} workers, ${seconds}s`,
    );
  }
}

export default defineConfig({
  test: {
    allowOnly: false,
    maxWorkers: WORKERS,
    reporters: ["dot", new Summary()],
    projects: Array.from({ length: SHARDS }, (_, index) => ({
      test: {
        name: `shard-${index + 1}`,
        include: ["sim/games.sim.ts"],
        allowOnly: false,
        testTimeout: 1_800_000,
        provide: { shard: { index, count: SHARDS, games: GAMES } },
      },
    })),
  },
});
