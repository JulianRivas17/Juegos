import { asc, eq } from "drizzle-orm";
import { afterAll, afterEach, beforeAll, describe, expect, it } from "vitest";

import { matchActions, matchSnapshots, matches } from "../src/db/schema.js";
import { startMatch, type TestClient } from "./support/client.js";
import { FakeClock } from "./support/clock.js";
import { createFaults } from "./support/faults.js";
import { offline } from "./support/observe.js";
import { startServer, type Harness } from "./support/server.js";

const roll = { type: "rollForStart" };

describe("failed and ambiguous writes", () => {
  const clock = new FakeClock();
  const faults = createFaults();
  let harness: Harness;
  let open: TestClient[] = [];

  beforeAll(async () => {
    harness = await startServer({
      clock,
      wrapDatabase: faults.wrap,
      persistent: true,
      newSeed: () => "cd".repeat(32),
    });
  });
  afterEach(async () => {
    await offline(harness, open);
    open = [];
  });
  afterAll(() => harness.close());

  async function match() {
    const started = await startMatch(harness, { turnTimerSeconds: 60 });
    open = started.clients;
    await harness.server.idle();
    return started;
  }

  const actionsOf = (matchId: string) =>
    harness.server.database.db
      .select()
      .from(matchActions)
      .where(eq(matchActions.matchId, matchId))
      .orderBy(asc(matchActions.version));

  async function pass(ms: number) {
    clock.advance(ms);
    await harness.server.idle();
  }

  const updates = (client: TestClient) =>
    client.received.filter((message) => message.kind === "match:update").length;

  for (const when of ["before", "after"] as const) {
    it(`recovers when the commit fails ${when} taking effect and reads fail too`, async () => {
      const { clients, matchId } = await match();
      const [first] = clients as [TestClient];
      const deadline = first.latest(matchId).deadline!;
      const before = updates(first);

      faults.failCommit(when, 3);
      const failed = await first.command(matchId, roll, 0, "command-ambiguous");
      expect(failed).toMatchObject({ ok: false, error: { code: "INTERNAL" } });
      expect(updates(first)).toBe(before);

      // Each retry waits twice as long: 500 ms, then 1 s.
      await pass(499);
      expect(faults.readsLeft).toBe(2);
      await pass(1);
      expect(faults.readsLeft).toBe(1);
      await pass(999);
      expect(faults.readsLeft).toBe(1);
      await pass(1);
      expect(faults.readsLeft).toBe(0);
      expect(updates(first)).toBe(before);
      await pass(2000);

      const version = when === "after" ? 1 : 0;
      if (when === "after") {
        await Promise.all(clients.map((client) => client.reaches(matchId, 1)));
      }
      expect(first.latest(matchId)).toMatchObject({ version, deadline });
      // A retry of the command returns the first result, or applies it now.
      expect(await first.command(matchId, roll, 0, "command-ambiguous")).toEqual({
        ok: true,
        version: 1,
      });
      expect(await actionsOf(matchId)).toHaveLength(1);

      // The timer survived.
      await pass(deadline - clock.now() - 1);
      expect(await actionsOf(matchId)).toHaveLength(1);
      await pass(1);
      expect(await actionsOf(matchId)).toHaveLength(3);
    });
  }

  it("keeps retrying an expired timer whose writes fail, without spinning", async () => {
    const { clients, matchId } = await match();
    faults.failCommit("before");
    await pass(60_000);
    expect(await actionsOf(matchId)).toHaveLength(0);
    // Reading works again, so the match is reloaded and its overdue timer fires, and fails.
    faults.failCommit("before");
    await pass(500);
    await pass(0);
    expect(await actionsOf(matchId)).toHaveLength(0);
    // The second wait is twice the first.
    await pass(999);
    expect(await actionsOf(matchId)).toHaveLength(0);
    await pass(1);
    await pass(0);
    expect(await actionsOf(matchId)).toHaveLength(3);
    await clients[0]!.reaches(matchId, 3);
  });

  it("retries recovery after a restart until the timers are back", async () => {
    const { clients, matchId } = await match();
    await offline(harness, clients);
    await harness.restart(() => faults.failReads(1));
    expect(faults.readsLeft).toBe(0);
    await pass(500);
    // Nobody ever connects again, so only the restored timer can end the match.
    await pass(24 * 60 * 60 * 1000);
    const [row] = await harness.server.database.db
      .select()
      .from(matches)
      .where(eq(matches.id, matchId));
    expect(row!.status).toBe("abandoned");
  });

  it("retries pausing when the matches of a player cannot be listed", async () => {
    const { clients, matchId } = await match();
    const [last, ...others] = clients as [TestClient, TestClient, TestClient];
    await offline(harness, others);
    faults.failReads(1);
    await offline(harness, [last]);
    expect(faults.readsLeft).toBe(0);
    await pass(500);
    const [paused] = await harness.server.database.db
      .select()
      .from(matchSnapshots)
      .where(eq(matchSnapshots.matchId, matchId));
    expect(paused).toMatchObject({ unattendedSince: new Date(clock.now()), deadlineAt: null });
  });

  it("tells everyone when ending a match committed but seemed to fail", async () => {
    const { clients, roomId, matchId } = await match();
    const [host, guest] = clients as [TestClient, TestClient];
    faults.failCommit("after");
    expect((await host.post(`/api/rooms/${roomId}/end-match`)).status).toBe(500);
    await guest.until(() => guest.latest(matchId).status === "abandoned");
    await harness.server.idle();
    const { body } = await guest.request("GET", `/api/rooms/${roomId}`);
    expect(body.room).toMatchObject({ status: "lobby", matchId: null });
  });

  it("publishes a match whose start committed but seemed to fail", async () => {
    const { clients, roomId, matchId } = await match();
    const [host] = clients as [TestClient];
    await host.post(`/api/rooms/${roomId}/end-match`);
    for (const client of clients) {
      await client.post(`/api/rooms/${roomId}/ready`, { ready: true });
    }
    faults.failCommit("after");
    const response = await host.post(`/api/rooms/${roomId}/start`);
    expect(response.status).toBe(500);
    await pass(500);
    const { body } = await host.request("GET", `/api/rooms/${roomId}`);
    expect(body.room.status).toBe("playing");
    const next = body.room.matchId as string;
    expect(next).not.toBe(matchId);
    await host.until(() => {
      try {
        return host.latest(next).status === "active";
      } catch {
        return false;
      }
    });
    await pass(60_000);
    expect(await actionsOf(next)).toHaveLength(3);
  });
});
