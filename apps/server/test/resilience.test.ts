import { asc, eq } from "drizzle-orm";
import { afterAll, afterEach, beforeAll, describe, expect, it, vi } from "vitest";

import { loadConfig } from "../src/config.js";
import { matchActions, matches, matchPlayers, roomMembers, rooms } from "../src/db/schema.js";
import { countActiveMatches } from "../src/repositories/matches.js";
import { TestClient, openRoom, startMatch } from "./support/client.js";
import { FakeClock } from "./support/clock.js";
import { createFaults } from "./support/faults.js";
import { offline, online } from "./support/observe.js";
import { startServer, type Harness, type HarnessOptions } from "./support/server.js";

const MINUTE = 60_000;
const HOUR = 60 * MINUTE;
const roll = { type: "rollForStart" };

describe("resilience and withdrawal", () => {
  const clock = new FakeClock();
  const faults = createFaults();
  let harness: Harness;
  let open: TestClient[] = [];

  beforeAll(async () => {
    harness = await startServer({
      clock,
      wrapDatabase: faults.wrap,
      newSeed: () => "cd".repeat(32),
    });
  });
  afterEach(async () => {
    await offline(harness, open);
    open = [];
  });
  afterAll(() => harness.close());

  async function pass(ms: number) {
    clock.advance(ms);
    await harness.server.idle();
  }

  async function table() {
    const opened = await openRoom(harness);
    open = opened.clients;
    await online(harness, open);
    return { ...opened, clients: open as [TestClient, TestClient, TestClient] };
  }

  async function match(turnTimerSeconds: number | null = null) {
    const started = await startMatch(harness, { turnTimerSeconds });
    open = started.clients;
    await harness.server.idle();
    return { ...started, clients: open as [TestClient, TestClient, TestClient] };
  }

  const db = () => harness.server.database.db;
  const hostOf = async (roomId: string) =>
    (await db().select().from(rooms).where(eq(rooms.id, roomId)))[0]?.hostId;
  const actorsOf = async (matchId: string) =>
    (
      await db()
        .select()
        .from(matchActions)
        .where(eq(matchActions.matchId, matchId))
        .orderBy(asc(matchActions.version))
    ).map((action) => action.actorId);
  const matchStatus = async (matchId: string) =>
    (await db().select().from(matches).where(eq(matches.id, matchId)))[0]?.status;
  const code = async (request: Promise<{ body: { error?: { code: string } } | null }>) =>
    (await request).body?.error?.code;

  it("retries a host handover whose check failed", async () => {
    const { clients, roomId } = await table();
    const [host, second] = clients;
    await offline(harness, [host]);
    faults.failReads(1);
    await pass(MINUTE);
    expect(faults.readsLeft).toBe(0);
    expect(await hostOf(roomId)).toBe(host.id);
    await pass(500);
    expect(await hostOf(roomId)).toBe(second.id);
  });

  // The reads before the failing one: the matches of the player, then their rooms.
  for (const [what, skip] of [
    ["listing the rooms", 1],
    ["reading the room", 2],
  ] as const) {
    it(`still hands over when ${what} fails as the host leaves`, async () => {
      const { clients, roomId } = await table();
      const [host, second] = clients;
      faults.failReads(1, skip);
      await offline(harness, [host]);
      expect(faults.readsLeft).toBe(0);
      await pass(500);
      await pass(MINUTE);
      expect(await hostOf(roomId)).toBe(second.id);
    });
  }

  it("broadcasts a committed move even when a second write fails before it settles", async () => {
    const { clients, matchId } = await match(60);
    const [first, second] = clients;
    faults.failCommit("after", 1);
    expect(await first.command(matchId, roll, 0)).toMatchObject({ ok: false });
    expect(first.latest(matchId).version).toBe(0);
    faults.failCommit("before");
    expect(await second.command(matchId, roll, 1)).toMatchObject({
      ok: false,
      error: { code: "INTERNAL" },
    });
    await Promise.all(clients.map((client) => client.reaches(matchId, 1)));
  });

  it("clears automatic play on retry, even if the player has left again", async () => {
    const { clients, roomId, matchId } = await match();
    const [host, , third] = clients;
    await offline(harness, [third]);
    await pass(MINUTE + 1);
    const body = { playerId: third.id, enabled: true };
    expect((await host.post(`/api/rooms/${roomId}/auto-play`, body)).status).toBe(200);
    const flagged = async () =>
      (await db().select().from(matchPlayers).where(eq(matchPlayers.matchId, matchId))).filter(
        (seat) => seat.autoPlay,
      ).length;

    faults.failUpdates(1);
    await online(harness, [third]);
    expect(await flagged()).toBe(1);
    await offline(harness, [third]);
    await pass(500);
    expect(await flagged()).toBe(0);
  });

  it("lets a lost recovery response be repeated until the new session is used", async () => {
    const owner = await new TestClient(harness).register("Unlucky");
    const recover = (client: TestClient) =>
      client.post("/api/session/recover", { recoveryToken: owner.recoveryToken });
    const lost = new TestClient(harness);
    faults.failCommit("after");
    expect((await recover(lost)).status).toBe(500);
    const unused = new TestClient(harness);
    expect((await recover(unused)).status).toBe(200);
    const retried = new TestClient(harness);
    expect((await recover(retried)).status).toBe(200);
    // Never two valid sessions.
    expect((await unused.request("GET", "/api/session")).status).toBe(401);
    expect((await retried.request("GET", "/api/session")).status).toBe(200);
    expect(await code(recover(new TestClient(harness)))).toBe("INVALID_RECOVERY_TOKEN");
  });

  it("forgets a spent recovery token after ten minutes", async () => {
    const owner = await new TestClient(harness).register("Slow");
    const body = { recoveryToken: owner.recoveryToken };
    const unused = new TestClient(harness);
    await unused.post("/api/session/recover", body);
    clock.advance(10 * MINUTE);
    const late = new TestClient(harness).post("/api/session/recover", body);
    expect(await code(late)).toBe("INVALID_RECOVERY_TOKEN");
    expect((await unused.request("GET", "/api/session")).status).toBe(200);
  });

  it("plays a withdrawn seat at once and sends its player nothing more", async () => {
    const { clients, roomId, matchId } = await match();
    const [host, quitter] = clients;
    const withdraw = `/api/rooms/${roomId}/withdraw`;
    expect((await quitter.post(withdraw)).status).toBe(204);
    await quitter.until(() => quitter.received.some((m) => m.kind === "room:removed"));
    const heard = quitter.received.length;

    expect(await host.command(matchId, roll, 0)).toMatchObject({ ok: true });
    await host.reaches(matchId, 2);
    await harness.server.idle();
    expect(await actorsOf(matchId)).toEqual(["system", host.id]);
    await host.post(`/api/rooms/${roomId}/leave`);
    expect(quitter.received).toHaveLength(heard);

    expect(await code(quitter.request("GET", `/api/rooms/${roomId}`))).toBe("NOT_FOUND");
    expect(await code(quitter.post(withdraw))).toBe("NOT_FOUND");
    expect(await quitter.command(matchId, roll, 2)).toMatchObject({
      error: { code: "NOT_FOUND" },
    });
    await expect(quitter.subscribe(matchId)).rejects.toThrow("NOT_FOUND");
    expect(await countActiveMatches(db(), quitter.id)).toBe(0);
    expect(await countActiveMatches(db(), host.id)).toBe(1);
  });

  it("plays a withdrawn seat without waiting for the turn timer", async () => {
    const { clients, roomId, matchId } = await match(60);
    const [host, second] = clients;
    await host.post(`/api/rooms/${roomId}/withdraw`);
    await harness.server.idle();
    await second.reaches(matchId, 1);
    expect(await actorsOf(matchId)).toEqual(["system"]);
    // Hosting passed on.
    expect(await hostOf(roomId)).toBe(second.id);
  });

  it("abandons a match with fewer than two people, keeping it in their history", async () => {
    const { clients, roomId, matchId } = await match();
    const [host, second, third] = clients;
    const withdraw = `/api/rooms/${roomId}/withdraw`;
    await second.post(withdraw);
    expect((await third.post(withdraw)).status).toBe(204);
    await harness.server.idle();
    expect(await matchStatus(matchId)).toBe("abandoned");
    expect((await host.request("GET", `/api/rooms/${roomId}`)).body.room).toMatchObject({
      status: "lobby",
    });
    expect(await code(host.post(withdraw))).toBe("GAME_FINISHED");
    for (const client of clients) {
      const { body } = await client.request("GET", "/api/history");
      expect(body.matches.map((m: { matchId: string }) => m.matchId)).toContain(matchId);
    }
  });

  it("deletes a room when its last member leaves", async () => {
    const { clients, roomId } = await table();
    for (const client of clients) await client.post(`/api/rooms/${roomId}/leave`);
    await harness.server.idle();
    expect(await db().select().from(rooms).where(eq(rooms.id, roomId))).toEqual([]);
  });
});

