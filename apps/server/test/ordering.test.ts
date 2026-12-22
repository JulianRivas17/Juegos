import type { ChatMessage, Room, RoomSubscribeAck } from "@bgp/protocol";
import { eq, sql } from "drizzle-orm";
import { afterAll, beforeAll, describe, expect, it } from "vitest";

import { matches } from "../src/db/schema.js";
import { TestClient, openRoom, type Table } from "./support/client.js";
import { offline, online } from "./support/observe.js";
import { startServer, type Harness } from "./support/server.js";

describe("overlapping room operations", () => {
  let harness: Harness;
  beforeAll(async () => {
    harness = await startServer();
  });
  afterAll(() => harness.close());

  const rooms = () => harness.server.services.rooms;

  /** Holds the room, so that what follows is all waiting at once. */
  async function barrier({ clients, roomId }: Table) {
    let release = () => {};
    let entered = () => {};
    const open = new Promise<void>((resolve) => (release = resolve));
    const inside = new Promise<void>((resolve) => (entered = resolve));
    const held = rooms().asParticipant(clients[0]!.id, roomId, async () => {
      entered();
      await open;
    });
    await inside;
    return async () => {
      release();
      await held;
    };
  }

  /** Issues the operations in order while the room is held, then lets them run. */
  async function race(table: Table, ...operations: (() => Promise<unknown>)[]) {
    const release = await barrier(table);
    const results = [];
    for (const operation of operations) {
      results.push(
        operation().then(
          () => "ok",
          (error: { code: string }) => error.code,
        ),
      );
      // Operations that pass through admission reach the room queue a turn later.
      await new Promise((resolve) => setImmediate(resolve));
    }
    await release();
    return Promise.all(results);
  }

  async function readyRoom(count = 3) {
    const table = await openRoom(harness, count);
    for (const client of table.clients) {
      await client.post(`/api/rooms/${table.roomId}/ready`, { ready: true });
    }
    const [host, second, third] = table.clients as [TestClient, TestClient, TestClient];
    return { ...table, host, second, third };
  }

  const get = async (client: TestClient, roomId: string) =>
    (await client.request("GET", `/api/rooms/${roomId}`)).body.room as Room;

  it("gives the last seat to one of two joiners", async () => {
    const table = await openRoom(harness, 3);
    const a = await new TestClient(harness).register("A");
    const b = await new TestClient(harness).register("B");
    const results = await race(
      table,
      () => rooms().join(a.id, table.inviteToken),
      () => rooms().join(b.id, table.inviteToken),
    );
    expect(results).toEqual(["ok", "ROOM_FULL"]);
    expect((await get(table.clients[0]!, table.roomId)).members).toHaveLength(4);
  });

  it("settles start against leave in arrival order", async () => {
    const first = await readyRoom();
    expect(
      await race(
        first,
        () => rooms().start(first.host.id, first.roomId),
        () => rooms().leave(first.second.id, first.roomId),
      ),
    ).toEqual(["ok", "MATCH_IN_PROGRESS"]);
    const second = await readyRoom();
    expect(
      await race(
        second,
        () => rooms().leave(second.second.id, second.roomId),
        () => rooms().start(second.host.id, second.roomId),
      ),
    ).toEqual(["ok", "NOT_ENOUGH_PLAYERS"]);
  });

  it("settles kick against ready in arrival order", async () => {
    const table = await readyRoom();
    const results = await race(
      table,
      () => rooms().kick(table.host.id, table.roomId, table.second.id),
      () => rooms().setReady(table.second.id, table.roomId, true),
    );
    expect(results).toEqual(["ok", "NOT_FOUND"]);
    const reversed = await readyRoom();
    expect(
      await race(
        reversed,
        () => rooms().setReady(reversed.second.id, reversed.roomId, false),
        () => rooms().kick(reversed.host.id, reversed.roomId, reversed.second.id),
      ),
    ).toEqual(["ok", "ok"]);
  });

  it("gives a color to one of two who ask", async () => {
    const table = await readyRoom();
    const results = await race(
      table,
      () => rooms().chooseColor(table.second.id, table.roomId, "orange"),
      () => rooms().chooseColor(table.third.id, table.roomId, "orange"),
    );
    expect(results).toEqual(["ok", "COLOR_TAKEN"]);
  });

  it("starts and rematches once", async () => {
    const table = await readyRoom();
    const start = () => rooms().start(table.host.id, table.roomId);
    expect(await race(table, start, start)).toEqual(["ok", "ROOM_NOT_IN_LOBBY"]);
    const { db } = harness.server.database;
    const started = await db.select().from(matches).where(eq(matches.roomId, table.roomId));
    expect(started).toHaveLength(1);

    await db.execute(sql`update rooms set status = 'finished' where id = ${table.roomId}`);
    const rematch = () => rooms().rematch(table.host.id, table.roomId);
    expect(await race(table, rematch, rematch)).toEqual(["ok", "MATCH_NOT_FINISHED"]);
  });

  it("versions room updates and numbers chat in delivery order", async () => {
    const table = await readyRoom();
    const { host, second, roomId } = table;
    await online(harness, table.clients);
    const subscribed = await second.emit<RoomSubscribeAck>("room:subscribe", { roomId });
    if (!subscribed.ok) throw new Error(subscribed.error.code);

    await Promise.all([
      ...table.clients.map((client) => client.post(`/api/rooms/${roomId}/ready`, { ready: false })),
      ...["a", "b", "c", "d"].map((text) => host.emit("chat:send", { roomId, text })),
    ]);
    const latest = await get(second, roomId);
    await second.until(() =>
      second.received.some(
        (m) => m.kind === "room:update" && (m.body as Room).version === latest.version,
      ),
    );
    const after = second.received.slice(
      second.received.findIndex((m) => m.kind === "ack room:subscribe"),
    );
    const versions = after
      .filter((m) => m.kind === "room:update")
      .map((m) => (m.body as Room).version);
    expect(versions.length).toBeGreaterThanOrEqual(3);
    expect(versions).toEqual([...new Set(versions)].sort((a, b) => a - b));
    expect(versions.every((version) => version >= subscribed.room.version)).toBe(true);
    const ids = after
      .filter((m) => m.kind === "chat:message")
      .map((m) => (m.body as ChatMessage).id);
    expect(ids).toHaveLength(4);
    expect(ids).toEqual([...ids].sort((a, b) => a - b));
    await offline(harness, table.clients);
  });
});
