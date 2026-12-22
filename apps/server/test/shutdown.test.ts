import type { MatchSubscribeAck } from "@bgp/protocol";
import { sql } from "drizzle-orm";
import { afterAll, beforeAll, describe, expect, it } from "vitest";

import { startMatch } from "./support/client.js";
import { startServer, type Harness } from "./support/server.js";

describe("shutdown and stored matches", () => {
  let harness: Harness;
  beforeAll(async () => {
    harness = await startServer({ persistent: true });
  });
  afterAll(() => harness.close());

  it("finishes queued commands before closing", async () => {
    const { clients, matchId } = await startMatch(harness);
    const { matches } = harness.server.services;
    const queued = clients.map((client) =>
      matches.command(client.id, {
        matchId,
        commandId: "command-at-shutdown",
        expectedVersion: 0,
        action: { type: "rollForStart" },
      }),
    );
    clients.forEach((client) => client.disconnect());
    await harness.restart();
    expect((await Promise.all(queued)).every((ack) => ack.ok)).toBe(true);
    await clients[0]!.connect();
    expect((await clients[0]!.subscribe(matchId)).version).toBe(3);
    clients[0]!.disconnect();
  });

  it("never continues a match under another engine version", async () => {
    const { clients, matchId } = await startMatch(harness);
    clients.forEach((client) => client.disconnect());
    await harness.server.database.db.execute(
      sql`update matches set engine_version = '0' where id = ${matchId}`,
    );
    await harness.restart();
    await clients[0]!.connect();
    const ack = await clients[0]!.emit<MatchSubscribeAck>("match:subscribe", { matchId });
    expect(ack).toMatchObject({ ok: false, error: { code: "ENGINE_MISMATCH" } });
    clients[0]!.disconnect();
  });
});
