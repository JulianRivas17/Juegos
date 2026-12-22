/** Makes the database fail or stall exactly when a test asks. */
import type { Database, Db } from "../../src/db/database.js";

export interface Gate {
  /** Resolves when a transaction has reached the gate. */
  arrived: Promise<void>;
  release(): void;
}

export function createFaults() {
  let commit: "before" | "after" | null = null;
  let readsAfterCommit = 0;
  let failingReads = 0;
  let healthyReads = 0;
  let failingUpdates = 0;
  let gate: { arrive(): void; released: Promise<void> } | null = null;

  return {
    /**
     * The next transaction fails, either before or after it takes effect. From then
     * on, `failingReadsAfter` queries that read fail too.
     */
    failCommit(when: "before" | "after", failingReadsAfter = 0) {
      commit = when;
      readsAfterCommit = failingReadsAfter;
    },
    /** The next `count` queries that read fail, after `skip` that succeed. */
    failReads(count: number, skip = 0) {
      failingReads = count;
      healthyReads = skip;
    },
    /** The next `count` updates outside a transaction fail. */
    failUpdates(count: number) {
      failingUpdates = count;
    },
    get readsLeft() {
      return failingReads;
    },
    /** Holds the next transaction before it runs. */
    hold(): Gate {
      let arrive = () => {};
      let release = () => {};
      const arrived = new Promise<void>((resolve) => (arrive = resolve));
      const released = new Promise<void>((resolve) => (release = resolve));
      gate = { arrive, released };
      return { arrived, release };
    },
    wrap(database: Database): Database {
      const db = new Proxy(database.db, {
        get(target, property) {
          const value = Reflect.get(target, property) as unknown;
          if (typeof value !== "function") return value;
          const call = value.bind(target) as (...args: unknown[]) => unknown;
          if (property === "select" || property === "selectDistinct") {
            return (...args: unknown[]) => {
              if (healthyReads > 0) healthyReads--;
              else if (failingReads > 0) {
                failingReads--;
                throw new Error("Injected read failure");
              }
              return call(...args);
            };
          }
          if (property === "update") {
            return (...args: unknown[]) => {
              if (failingUpdates > 0) {
                failingUpdates--;
                throw new Error("Injected update failure");
              }
              return call(...args);
            };
          }
          if (property !== "transaction") return call;
          return async (...args: unknown[]) => {
            const held = gate;
            gate = null;
            if (held) {
              held.arrive();
              await held.released;
            }
            const fault = commit;
            commit = null;
            const fail = () => {
              failingReads = readsAfterCommit;
              readsAfterCommit = 0;
              throw new Error(`Injected failure ${fault} commit`);
            };
            if (fault === "before") fail();
            const result = await call(...args);
            if (fault === "after") fail();
            return result;
          };
        },
      }) as Db;
      return { ...database, db };
    },
  };
}
