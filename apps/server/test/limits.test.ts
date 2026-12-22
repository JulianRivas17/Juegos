import type { Room } from "@bgp/protocol";
import { sql } from "drizzle-orm";
import { describe, expect, it } from "vitest";

import { networkKey } from "../src/domain/network.js";
import { TestClient, openRoom, startMatch } from "./support/client.js";
import { FakeClock } from "./support/clock.js";
import { createFaults } from "./support/faults.js";
import { offline, online, seen } from "./support/observe.js";
import { ORIGIN, startServer, type Harness, type HarnessOptions } from "./support/server.js";

const DAY = 24 * 60 * 60 * 1000;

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

describe("limits", () => {
  it("allows ten rooms and three running matches per player", async () => {
    await withServer({}, async (harness) => {
      const first = await openRoom(harness);
      const [host] = first.clients as [TestClient];
      const rooms = [first.roomId];
      const invites = [first.inviteToken];
      for (let i = 1; i < 10; i++) {
        const { body } = await host.post("/api/rooms", { gameId: "hex" });
        const room = body.room as Room;
        rooms.push(room.id);
        invites.push(room.inviteToken!);
      }
      const eleventh = await host.post("/api/rooms", { gameId: "hex" });
      expect(eleventh.body.error.code).toBe("TOO_MANY_ROOMS");
      const other = await new TestClient(harness).register("Other");
      const theirs = (await other.post("/api/rooms", { gameId: "hex" })).body.room as Room;
      const full = await host.post("/api/rooms/join", { inviteToken: theirs.inviteToken });
      expect(full.body.error.code).toBe("TOO_MANY_ROOMS");
      // A room already joined is no new membership.
      expect((await host.post("/api/rooms/join", { inviteToken: invites[0] })).status).toBe(200);

      const starts = [];
      for (const [index, roomId] of rooms.slice(0, 4).entries()) {
        for (const client of first.clients.slice(1)) {
          await client.post("/api/rooms/join", { inviteToken: invites[index] });
        }
        for (const client of first.clients) {
          await client.post(`/api/rooms/${roomId}/ready`, { ready: true });
        }
        starts.push((await host.post(`/api/rooms/${roomId}/start`)).body.error?.code ?? "ok");
      }
      expect(starts).toEqual(["ok", "ok", "ok", "TOO_MANY_MATCHES"]);
    });
  });

  it("deletes rooms idle for a week, but not their history or a running match", async () => {
    await withServer({}, async (harness, clock) => {
      const ended = await startMatch(harness);
      const running = await startMatch(harness);
      const [host] = ended.clients as [TestClient];
      await host.post(`/api/rooms/${ended.roomId}/end-match`);
      await offline(harness, [...ended.clients, ...running.clients]);
      const status = async (client: TestClient, roomId: string) =>
        (await client.request("GET", `/api/rooms/${roomId}`)).status;

      // A day passes per step, so the abandoned match timer also runs out in between.
      clock.advance(6 * DAY);
      await harness.server.idle();
      expect(await status(host, ended.roomId)).toBe(200);
      await harness.server.database.db.execute(
        sql`update rooms set status = 'playing' where id = ${running.roomId}`,
      );
      clock.advance(DAY + 60 * 60 * 1000);
      await harness.server.idle();
      await harness.server.services.rooms.sweep();
      expect(await status(host, ended.roomId)).toBe(404);
      expect(await status(running.clients[0]!, running.roomId)).toBe(200);
      // Sessions last longer than the idle period.
      const { body } = await host.request("GET", "/api/history");
      expect(body.matches.map((m: { matchId: string }) => m.matchId)).toEqual([ended.matchId]);
    });
  });

  it("does not republish rooms nobody else is watching", async () => {
    await withServer({}, async (harness) => {
      const { clients } = await openRoom(harness);
      const [host] = clients as [TestClient];
      await online(harness, [host]);
      await offline(harness, [host]);
      await online(harness, [host]);
      expect(host.received.filter((m) => m.kind === "room:update")).toHaveLength(0);
      await offline(harness, [host]);
    });
  });

  it("caps connections per player and per address", async () => {
    await withServer({}, async (harness) => {
      const player = await new TestClient(harness).register("Ada");
      for (let i = 0; i < 5; i++) await player.connect();
      await expect(player.connect()).rejects.toThrow("TOO_MANY_CONNECTIONS");
    });
    await withServer({ env: { MAX_SOCKETS_PER_IP: "2" } }, async (harness) => {
      const clients = [];
      for (let i = 0; i < 3; i++) clients.push(await new TestClient(harness).register("Ada"));
      await clients[0]!.connect();
      await clients[1]!.connect();
      await expect(clients[2]!.connect()).rejects.toThrow("TOO_MANY_CONNECTIONS");
      // Leaving frees the slot.
      await offline(harness, [clients[0]!]);
      await expect(clients[2]!.connect()).resolves.toBeDefined();
      clients.forEach((client) => client.disconnect());
    });
  });

  it("limits subscriptions on their own", async () => {
    await withServer({ env: { RATE_LIMIT_SUBSCRIBE_PER_10S: "2" } }, async (harness) => {
      const { clients, roomId } = await openRoom(harness, 1);
      const [player] = clients as [TestClient];
      await player.connect();
      type Ack = { ok: boolean; error?: { code: string } };
      const subscribe = () => player.emit<Ack>("room:subscribe", { roomId });
      expect((await subscribe()).ok).toBe(true);
      expect((await subscribe()).ok).toBe(true);
      expect((await subscribe()).error?.code).toBe("RATE_LIMITED");
      const match = await player.emit<Ack>("match:subscribe", { matchId: "none" });
      expect(match.error?.code).toBe("RATE_LIMITED");
      expect((await player.emit<Ack>("chat:send", { roomId, text: "hi" })).ok).toBe(true);
      player.disconnect();
    });
  });

  it("drops a connection that stops reading", async () => {
    await withServer({ env: { SOCKET_MAX_BUFFER_BYTES: "200000" } }, async (harness) => {
      const player = await new TestClient(harness).register("Slow");
      const socket = await player.connect();
      const transport = socket.io.engine.transport as unknown as {
        ws: { _socket: { pause(): void } };
      };
      transport.ws._socket.pause();
      const message = {
        id: 1,
        roomId: "r",
        playerId: player.id,
        nickname: "Slow",
        text: "x".repeat(256 * 1024),
        sentAt: 0,
      };
      const { presence, publisher } = harness.server;
      for (let i = 0; i < 1000 && presence.isConnected(player.id); i++) {
        publisher.toPlayer(player.id, "chat:message", message);
        await new Promise((resolve) => setImmediate(resolve));
      }
      await seen(harness, [player], false);
      player.disconnect();
    });
  });

  it("drops a stalled connection that keeps asking for replies", async () => {
    await withServer({ env: { SOCKET_MAX_BUFFER_BYTES: "200000" } }, async (harness) => {
      const { clients, roomId } = await openRoom(harness, 1);
      const [player] = clients as [TestClient];
      const socket = await player.connect();
      for (let i = 0; i < 100; i++) {
        await player.emit("chat:send", { roomId, text: "x".repeat(500) });
      }
      const transport = socket.io.engine.transport as unknown as {
        ws: { _socket: { pause(): void } };
      };
      transport.ws._socket.pause();
      const { presence } = harness.server;
      for (let i = 0; i < 2000 && presence.isConnected(player.id); i++) {
        socket.emit("room:subscribe", { roomId }, () => {});
        await new Promise((resolve) => setImmediate(resolve));
      }
      await seen(harness, [player], false);
      player.disconnect();
    });
  });

  it("strictly limits starting, rematching, ending and automatic play", async () => {
    await withServer({ env: { RATE_LIMIT_AUTH_PER_MINUTE: "3" } }, async (harness) => {
      const { clients, roomId } = await openRoom(harness);
      const [host] = clients as [TestClient];
      const bodies: Record<string, unknown> = {
        "auto-play": { playerId: host.id, enabled: false },
      };
      for (const route of ["start", "rematch", "end-match", "auto-play"]) {
        const statuses = [];
        for (let i = 0; i < 4; i++) {
          const path = `/api/rooms/${roomId}/${route}`;
          statuses.push((await host.post(path, bodies[route])).status);
        }
        expect(statuses.slice(0, 3), route).not.toContain(429);
        expect(statuses[3], route).toBe(429);
      }
    });
  });

  it("counts one IPv6 /64 as one address", async () => {
    expect(networkKey("::ffff:10.0.0.1")).toBe("10.0.0.1");
    expect(networkKey("2001:db8:0:1::5")).toBe(networkKey("2001:0db8:0000:0001:ffff::9"));
    expect(networkKey("2001:db8:0:1::5")).not.toBe(networkKey("2001:db8:0:2::5"));
    expect(networkKey("fe80::1%eth0")).toBe("fe80:0:0:0::/64");

    const env = { TRUST_PROXY: "true", RATE_LIMIT_AUTH_PER_MINUTE: "2" };
    await withServer({ env }, async (harness) => {
      const from = async (address: string) => {
        const headers = { origin: ORIGIN, "x-forwarded-for": address };
        const client = new TestClient(harness);
        return (await client.request("POST", "/api/session", { nickname: "A" }, headers)).status;
      };
      const statuses = [];
      for (const host of ["1", "2", "3"]) statuses.push(await from(`2001:db8:0:1::${host}`));
      expect(statuses).toEqual([201, 201, 429]);
      expect(await from("2001:db8:0:2::1")).toBe(201);
    });
  });

  it("caches readiness briefly", async () => {
    let pings = 0;
    let down = false;
    const options: HarnessOptions = {
      wrapDatabase: (database) => ({
        ...database,
        ping: async () => {
          pings++;
          if (down) throw new Error("down");
        },
      }),
    };
    await withServer(options, async (harness, clock) => {
      const ready = async () => (await fetch(`${harness.url}/health/ready`)).status;
      expect([await ready(), await ready()]).toEqual([200, 200]);
      down = true;
      expect(await ready()).toBe(200);
      expect(pings).toBe(1);
      clock.advance(2000);
      expect(await ready()).toBe(503);
      expect(pings).toBe(2);
    });
  });

  it("gives up on a shutdown that takes too long", async () => {
    const faults = createFaults();
    await withServer({ wrapDatabase: faults.wrap }, async (harness, clock) => {
      const { clients, matchId } = await startMatch(harness);
      const gate = faults.hold();
      const command = clients[0]!.command(matchId, { type: "rollForStart" });
      await gate.arrived;
      const closing = harness.server.close();
      const outcome = expect(closing).rejects.toThrow("Shutdown timed out");
      clock.advance(15_000);
      await outcome;
      gate.release();
      await command.catch(() => {});
      clients.forEach((client) => client.disconnect());
    });
  });

  it.runIf(process.env["TEST_DATABASE_URL"])("cuts off statements that run long", async () => {
    await withServer({ env: { DB_STATEMENT_TIMEOUT_MS: "100" } }, async (harness) => {
      await expect(harness.server.database.db.execute(sql`select pg_sleep(5)`)).rejects.toThrow();
    });
  });
});
