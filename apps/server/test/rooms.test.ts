import { roomResponseSchema, type Room, type RoomSubscribeAck } from "@bgp/protocol";
import { afterAll, beforeAll, describe, expect, it } from "vitest";

import { TestClient, openRoom, startMatch, type Response } from "./support/client.js";
import { startServer, type Harness } from "./support/server.js";

const code = (response: Response) => response.body?.error?.code as string | undefined;
const roomOf = (response: Response): Room => roomResponseSchema.parse(response.body).room;

/** Every operation on an existing room. */
const operations = (roomId: string, targetId: string): [string, string, unknown?][] => [
  ["GET", `/api/rooms/${roomId}`],
  ["POST", `/api/rooms/${roomId}/leave`],
  ["POST", `/api/rooms/${roomId}/withdraw`],
  ["POST", `/api/rooms/${roomId}/kick`, { playerId: targetId }],
  ["POST", `/api/rooms/${roomId}/color`, { color: "orange" }],
  ["POST", `/api/rooms/${roomId}/ready`, { ready: true }],
  ["POST", `/api/rooms/${roomId}/options`, { turnTimerSeconds: 60 }],
  ["POST", `/api/rooms/${roomId}/invite`],
  ["DELETE", `/api/rooms/${roomId}/invite`],
  ["POST", `/api/rooms/${roomId}/start`],
  ["POST", `/api/rooms/${roomId}/rematch`],
  ["POST", `/api/rooms/${roomId}/end-match`],
  ["POST", `/api/rooms/${roomId}/auto-play`, { playerId: targetId, enabled: true }],
];

