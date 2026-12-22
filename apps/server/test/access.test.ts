import { spawn } from "node:child_process";
import { fileURLToPath } from "node:url";

import type { MatchSubscribeAck, Room } from "@bgp/protocol";
import { afterAll, beforeAll, describe, expect, it } from "vitest";

import { loadConfig } from "../src/config.js";
import { TestClient, openRoom, startMatch } from "./support/client.js";
import { offline, online } from "./support/observe.js";
import { startServer, type Harness } from "./support/server.js";

describe("access", () => {
  let harness: Harness;
  beforeAll(async () => {
    harness = await startServer();
  });
  afterAll(() => harness.close());

  const roomData = (client: TestClient) =>
    client.received.filter((m) => m.kind === "room:update" || m.kind === "chat:message").length;

  it("rotates the invitation on a kick and silences the kicked socket", async () => {
    const { clients, roomId, inviteToken } = await openRoom(harness);
    const [host, guest, kicked] = clients as [TestClient, TestClient, TestClient];
    await online(harness, clients);
    await kicked.emit("room:subscribe", { roomId });
    const { body } = await host.post(`/api/rooms/${roomId}/kick`, { playerId: kicked.id });
    const room = body.room as Room;
    expect(room.inviteToken).not.toBe(inviteToken);
    const back = await kicked.post("/api/rooms/join", { inviteToken });
    expect(back.body.error.code).toBe("INVALID_INVITE");

    await kicked.until(() => kicked.received.some((m) => m.kind === "room:removed"));
    const before = roomData(kicked);
    await host.emit("chat:send", { roomId, text: "they are gone" });
    await guest.post(`/api/rooms/${roomId}/ready`, { ready: true });
    // A round trip on the same socket: anything sent to it earlier has arrived.
    const ack = await kicked.emit<{ error: { code: string } }>("room:subscribe", { roomId });
    expect(ack.error.code).toBe("NOT_FOUND");
    expect(roomData(kicked)).toBe(before);
    await offline(harness, clients);
  });

  it("ends match access for a player who left the room", async () => {
    const { clients, roomId, matchId } = await startMatch(harness);
    const [host, leaver] = clients as [TestClient, TestClient];
    await host.post(`/api/rooms/${roomId}/end-match`);
    await leaver.post(`/api/rooms/${roomId}/leave`);
    const ack = await leaver.emit<MatchSubscribeAck>("match:subscribe", { matchId });
    expect(ack).toMatchObject({ ok: false, error: { code: "NOT_FOUND" } });
    await offline(harness, clients);
  });

  it("requires https origins in production, localhost aside", () => {
    const production = (origins: string) =>
      loadConfig({
        NODE_ENV: "production",
        DATABASE_URL: "postgres://db/x",
        ALLOWED_ORIGINS: origins,
      });
    expect(() => production("http://play.example")).toThrow("https");
    expect(() => production("https://play.example,http://10.0.0.2")).toThrow("https");
    expect(production("https://play.example").secureCookies).toBe(true);
    expect(production("http://localhost:3000").secureCookies).toBe(false);
  });

  it("starts in production mode through the start entry point", async () => {
    const child = spawn(process.execPath, ["--import", "tsx", "src/start.ts"], {
      cwd: fileURLToPath(new URL("..", import.meta.url)),
      env: { ...process.env, NODE_ENV: "development", DATABASE_URL: "", PORT: "0" },
    });
    let output = "";
    child.stderr.on("data", (chunk) => (output += String(chunk)));
    const code = await new Promise((resolve) => child.once("exit", resolve));
    expect(code).toBe(1);
    expect(output).toContain("DATABASE_URL is required in production");
  });
});
