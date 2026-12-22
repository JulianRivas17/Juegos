/** A real process, killed without any chance to shut down. */
import { spawn, type ChildProcess } from "node:child_process";
import { randomUUID } from "node:crypto";
import { fileURLToPath } from "node:url";

import type { CommandAck } from "@bgp/protocol";
import { afterAll, describe, expect, it } from "vitest";

import { TestClient, startMatch } from "./support/client.js";
import { testDatabase, type TestDatabase } from "./support/database.js";
import { ORIGIN, type Harness } from "./support/server.js";

const root = fileURLToPath(new URL("..", import.meta.url));

describe("a crash in the middle of a match", () => {
  let database: TestDatabase;
  let child: ChildProcess | undefined;
  let clients: TestClient[] = [];

  async function launch(): Promise<string> {
    const env = {
      ...process.env,
      ...database.env,
      NODE_ENV: "test",
      PORT: "0",
      HOST: "127.0.0.1",
      ALLOWED_ORIGINS: ORIGIN,
      LOG_LEVEL: "info",
      RATE_LIMIT_AUTH_PER_MINUTE: "1000",
      RATE_LIMIT_HTTP_PER_MINUTE: "1000",
    };
    const server = spawn(process.execPath, ["--import", "tsx", "src/main.ts"], {
      cwd: root,
      env,
      stdio: ["ignore", "pipe", "pipe"],
    });
    child = server;
    let output = "";
    return new Promise((resolve, reject) => {
      server.once("exit", () => reject(new Error(`Server exited: ${output}`)));
      server.stderr.on("data", (chunk) => (output += String(chunk)));
      server.stdout.on("data", (chunk) => {
        output += String(chunk);
        const url = /Server listening at (http:\/\/127\.0\.0\.1:\d+)/.exec(output);
        if (url) resolve(url[1] as string);
      });
    });
  }

  async function kill() {
    const server = child!;
    child = undefined;
    const exited = new Promise((resolve) => server.once("exit", resolve));
    server.kill("SIGKILL");
    await exited;
  }

  afterAll(async () => {
    clients.forEach((client) => client.disconnect());
    if (child) await kill();
    await database?.drop();
  });

  it("keeps every stored action, and answers a retry of a lost acknowledgement", async () => {
    database = await testDatabase({ persistent: true });
    const harness = { url: await launch() } as Harness;
    const started = await startMatch(harness, { turnTimerSeconds: 180 });
    clients = started.clients;
    const { matchId } = started;
    const [first, second] = clients as [TestClient, TestClient];
    await first.command(matchId, { type: "rollForStart" });
    await second.reaches(matchId, 1);

    // The acknowledgement is ignored, as if it never arrived.
    const commandId = randomUUID();
    second.socket.emit(
      "match:command",
      { matchId, commandId, expectedVersion: 1, action: { type: "rollForStart" } },
      () => {},
    );
    await second.reaches(matchId, 2);
    await kill();
    clients.forEach((client) => client.disconnect());

    harness.url = await launch();
    await second.connect();
    const restored = await second.subscribe(matchId);
    expect(restored).toMatchObject({ version: 2, status: "active" });
    expect(restored.deadline).toBeGreaterThan(Date.now());
    const retried = await second.emit<CommandAck>("match:command", {
      matchId,
      commandId,
      expectedVersion: 1,
      action: { type: "rollForStart" },
    });
    expect(retried).toEqual({ ok: true, version: 2 });
    expect((await second.subscribe(matchId)).version).toBe(2);
  });
});