describe("rooms", () => {
  let harness: Harness;
  beforeAll(async () => {
    harness = await startServer();
  });
  afterAll(() => harness.close());

  it("hides a room from non-members, for every operation and event", async () => {
    const { clients, roomId } = await openRoom(harness);
    const outsider = await new TestClient(harness).register("Outsider");
    for (const [method, path, body] of operations(roomId, clients[1]!.id)) {
      const response = await outsider.request(method, path, body);
      expect(code(response), `${method} ${path}`).toBe("NOT_FOUND");
    }
    await outsider.connect();
    for (const event of ["room:subscribe", "chat:send"] as const) {
      const body = event === "chat:send" ? { roomId, text: "hi" } : { roomId };
      const ack = await outsider.emit<{ error: { code: string } }>(event, body);
      expect(ack.error.code).toBe("NOT_FOUND");
    }
    outsider.disconnect();
    const room = roomOf(await clients[0]!.request("GET", `/api/rooms/${roomId}`));
    expect(room.members).toHaveLength(3);
  });

  it("lets only the host manage the room", async () => {
    const { clients, roomId } = await openRoom(harness);
    const [host, guest, other] = clients as [TestClient, TestClient, TestClient];
    const hostOnly = operations(roomId, other.id).filter(([, path]) =>
      /kick|options|invite|start|rematch|end-match|auto-play/.test(path),
    );
    expect(hostOnly).toHaveLength(8);
    for (const [method, path, body] of hostOnly) {
      const response = await guest.request(method, path, body);
      expect(code(response), `${method} ${path}`).toBe("NOT_HOST");
    }
    const seen = roomOf(await guest.request("GET", `/api/rooms/${roomId}`));
    expect(seen).not.toHaveProperty("inviteToken");
    expect(roomOf(await host.request("GET", `/api/rooms/${roomId}`)).inviteToken).toBeTruthy();
  });

  it("assigns and changes colors", async () => {
    const { clients, roomId } = await openRoom(harness);
    const [, guest] = clients as [TestClient, TestClient];
    const path = `/api/rooms/${roomId}/color`;
    expect(code(await guest.post(path, { color: "red" }))).toBe("COLOR_TAKEN");
    expect(code(await guest.post(path, { color: "green" }))).toBe("INVALID_REQUEST");
    const room = roomOf(await guest.post(path, { color: "orange" }));
    expect(room.members.map((member) => member.color)).toEqual(["red", "orange", "white"]);
  });

  it("fills up, and needs three ready players and valid options to start", async () => {
    const { clients, roomId, inviteToken } = await openRoom(harness, 2);
    const [host] = clients as [TestClient];
    const path = `/api/rooms/${roomId}`;
    for (const client of clients) await client.post(`${path}/ready`, { ready: true });
    expect(code(await host.post(`${path}/start`))).toBe("NOT_ENOUGH_PLAYERS");

    const join = async () => {
      const client = await new TestClient(harness).register("Late");
      return { client, response: await client.post("/api/rooms/join", { inviteToken }) };
    };
    const third = await join();
    expect(roomOf(third.response).members).toHaveLength(3);
    expect(code(await host.post(`${path}/start`))).toBe("NOT_ALL_READY");
    await third.client.post(`${path}/ready`, { ready: true });

    expect(code(await host.post(`${path}/options`, { options: { board: "huge" } }))).toBe(
      "INVALID_OPTIONS",
    );
    expect(code(await host.post(`${path}/options`, { turnTimerSeconds: 45 }))).toBe(
      "INVALID_REQUEST",
    );
    const changed = roomOf(await host.post(`${path}/options`, { options: { board: "random" } }));
    expect(changed.options).toEqual({ board: "random" });
    expect(changed.members.some((member) => member.ready)).toBe(false);

    const fourth = await join();
    expect(roomOf(fourth.response).members).toHaveLength(4);
    expect(code((await join()).response)).toBe("ROOM_FULL");
    expect(code(await host.post(`${path}/rematch`))).toBe("MATCH_NOT_FINISHED");
  });

  it("revokes and renews invitations", async () => {
    const { clients, roomId, inviteToken } = await openRoom(harness, 1);
    const [host] = clients as [TestClient];
    const guest = await new TestClient(harness).register("Guest");
    const join = (token: string) => guest.post("/api/rooms/join", { inviteToken: token });

    const revoked = roomOf(await host.request("DELETE", `/api/rooms/${roomId}/invite`));
    expect(revoked.inviteToken).toBeNull();
    expect(code(await join(inviteToken))).toBe("INVALID_INVITE");

    const renewed = (await host.post(`/api/rooms/${roomId}/invite`)).body.inviteToken as string;
    expect(Buffer.from(renewed, "base64url")).toHaveLength(32);
    expect(renewed).not.toBe(inviteToken);
    expect(roomOf(await join(renewed)).members).toHaveLength(2);
    // Joining twice is harmless.
    expect(roomOf(await join(renewed)).members).toHaveLength(2);
  });

  it("passes the host on and tells removed players", async () => {
    const { clients, roomId } = await openRoom(harness);
    const [host, second, third] = clients as [TestClient, TestClient, TestClient];
    await third.connect();
    await host.post(`/api/rooms/${roomId}/kick`, { playerId: third.id });
    await third.until(() => third.received.some((message) => message.kind === "room:removed"));
    expect(code(await third.request("GET", `/api/rooms/${roomId}`))).toBe("NOT_FOUND");
    expect(code(await host.post(`/api/rooms/${roomId}/kick`, { playerId: host.id }))).toBe(
      "INVALID_REQUEST",
    );

    expect((await host.post(`/api/rooms/${roomId}/leave`)).status).toBe(204);
    const room = roomOf(await second.request("GET", `/api/rooms/${roomId}`));
    expect(room.hostId).toBe(second.id);
    expect(room.members.map((member) => member.playerId)).toEqual([second.id]);
    third.disconnect();
  });

  it("freezes membership and settings while a match runs", async () => {
    const { clients, roomId, inviteToken } = await startMatch(harness);
    const [host, guest] = clients as [TestClient, TestClient];
    const path = `/api/rooms/${roomId}`;
    expect(code(await guest.post(`${path}/leave`))).toBe("MATCH_IN_PROGRESS");
    expect(code(await host.post(`${path}/kick`, { playerId: guest.id }))).toBe("MATCH_IN_PROGRESS");
    expect(code(await host.post(`${path}/start`))).toBe("ROOM_NOT_IN_LOBBY");
    expect(code(await guest.post(`${path}/color`, { color: "orange" }))).toBe("ROOM_NOT_IN_LOBBY");
    const late = await new TestClient(harness).register("Late");
    expect(code(await late.post("/api/rooms/join", { inviteToken }))).toBe("ROOM_NOT_IN_LOBBY");
    const list = (await guest.request("GET", "/api/rooms")).body.rooms as Room[];
    expect(list.map((room) => room.status)).toEqual(["playing"]);
    clients.forEach((client) => client.disconnect());
  });

  it("carries chat to members only, keeping the last 100 messages", async () => {
    const { clients, roomId } = await openRoom(harness);
    const [host, guest] = clients as [TestClient, TestClient];
    await host.connect();
    await guest.connect();
    const text = "<b>hello</b>";
    const sent = await guest.emit<{ ok: boolean }>("chat:send", { roomId, text });
    expect(sent.ok).toBe(true);
    await host.until(() => host.received.some((m) => m.kind === "chat:message"));
    expect(host.received.find((m) => m.kind === "chat:message")?.body).toMatchObject({
      text,
      playerId: guest.id,
      nickname: "Player 2",
    });

    const long = await host.emit<{ error: { code: string } }>("chat:send", {
      roomId,
      text: "x".repeat(501),
    });
    expect(long.error.code).toBe("INVALID_REQUEST");
    for (let i = 0; i < 100; i++) await host.emit("chat:send", { roomId, text: `message ${i}` });
    const ack = await guest.emit<RoomSubscribeAck>("room:subscribe", { roomId });
    if (!ack.ok) throw new Error(ack.error.code);
    expect(ack.chat).toHaveLength(100);
    expect(ack.chat[0]!.text).toBe("message 0");
    expect(ack.chat[99]!.text).toBe("message 99");
    expect(ack.room.members.map((member) => member.connected)).toEqual([true, true, false]);
    host.disconnect();
    guest.disconnect();
  });
});
