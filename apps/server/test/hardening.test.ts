import { sql } from "drizzle-orm";
import { describe, expect, it } from "vitest";

import { loadConfig } from "../src/config.js";
import { describeError } from "../src/domain/errors.js";
import { TestClient, openRoom } from "./support/client.js";
import { FakeClock } from "./support/clock.js";
import { ORIGIN, startServer, type Harness } from "./support/server.js";

async function withServer(env: Record<string, string>, run: (harness: Harness) => Promise<void>) {
  const harness = await startServer({ env, clock: new FakeClock() });
  try {
    await run(harness);
  } finally {
    await harness.close();
  }
}

describe("hardening", () => {
  it("limits session, recovery and invitation routes more strictly", async () => {
    await withServer({ RATE_LIMIT_AUTH_PER_MINUTE: "2" }, async (harness) => {
      const player = new TestClient(harness);
      const statuses = [];
      for (let i = 0; i < 3; i++) {
        statuses.push((await player.post("/api/session", { nickname: "Ada" })).status);
      }
      expect(statuses).toEqual([201, 201, 429]);
      const limited = await player.post("/api/session", { nickname: "Ada" });
      expect(limited.body.error.code).toBe("RATE_LIMITED");
      for (let i = 0; i < 5; i++) {
        expect((await player.request("GET", "/api/session")).status).toBe(200);
      }
    });
  });

  it("limits socket events, chat and connections per player", async () => {
    const env = {
      RATE_LIMIT_SOCKET_PER_10S: "5",
      RATE_LIMIT_CHAT_PER_10S: "2",
      RATE_LIMIT_CONNECT_PER_MINUTE: "2",
    };
    await withServer(env, async (harness) => {
      const { clients, roomId } = await openRoom(harness, 1);
      const [player] = clients as [TestClient];
      await player.connect();
      await player.connect();
      await expect(player.connect()).rejects.toThrow();

      const send = () =>
        player.emit<{ ok: boolean; error?: { code: string } }>("chat:send", { roomId, text: "hi" });
      expect((await send()).ok).toBe(true);
      expect((await send()).ok).toBe(true);
      expect((await send()).error?.code).toBe("RATE_LIMITED");
      for (let i = 0; i < 2; i++) await player.emit("room:subscribe", { roomId });
      const sixth = await player.emit<{ error: { code: string } }>("room:subscribe", { roomId });
      expect(sixth.error.code).toBe("RATE_LIMITED");
      player.disconnect();
    });
  });

  it("refuses large and malformed bodies, unknown routes, and sets security headers", async () => {
    await withServer({}, async (harness) => {
      const player = new TestClient(harness);
      const big = await player.post("/api/session", { nickname: "x".repeat(10_000) });
      expect(big.status).toBe(413);
      expect(big.body.error.code).toBe("PAYLOAD_TOO_LARGE");
      const broken = await fetch(`${harness.url}/api/session`, {
        method: "POST",
        headers: { origin: ORIGIN, "content-type": "application/json" },
        body: "{",
      });
      expect(broken.status).toBe(400);
      expect((await player.request("GET", "/nothing")).body.error.code).toBe("NOT_FOUND");
      const live = await fetch(`${harness.url}/health/live`);
      expect(live.headers.get("x-content-type-options")).toBe("nosniff");
      expect(live.headers.get("content-security-policy")).toBeTruthy();
    });
  });

  it("reports health, and hides the detail of unexpected failures", async () => {
    await withServer({}, async (harness) => {
      const player = await new TestClient(harness).register("Ada");
      expect((await player.request("GET", "/health/ready")).status).toBe(200);
      await harness.server.database.db.execute(sql`drop table match_players cascade`);
      const failed = await player.request("GET", "/api/history");
      expect(failed.status).toBe(500);
      expect(failed.body).toEqual({
        error: { code: "INTERNAL", message: "Something went wrong." },
      });
      const logged = harness.logs.join("");
      expect(logged).toContain("Request failed");
      expect(logged).not.toContain(player.id);
      expect(logged).not.toContain(player.cookie.split("=")[1]);
    });
  });

  it("describes errors without their messages", () => {
    const error = new Error("params: secret-seed", { cause: new Error("secret-state") });
    expect(JSON.stringify(describeError(error))).not.toContain("secret");
  });

  it("validates the environment without echoing values", () => {
    expect(() => loadConfig({ PORT: "eighty" })).toThrow("PORT");
    expect(() => loadConfig({ DATABASE_URL: "mysql://user:hunter2@db/x" })).toThrow(
      /DATABASE_URL(?!.*hunter2)/,
    );
    expect(() => loadConfig({ ALLOWED_ORIGINS: "https://a.example/path" })).toThrow(
      "ALLOWED_ORIGINS",
    );
    expect(() => loadConfig({ NODE_ENV: "production" })).toThrow("DATABASE_URL");
    expect(() => loadConfig({ NODE_ENV: "production", DATABASE_URL: "postgres://db/x" })).toThrow(
      "ALLOWED_ORIGINS",
    );
    const config = loadConfig({ DATABASE_URL: "", PORT: "" });
    expect(config).toMatchObject({ port: 3000, databaseUrl: undefined, production: false });
  });
});
