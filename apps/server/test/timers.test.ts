import type { HexView } from "@bgp/game-hex";
import type { Room } from "@bgp/protocol";
import { asc, eq } from "drizzle-orm";
import { afterAll, afterEach, beforeAll, describe, expect, it } from "vitest";

import { matchActions } from "../src/db/schema.js";
import { startMatch, type TestClient } from "./support/client.js";
import { FakeClock } from "./support/clock.js";
import { offline } from "./support/observe.js";
import { startServer, type Harness } from "./support/server.js";

describe("turn timers and automatic play", () => {
  const clock = new FakeClock();
  let harness: Harness;
  let open: TestClient[] = [];

  beforeAll(async () => {
    harness = await startServer({ clock, persistent: true, newSeed: () => "cd".repeat(32) });
  });
  afterEach(async () => {
    open.forEach((client) => client.disconnect());
    open = [];
    await harness.server.services.matches.idle();
  });
  afterAll(() => harness.close());

  async function match(turnTimerSeconds: number | null) {
    const started = await startMatch(harness, { turnTimerSeconds });
    open = started.clients;
    return started;
  }

  const actionsOf = (matchId: string) =>
    harness.server.database.db
      .select()
      .from(matchActions)
      .where(eq(matchActions.matchId, matchId))
      .orderBy(asc(matchActions.version));

  /** Advances time and waits for what it set off. */
  async function pass(ms: number) {
    clock.advance(ms);
    await harness.server.services.matches.idle();
  }

  const phaseOf = (client: TestClient, matchId: string) =>
    (client.latest(matchId).view as HexView).phase.type;

  async function owed(clients: TestClient[], matchId: string) {
    const [id] = clients[0]!.latest(matchId).waitingOn;
    return clients.find((client) => client.id === id)!;
  }

  /** Rolls until placement starts, so that one player is owed one decision. */
  async function toPlacement(clients: TestClient[], matchId: string) {
    let version = clients[0]!.latest(matchId).version;
    while (phaseOf(clients[0]!, matchId) === "startingRoll") {
      await (await owed(clients, matchId)).command(matchId, { type: "rollForStart" });
      version++;
      await Promise.all(clients.map((client) => client.reaches(matchId, version)));
    }
    return version;
  }

  it("applies safe defaults for everyone still owed when time runs out", async () => {
    const { clients, matchId } = await match(60);
    const [first] = clients as [TestClient];
    const deadline = first.latest(matchId).deadline!;
    expect(deadline).toBe(clock.now() + 60_000);

    clock.advance(10_000);
    await first.command(matchId, { type: "rollForStart" });
    // One roll does not end the period, so the clock keeps running.
    expect(first.latest(matchId).deadline).toBe(deadline);
    await pass(49_999);
    expect(await actionsOf(matchId)).toHaveLength(1);

    await pass(1);
    const actions = await actionsOf(matchId);
    expect(actions.map((a) => a.actorId)).toEqual([first.id, "system", "system"]);
    await first.reaches(matchId, 3);
    expect(first.latest(matchId).deadline).toBe(clock.now() + 60_000);

    // The match carries on by itself, turn after turn.
    for (let i = 0; i < 40; i++) await pass(60_000);
    const view = (await first.subscribe(matchId)).view as HexView;
    expect(view.turn).toBeGreaterThan(5);
  });

  it("pauses when everyone is gone and resumes with what was left, across a restart", async () => {
    const { clients, matchId } = await match(90);
    const version = await toPlacement(clients, matchId);
    const [first] = clients as [TestClient];
    clock.advance(30_000);
    await offline(harness, clients);

    // Paused: neither time nor a restart costs anything.
    await pass(60 * 60_000);
    await harness.restart(() => clock.advance(60 * 60_000));
    await pass(60 * 60_000);
    expect(await actionsOf(matchId)).toHaveLength(version);

    await first.connect();
    const resumed = await first.subscribe(matchId);
    expect(resumed.deadline).toBe(clock.now() + 60_000);
    await pass(59_999);
    expect(await actionsOf(matchId)).toHaveLength(version);
    await pass(1);
    expect(await actionsOf(matchId)).toHaveLength(version + 1);
  });

  it("gives a resumed turn at least fifteen seconds", async () => {
    const { clients, matchId } = await match(60);
    await toPlacement(clients, matchId);
    clock.advance(59_000);
    await offline(harness, clients);
    await clients[0]!.connect();
    expect((await clients[0]!.subscribe(matchId)).deadline).toBe(clock.now() + 15_000);
  });

  it("settles a command and the deadline in the order they arrive", async () => {
    const { matches } = harness.server.services;
    for (const commandFirst of [true, false]) {
      const { clients, matchId } = await match(60);
      const version = await toPlacement(clients, matchId);
      const actor = await owed(clients, matchId);
      const action = actor.latest(matchId).legalActions[0]!;
      const send = () =>
        matches.command(actor.id, {
          matchId,
          commandId: "command-at-deadline",
          expectedVersion: version,
          action,
        });

      const deadline = actor.latest(matchId).deadline!;
      clock.advance(deadline - clock.now() - 1);
      let ack;
      if (commandFirst) {
        const pending = send();
        clock.advance(1);
        ack = await pending;
      } else {
        clock.advance(1);
        ack = await send();
      }
      await matches.idle();

      const actions = await actionsOf(matchId);
      expect(actions).toHaveLength(version + 1);
      expect(actions.at(-1)!.actorId).toBe(commandFirst ? actor.id : "system");
      expect(ack.ok).toBe(commandFirst);
      if (!ack.ok) expect(ack.error.code).toBe("STALE_VERSION");
      clients.forEach((client) => client.disconnect());
    }
  });

  it("waits without a timer until the host turns on automatic play", async () => {
    const { clients, roomId, matchId } = await match(null);
    const version = await toPlacement(clients, matchId);
    const [host] = clients as [TestClient];
    // Make sure the absent player is not the host.
    let absent = await owed(clients, matchId);
    let current = version;
    while (absent === host) {
      await host.command(matchId, host.latest(matchId).legalActions[0]!);
      current++;
      await Promise.all(clients.map((client) => client.reaches(matchId, current)));
      absent = await owed(clients, matchId);
    }
    const autoPlay = (enabled: boolean) =>
      host.post(`/api/rooms/${roomId}/auto-play`, { playerId: absent.id, enabled });

    expect(host.latest(matchId).deadline).toBeNull();
    await pass(24 * 60 * 60_000);
    expect(await actionsOf(matchId)).toHaveLength(current);
    expect((await autoPlay(true)).body.error.code).toBe("PLAYER_CONNECTED");

    /** The members in the latest room update the host received. */
    const members = () => {
      const update = host.received.filter((m) => m.kind === "room:update").at(-1);
      return (update?.body as Room | undefined)?.members ?? [];
    };
    const everyoneBack = () =>
      members().length === 3 && members().every((m) => m.connected && !m.autoPlay);
    await host.until(everyoneBack);
    absent.disconnect();
    await host.until(() => members().some((m) => m.playerId === absent.id && !m.connected));
    await pass(60_000);
    expect((await autoPlay(true)).body.error.code).toBe("PLAYER_CONNECTED");
    await pass(1);
    const enabled = await autoPlay(true);
    expect(enabled.status).toBe(200);
    await harness.server.services.matches.idle();
    const played = await actionsOf(matchId);
    expect(played.length).toBeGreaterThan(current);
    expect(played.slice(current).every((a) => a.actorId === "system")).toBe(true);

    await absent.connect();
    await host.until(everyoneBack);
    await absent.subscribe(matchId);
  });

  it("refuses automatic play when the match has a timer", async () => {
    const { clients, roomId } = await match(120);
    const [host, guest] = clients as [TestClient, TestClient];
    const response = await host.post(`/api/rooms/${roomId}/auto-play`, {
      playerId: guest.id,
      enabled: true,
    });
    expect(response.body.error.code).toBe("TIMER_ENABLED");
  });
});
