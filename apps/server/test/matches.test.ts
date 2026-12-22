import { hexGame } from "@bgp/game-hex";
import type { CommandAck, MatchSubscribeAck, MatchUpdate } from "@bgp/protocol";
import { and, eq, gt, sql } from "drizzle-orm";
import { afterAll, beforeAll, describe, expect, it } from "vitest";

import { matchActions } from "../src/db/schema.js";
import { gameRegistry, type GameRegistry } from "../src/games/registry.js";
import { TestClient, startMatch } from "./support/client.js";
import { startServer, type Harness } from "./support/server.js";

const SEED = "ab".repeat(32);
const hex = gameRegistry.get("hex")!;
/** The real game, except that one made up action makes the engine throw. */
const games: GameRegistry = new Map([
  [
    "hex",
    {
      ...hex,
      definition: {
        ...hex.definition,
        apply: (state, action, actor) => {
          if (action.type === "explode") throw new Error(`boom ${SEED}`);
          return hex.definition.apply(state, action, actor);
        },
      },
    },
  ],
]);

const roll = { type: "rollForStart" };

describe("match commands", () => {
  let harness: Harness;
  beforeAll(async () => {
    harness = await startServer({ games, newSeed: () => SEED });
  });
  afterAll(() => harness.close());

  const errorOf = (ack: CommandAck) => (ack.ok ? "ok" : ack.error.code);

  /** A match past the starting rolls, where exactly one player is owed an action. */
  async function placing() {
    const match = await startMatch(harness);
    let version = 0;
    for (;;) {
      const [waiting] = match.clients[0]!.latest(match.matchId).waitingOn;
      const actor = match.clients.find((client) => client.id === waiting)!;
      const update = actor.latest(match.matchId);
      const view = update.view as { phase: { type: string } };
      if (view.phase.type !== "startingRoll") return { ...match, actor, version };
      await actor.command(match.matchId, roll);
      version++;
      await Promise.all(match.clients.map((client) => client.reaches(match.matchId, version)));
    }
  }

  const close = (clients: TestClient[]) => clients.forEach((client) => client.disconnect());

  it("applies simultaneous actions even when they are behind", async () => {
    const { clients, matchId } = await startMatch(harness);
    const acks = await Promise.all(clients.map((client) => client.command(matchId, roll, 0)));
    expect(acks.map(errorOf)).toEqual(["ok", "ok", "ok"]);
    expect(acks.map((ack) => ack.ok && ack.version).sort()).toEqual([1, 2, 3]);
    const future = await clients[0]!.command(matchId, roll, 99);
    expect(errorOf(future)).toBe("STALE_VERSION");
    close(clients);
  });

  it("applies one of two commands racing for the same version", async () => {
    const { clients, matchId, actor, version } = await placing();
    const [first, second] = actor.latest(matchId).legalActions;
    const acks = await Promise.all([
      actor.command(matchId, first!, version),
      actor.command(matchId, second!, version),
    ]);
    expect(acks.map(errorOf).sort()).toEqual(["STALE_VERSION", "ok"]);
    const stale = acks.find((ack) => !ack.ok) as Extract<CommandAck, { ok: false }>;
    expect(stale.match?.version).toBe(version + 1);
    expect((await actor.subscribe(matchId)).version).toBe(version + 1);
    close(clients);
  });

  it("answers a repeated command with the first result, per player", async () => {
    const { clients, matchId, actor, version } = await placing();
    const action = actor.latest(matchId).legalActions[0]!;
    const send = () => actor.command(matchId, action, version, "repeat-me-123");
    const acks = await Promise.all([send(), send(), send()]);
    expect(acks).toEqual(Array(3).fill({ ok: true, version: version + 1 }));
    expect(await send()).toEqual({ ok: true, version: version + 1 });
    expect((await actor.subscribe(matchId)).version).toBe(version + 1);
    // Another player using the same ID sends their own command.
    const other = clients.find((client) => client !== actor)!;
    await other.reaches(matchId, version + 1);
    expect(errorOf(await other.command(matchId, action, version + 1, "repeat-me-123"))).toBe(
      "ACTION_REJECTED",
    );
    close(clients);
  });

  it("rejects illegal actions, system actions and outsiders", async () => {
    const { clients, matchId, actor, version } = await placing();
    const early = await actor.command(matchId, { type: "endTurn" });
    expect(early).toMatchObject({ ok: false, error: { reason: "WRONG_PHASE" } });
    const forced = await actor.command(matchId, { type: "autoPlay", player: actor.id });
    expect(forced).toMatchObject({ ok: false, error: { reason: "SYSTEM_ONLY" } });
    const posing = await actor.emit<CommandAck>("match:command", {
      matchId,
      commandId: "command-posing",
      expectedVersion: version,
      actor: "system",
      action: { type: "autoPlay", player: actor.id },
    });
    expect(errorOf(posing)).toBe("INVALID_REQUEST");

    const outsider = await new TestClient(harness).register("Outsider");
    await outsider.connect();
    const view = await outsider.emit<MatchSubscribeAck>("match:subscribe", { matchId });
    expect(view).toMatchObject({ ok: false, error: { code: "NOT_FOUND" } });
    expect(errorOf(await outsider.command(matchId, roll, version))).toBe("NOT_FOUND");
    expect((await actor.subscribe(matchId)).version).toBe(version);
    close([...clients, outsider]);
  });

  it("keeps the match intact when the engine throws", async () => {
    const { clients, matchId, actor, version } = await placing();
    expect(errorOf(await actor.command(matchId, { type: "explode" }))).toBe("INTERNAL");
    expect((await actor.subscribe(matchId)).version).toBe(version);
    const action = actor.latest(matchId).legalActions[0]!;
    expect(await actor.command(matchId, action)).toEqual({ ok: true, version: version + 1 });
    expect(harness.logs.join("")).not.toContain(SEED);
    close(clients);
  });

  it("does not advance or broadcast when the write fails", async () => {
    const { clients, matchId, actor, version } = await placing();
    const { db } = harness.server.database;
    const action = actor.latest(matchId).legalActions[0]!;
    const before = await actor.subscribe(matchId);
    await db.execute(sql`
      create function refuse() returns trigger language plpgsql
      as $$ begin raise exception 'write refused'; end $$`);
    await db.execute(sql`
      create trigger refuse_snapshot before update on match_snapshots
      for each row execute function refuse()`);
    const updatesBefore = actor.received.filter((m) => m.kind === "match:update").length;

    expect(errorOf(await actor.command(matchId, action, version, "command-fails"))).toBe(
      "INTERNAL",
    );
    expect(await actor.subscribe(matchId)).toEqual(before);
    expect(actor.received.filter((m) => m.kind === "match:update")).toHaveLength(updatesBefore);
    // The action row was rolled back with the snapshot.
    const rows = await db
      .select()
      .from(matchActions)
      .where(and(eq(matchActions.matchId, matchId), gt(matchActions.version, version)));
    expect(rows).toHaveLength(0);

    await db.execute(sql`drop trigger refuse_snapshot on match_snapshots`);
    await db.execute(sql`drop function refuse`);
    const retried = await actor.command(matchId, action, version, "command-fails");
    expect(retried).toEqual({ ok: true, version: version + 1 });
    // Database errors quote their parameters, which include the state.
    expect(harness.logs.join("")).not.toContain(
      hexGame.setup(["a", "b", "c"], { board: "standard" }, SEED).rng.dice.key,
    );
    close(clients);
  });

  it("sends each tab of a player the same updates", async () => {
    const { clients, matchId } = await startMatch(harness);
    const [first] = clients as [TestClient];
    const tab = await first.connect();
    const seen = new Promise<MatchUpdate>((resolve) => tab.once("match:update", resolve));
    await first.command(matchId, roll);
    expect(await seen).toEqual(first.latest(matchId));
    tab.disconnect();
    await first.command(matchId, roll);
    expect(first.latest(matchId).version).toBe(1);
    close(clients);
  });

  it("limits how much one socket message can carry", async () => {
    const { clients, matchId } = await startMatch(harness);
    const [first] = clients as [TestClient];
    const big = await first.command(matchId, { type: "discard", junk: "x".repeat(3000) });
    expect(errorOf(big)).toBe("INVALID_REQUEST");
    const closed = new Promise((resolve) => first.socket.once("disconnect", resolve));
    first.socket.emit("match:subscribe", { matchId: "x".repeat(20_000) }, () => {});
    await closed;
    close(clients);
  });
});
