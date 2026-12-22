import type { CommandAck, MatchUpdate, Room } from "@bgp/protocol";
import { asc, eq } from "drizzle-orm";
import { afterAll, afterEach, beforeAll, describe, expect, it } from "vitest";

import { matchActions } from "../src/db/schema.js";
import { openRoom, startMatch, type TestClient } from "./support/client.js";
import { FakeClock } from "./support/clock.js";
import { createFaults } from "./support/faults.js";
import { offline, online, seen } from "./support/observe.js";
import { startServer, type Harness } from "./support/server.js";

const DAY = 24 * 60 * 60 * 1000;

describe("absence and abandonment", () => {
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

  async function pass(ms: number) {
    clock.advance(ms);
    await harness.server.idle();
  }

  const actionsOf = (matchId: string) =>
    harness.server.database.db
      .select()
      .from(matchActions)
      .where(eq(matchActions.matchId, matchId))
      .orderBy(asc(matchActions.version));

  const roomOf = async (client: TestClient, roomId: string) =>
    (await client.request("GET", `/api/rooms/${roomId}`)).body.room as Room;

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

  it("hands hosting to the longest standing connected member, for good", async () => {
    const { clients, roomId } = await table();
    const [host, second, third] = clients;
    await offline(harness, [host]);
    await pass(59_999);
    expect((await roomOf(third, roomId)).hostId).toBe(host.id);
    await pass(1);
    await third.until(() =>
      third.received.some((m) => m.kind === "room:update" && (m.body as Room).hostId === second.id),
    );

    await online(harness, [host]);
    expect((await roomOf(host, roomId)).hostId).toBe(second.id);
    await harness.restart();
    expect((await roomOf(host, roomId)).hostId).toBe(second.id);
  });

  it("hands over from a host who never opened a connection", async () => {
    const { clients, roomId } = await openRoom(harness);
    const [, second] = clients as [TestClient, TestClient];
    open = clients;
    await online(harness, [second]);
    await pass(59_999);
    expect((await roomOf(second, roomId)).hostId).toBe(clients[0]!.id);
    await pass(1);
    expect((await roomOf(second, roomId)).hostId).toBe(second.id);
  });

  it("does not leave hosting with an absent member who inherits it", async () => {
    const { clients, roomId } = await openRoom(harness);
    const [host, second, third] = clients as [TestClient, TestClient, TestClient];
    open = clients;
    await online(harness, [host, third]);
    await pass(61_000);
    await host.post(`/api/rooms/${roomId}/leave`);
    await pass(0);
    expect((await roomOf(second, roomId)).hostId).toBe(third.id);
  });

  it("keeps playing for absent players beyond one turn of work", async () => {
    const { clients, roomId, matchId, absent } = await placing();
    const [host] = clients;
    const others = clients.filter((client) => client !== host);
    expect(others).toContain(absent);
    await offline(harness, others);
    await pass(60_001);
    for (const other of others) await autoPlay(host, roomId, other.id);
    await harness.server.idle();
    // Only the connected host is ever left to act.
    for (let turn = 0; turn < 4; turn++) {
      const update = await host.subscribe(matchId);
      expect(update.waitingOn).toEqual([host.id]);
      await host.command(matchId, update.legalActions[0]!);
      await harness.server.idle();
    }
    const actions = await actionsOf(matchId);
    const longest = Math.max(
      ...actions
        .map((a) => (a.actorId === "system" ? "s" : "-"))
        .join("")
        .split("-")
        .map((run) => run.length),
    );
    // More in a row than one batch of automatic steps.
    expect(longest).toBeGreaterThan(4);
  });

  it("hands over on the next arrival when nobody was there, also during a match", async () => {
    const { clients, roomId } = await match();
    const [host, second] = clients;
    await offline(harness, clients);
    await pass(61_000);
    expect((await roomOf(second, roomId)).hostId).toBe(host.id);
    await online(harness, [second]);
    expect((await roomOf(second, roomId)).hostId).toBe(second.id);
  });

  /** Past the starting rolls, with a player other than the host owed two placements. */
  async function placing() {
    const started = await match();
    const { clients, matchId } = started;
    const [host] = clients;
    for (let version = 0; ; version++) {
      await Promise.all(clients.map((client) => client.reaches(matchId, version)));
      const update = host.latest(matchId);
      const actor = clients.find((client) => client.id === update.waitingOn[0])!;
      const phase = (update.view as { phase: { type: string } }).phase.type;
      if (phase === "setupSettlement" && actor !== host) {
        return { ...started, absent: actor, version };
      }
      await actor.command(matchId, actor.latest(matchId).legalActions[0]!);
    }
  }

  const autoPlay = (host: TestClient, roomId: string, playerId: string) =>
    host.post(`/api/rooms/${roomId}/auto-play`, { playerId, enabled: true });

  it("treats a repeated request for automatic play as no change", async () => {
    const { clients, roomId, matchId, absent, version } = await placing();
    const [host] = clients;
    await offline(harness, [absent]);
    await pass(60_001);
    const enabled = (await autoPlay(host, roomId, absent.id)).body.room as Room;
    await harness.server.idle();
    const played = (await actionsOf(matchId)).length;
    expect(played).toBeGreaterThan(version);
    const repeated = (await autoPlay(host, roomId, absent.id)).body.room as Room;
    await harness.server.idle();
    expect(repeated.version).toBe(enabled.version);
    expect(await actionsOf(matchId)).toHaveLength(played);
  });

  it("never plays for someone who has returned in the meantime", async () => {
    const { clients, roomId, matchId, absent, version } = await placing();
    const [host] = clients;
    await offline(harness, [absent]);
    await pass(60_001);
    const gate = faults.hold();
    const request = autoPlay(host, roomId, absent.id);
    await gate.arrived;
    // Back while the first automatic step is being written.
    await absent.connect();
    await seen(harness, [absent], true);
    gate.release();
    expect((await request).status).toBe(200);
    await harness.server.idle();
    // The settlement was already under way; the road is left to its owner.
    expect(await actionsOf(matchId)).toHaveLength(version + 1);
    const update = await absent.subscribe(matchId);
    expect(update.waitingOn).toEqual([absent.id]);
    expect((await roomOf(host, roomId)).members.some((m) => m.autoPlay)).toBe(false);
  });

  it("stops automatic play when the last connected player leaves", async () => {
    const { clients, roomId, matchId, absent } = await placing();
    const [host] = clients;
    await offline(harness, [absent]);
    await pass(60_001);
    const gate = faults.hold();
    const request = autoPlay(host, roomId, absent.id);
    await gate.arrived;
    const before = (await actionsOf(matchId)).length;
    clients.forEach((client) => client.disconnect());
    await seen(harness, clients, false);
    gate.release();
    await request;
    await harness.server.idle();
    expect(await actionsOf(matchId)).toHaveLength(before + 1);
  });

  it("marks a match abandoned after a day with nobody connected, across a restart", async () => {
    const { clients, roomId, matchId } = await match(60);
    const [host] = clients;
    await offline(harness, clients);
    await pass(DAY / 2);
    await harness.restart();
    await pass(DAY / 2 - 1);
    expect((await roomOf(host, roomId)).status).toBe("playing");
    await pass(1);
    const room = await roomOf(host, roomId);
    expect(room).toMatchObject({ status: "lobby", matchId: null });
    expect(room.members.some((member) => member.ready)).toBe(false);
    const { body } = await host.request("GET", "/api/history");
    expect(body.matches[0]).toMatchObject({ matchId, status: "abandoned", winnerId: null });
  });

  it("lets the host end a match without a winner and tells everyone", async () => {
    const { clients, roomId, matchId } = await match(60);
    const [host, guest] = clients;
    const response = await host.post(`/api/rooms/${roomId}/end-match`);
    expect(response.body.room).toMatchObject({ status: "lobby", matchId: null });
    await guest.until(() => guest.latest(matchId).status === "abandoned");
    const update: MatchUpdate = guest.latest(matchId);
    expect(update).toMatchObject({ deadline: null, waitingOn: [], legalActions: [] });
    const ack: CommandAck = await guest.command(matchId, { type: "rollForStart" });
    expect(ack).toMatchObject({ ok: false, error: { code: "MATCH_ABANDONED" } });
    await pass(2 * DAY);
    expect(await actionsOf(matchId)).toHaveLength(0);
    const again = await host.post(`/api/rooms/${roomId}/end-match`);
    expect(again.body.error.code).toBe("GAME_FINISHED");
  });
});
