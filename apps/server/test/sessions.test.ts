import { sql } from "drizzle-orm";
import { afterAll, beforeAll, describe, expect, it } from "vitest";

import { buildServer } from "../src/app.js";
import { loadConfig } from "../src/config.js";
import { hashToken } from "../src/domain/tokens.js";
import { TestClient } from "./support/client.js";
import { FakeClock } from "./support/clock.js";
import { ORIGIN, startServer, type Harness } from "./support/server.js";

const DAY = 24 * 60 * 60 * 1000;

describe("sessions and recovery", () => {
  const clock = new FakeClock();
  let harness: Harness;
  const client = (nickname: string) => new TestClient(harness).register(nickname);

  beforeAll(async () => {
    harness = await startServer({ clock, env: { SESSION_TTL_DAYS: "2" } });
  });
  afterAll(() => harness.close());

  it("sets a protected cookie and stores only hashes", async () => {
    const player = new TestClient(harness);
    const created = await player.post("/api/session", { nickname: " Ada " });
    expect(created.status).toBe(201);
    expect(created.body.player.nickname).toBe("Ada");
    expect(created.setCookie).toContain("HttpOnly");
    expect(created.setCookie).toContain("SameSite=Lax");
    expect(created.setCookie).toContain("Expires=");
    expect(created.setCookie).not.toContain("Secure");

    const token = player.cookie.split("=")[1] as string;
    const { db } = harness.server.database;
    const stored = JSON.stringify([
      await db.execute(sql`select * from sessions`),
      await db.execute(sql`select * from players`),
    ]);
    expect(stored).toContain(hashToken(token));
    expect(stored).toContain(hashToken(created.body.recoveryToken));
    expect(stored).not.toContain(token);
    expect(stored).not.toContain(created.body.recoveryToken);
  });

  it("requires a session and rejects bad names", async () => {
    const stranger = new TestClient(harness);
    expect((await stranger.request("GET", "/api/session")).status).toBe(401);
    expect((await stranger.post("/api/rooms", { gameId: "hex" })).status).toBe(401);
    await expect(stranger.connect()).rejects.toThrow("UNAUTHENTICATED");
    const bad = await stranger.post("/api/session", { nickname: "x".repeat(25) });
    expect(bad.body.error.code).toBe("INVALID_REQUEST");
  });

  it("expires sessions", async () => {
    const player = await client("Expiring");
    const socket = await player.connect();
    clock.advance(2 * DAY - 1000);
    expect((await player.request("GET", "/api/session")).status).toBe(200);
    const closed = new Promise((resolve) => socket.once("disconnect", resolve));
    clock.advance(1000);
    await closed;
    expect((await player.request("GET", "/api/session")).status).toBe(401);
  });

  const signedOut = (socket: { once(event: "disconnect", done: () => void): unknown }) =>
    new Promise<void>((resolve) => socket.once("disconnect", resolve));

  it("spends a recovery token: a new one is issued and other sessions end", async () => {
    const owner = await client("Owner");
    const ownerSocket = await owner.connect();
    const closed = signedOut(ownerSocket);
    const laptop = new TestClient(harness);
    const recovered = await laptop.post("/api/session/recover", {
      recoveryToken: owner.recoveryToken,
    });
    expect(recovered.body.player.id).toBe(owner.id);
    expect(recovered.body.recoveryToken).not.toBe(owner.recoveryToken);
    await closed;
    expect((await owner.request("GET", "/api/session")).status).toBe(401);
    expect((await laptop.request("GET", "/api/session")).body.player.id).toBe(owner.id);

    const phone = new TestClient(harness);
    const reused = await phone.post("/api/session/recover", {
      recoveryToken: owner.recoveryToken,
    });
    expect(reused.body.error.code).toBe("INVALID_RECOVERY_TOKEN");
    const again = await phone.post("/api/session/recover", {
      recoveryToken: recovered.body.recoveryToken,
    });
    expect(again.body.player.id).toBe(owner.id);
    expect((await laptop.request("GET", "/api/session")).status).toBe(401);
  });

  it("ends the other sessions when the recovery token is rotated", async () => {
    const owner = await client("Rotator");
    const other = new TestClient(harness);
    const { body } = await other.post("/api/session/recover", {
      recoveryToken: owner.recoveryToken,
    });
    const third = new TestClient(harness);
    const current = await third.post("/api/session/recover", {
      recoveryToken: body.recoveryToken,
    });
    const otherSocket = await third.connect();
    const second = new TestClient(harness);
    second.cookie = third.cookie;
    const rotated = await second.post("/api/session/recovery-token");
    expect(rotated.body.recoveryToken).not.toBe(current.body.recoveryToken);
    // The session that asked stays.
    expect(otherSocket.connected).toBe(true);
    expect((await third.request("GET", "/api/session")).status).toBe(200);
    expect((await other.request("GET", "/api/session")).status).toBe(401);
    third.disconnect();
  });

  it("signs out everywhere", async () => {
    const first = await client("Everywhere");
    const second = new TestClient(harness);
    await second.post("/api/session/recover", { recoveryToken: first.recoveryToken });
    const tab = new TestClient(harness);
    tab.cookie = second.cookie;
    const closed = signedOut(await tab.connect());
    expect((await second.request("DELETE", "/api/sessions")).status).toBe(204);
    await closed;
    expect((await tab.request("GET", "/api/session")).status).toBe(401);
  });

  it("ends a session and closes its sockets on logout", async () => {
    const player = await client("Leaving");
    const socket = await player.connect();
    const closed = new Promise((resolve) => socket.once("disconnect", resolve));
    const cookie = player.cookie;
    expect((await player.request("DELETE", "/api/session")).status).toBe(204);
    await closed;
    player.cookie = cookie;
    expect((await player.request("GET", "/api/session")).status).toBe(401);
  });

  it("rejects state changes and sockets from other origins", async () => {
    const player = await client("Target");
    const attempts: Record<string, string>[] = [{}, { origin: "https://evil.example" }];
    for (const headers of attempts) {
      const response = await player.request("POST", "/api/rooms", { gameId: "hex" }, headers);
      expect(response.status).toBe(403);
      expect(response.body.error.code).toBe("ORIGIN_REJECTED");
    }
    await expect(player.connect("https://evil.example")).rejects.toThrow();
    await expect(player.connect("")).rejects.toThrow();
    await expect(player.connect(ORIGIN)).resolves.toBeDefined();
    player.disconnect();
  });
});

describe("cookies", () => {
  it("are marked Secure as soon as an allowed origin uses https", async () => {
    const origin = "https://play.example";
    const config = loadConfig({
      PGLITE_DATA_DIR: "memory://",
      ALLOWED_ORIGINS: `http://localhost:5173,${origin}`,
      LOG_LEVEL: "silent",
    });
    const server = await buildServer({ config });
    try {
      const response = await server.app.inject({
        method: "POST",
        url: "/api/session",
        headers: { origin },
        payload: { nickname: "Ada" },
      });
      expect(response.headers["set-cookie"]).toContain("Secure");
    } finally {
      await server.close();
    }
  });
});