async function withServer(
  options: HarnessOptions,
  run: (harness: Harness, clock: FakeClock) => Promise<void>,
) {
  const clock = new FakeClock();
  const harness = await startServer({ clock, ...options });
  try {
    await run(harness, clock);
  } finally {
    await harness.close();
  }
}

describe("startup and limits", () => {
  it("does not count downtime as absence for an hour after startup", async () => {
    await withServer({ persistent: true }, async (harness, clock) => {
      const playing = await startMatch(harness);
      const idle = await openRoom(harness);
      await offline(harness, playing.clients);
      await harness.restart(() => clock.advance(8 * 24 * HOUR));
      const { db } = harness.server.database;
      const state = async () => ({
        match: (await db.select().from(matches))[0]?.status,
        idleRoom: (await db.select().from(rooms).where(eq(rooms.id, idle.roomId))).length,
      });
      clock.advance(HOUR - 1);
      await harness.server.idle();
      await harness.server.services.rooms.sweep();
      expect(await state()).toEqual({ match: "active", idleRoom: 1 });
      clock.advance(1);
      await harness.server.idle();
      expect(await state()).toEqual({ match: "abandoned", idleRoom: 0 });
    });
  });

  it("checks only occupied rooms at startup, spread out", async () => {
    await withServer({ persistent: true }, async (harness, clock) => {
      const tables = [await openRoom(harness), await openRoom(harness), await openRoom(harness)];
      await harness.server.database.db
        .delete(roomMembers)
        .where(eq(roomMembers.roomId, tables[0]!.roomId));
      const schedule = vi.spyOn(clock, "schedule");
      await harness.restart();
      const checks = schedule.mock.calls
        .map(([delay]) => delay)
        .filter((delay) => delay >= MINUTE && delay < 2 * MINUTE);
      expect(checks).toEqual([MINUTE, MINUTE + 30_000]);
    });
  });

  it("limits signed in routes per player, and more loosely per address", async () => {
    const env = { RATE_LIMIT_AUTH_PER_MINUTE: "3", RATE_LIMIT_AUTH_IP_PER_MINUTE: "6" };
    await withServer({ env }, async (harness) => {
      const [a, b, c] = [
        await new TestClient(harness).register("A"),
        await new TestClient(harness).register("B"),
        await new TestClient(harness).register("C"),
      ];
      const create = async (client: TestClient) =>
        (await client.post("/api/rooms", { gameId: "hex" })).status;
      for (let i = 0; i < 3; i++) expect(await create(a)).toBe(201);
      expect(await create(a)).toBe(429);
      expect(await create(b)).toBe(201);
      expect(await create(b)).toBe(201);
      expect(await create(c)).toBe(429);
    });
  });

  it("allows forty sockets per address by default", () => {
    expect(loadConfig({}).maxSocketsPerIp).toBe(40);
  });
});
