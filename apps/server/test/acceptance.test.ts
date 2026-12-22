/** Four socket clients play a whole match, through duplicates, a drop and a restart. */
import { hexGame, type BoardLayout, type HexAction, type HexState } from "@bgp/game-hex";
import { historyResponseSchema, type MatchUpdate } from "@bgp/protocol";
import { asc, eq } from "drizzle-orm";
import { afterAll, beforeAll, describe, expect, it } from "vitest";

import { matchActions, matches } from "../src/db/schema.js";
import { startMatch, type TestClient } from "./support/client.js";
import { createPlayer } from "./support/player.js";
import { startServer, type Harness } from "./support/server.js";

const SEED = "5eed".repeat(16);
const STEP_CAP = 6000;
const DROP_AT = 40;
const RESTART_AT = 150;

const plain = <T>(value: T): T => JSON.parse(JSON.stringify(value)) as T;

/** Every property name anywhere inside a value. */
function keysOf(value: unknown, keys = new Set<string>()): Set<string> {
  if (typeof value !== "object" || value === null) return keys;
  for (const [key, child] of Object.entries(value)) {
    if (!Array.isArray(value)) keys.add(key);
    keysOf(child, keys);
  }
  return keys;
}

describe("acceptance: a full match over real sockets", () => {
  let harness: Harness;
  let clients: TestClient[];
  let matchId: string;
  let roomId: string;
  const stats = { commands: 0, duplicates: 0, missed: 0, restarted: false, trades: 0 };

  beforeAll(async () => {
    harness = await startServer({ persistent: true, newSeed: () => SEED });
  });
  afterAll(async () => {
    clients?.forEach((client) => client.disconnect());
    await harness?.close();
  });

  it("finishes with duplicated commands, a dropped client and a server restart", async () => {
    ({ clients, matchId, roomId } = await startMatch(harness, { count: 4, board: "random" }));
    const choose = createPlayer("acceptance");
    let version = 0;
    let dropped: TestClient | null = null;
    let droppedAt = 0;
    let dropDone = false;

    const online = () => clients.filter((client) => client !== dropped);
    const sync = () => Promise.all(online().map((client) => client.reaches(matchId, version)));

    for (let step = 0; ; step++) {
      expect(step).toBeLessThan(STEP_CAP);
      await sync();
      const latest = (online()[0] as TestClient).latest(matchId);
      if (latest.waitingOn.length === 0) break;

      if (!stats.restarted && step >= RESTART_AT && !dropped) {
        const before = clients.map((client) => client.latest(matchId));
        clients.forEach((client) => client.disconnect());
        await harness.restart();
        for (const [seat, client] of clients.entries()) {
          await client.connect();
          const after = await client.subscribe(matchId);
          expect({ ...after, events: [] }).toEqual({ ...before[seat], events: [] });
        }
        stats.restarted = true;
      }

      if (!dropDone && step >= DROP_AT) {
        const idle = clients.find((client) => !latest.waitingOn.includes(client.id));
        if (idle) {
          idle.disconnect();
          dropped = idle;
          droppedAt = version;
          dropDone = true;
        }
      }
      // Offers are answered by whoever can, otherwise the player owed moves.
      const responder = online().find((client) => {
        const actions = client.latest(matchId).legalActions;
        return (
          !latest.waitingOn.includes(client.id) &&
          actions.some((a) => a.type === "respondToTrade") &&
          !(client.latest(matchId).view as { offers: { responses: object }[] }).offers.some(
            (offer) => client.id in offer.responses,
          )
        );
      });
      let actor = responder ?? online().find((client) => latest.waitingOn.includes(client.id));
      if (!actor) {
        // The dropped player is needed again.
        const returning = dropped as unknown as TestClient;
        await returning.connect();
        const fresh = await returning.subscribe(matchId);
        expect(fresh.version).toBe(version);
        stats.missed = version - droppedAt;
        dropped = null;
        actor = returning;
      }

      const update = actor.latest(matchId);
      const action = responder
        ? (update.legalActions.find(
            (a) => a.type === "respondToTrade" && a["response"] === "accept",
          ) ?? update.legalActions.find((a) => a.type === "respondToTrade"))
        : choose(update);
      expect(action, JSON.stringify(update.view)).toBeTruthy();

      stats.commands++;
      const commandId = `command-${stats.commands}`;
      const send = () => (actor as TestClient).command(matchId, action!, update.version, commandId);
      const acks = stats.commands % 9 === 0 ? await Promise.all([send(), send()]) : [await send()];
      if (acks.length > 1) stats.duplicates++;
      for (const ack of acks) expect(ack).toEqual({ ok: true, version: update.version + 1 });
      version = update.version + 1;
      if (action!.type === "confirmTrade") stats.trades++;
    }

    expect(stats.restarted).toBe(true);
    expect(stats.duplicates).toBeGreaterThan(10);
    expect(stats.missed).toBeGreaterThan(0);
    // Back online for the result, if the drop lasted to the end.
    if (dropped) {
      await dropped.connect();
      await dropped.subscribe(matchId);
    }
    console.info("Acceptance:", JSON.stringify({ ...stats, version }));

    const winners = clients.map((client) => {
      const view = client.latest(matchId).view as { phase: { type: string; winner: string } };
      expect(view.phase.type).toBe("finished");
      return view.phase.winner;
    });
    expect(new Set(winners).size).toBe(1);

    const [first] = clients as [TestClient];
    const history = historyResponseSchema.parse((await first.request("GET", "/api/history")).body);
    expect(history.matches).toHaveLength(1);
    expect(history.matches[0]).toMatchObject({ matchId, winnerId: winners[0] });
    expect(history.matches[0]!.scores).toHaveLength(4);
  });

  it("never sent anyone more than their own view", async () => {
    const { db } = harness.server.database;
    const [row] = await db.select().from(matches).where(eq(matches.id, matchId));
    const log = await db
      .select()
      .from(matchActions)
      .where(eq(matchActions.matchId, matchId))
      .orderBy(asc(matchActions.version));

    // Replay the stored actions to know what each player was allowed to see.
    const ids = clients.map((client) => client.id);
    let state: HexState = hexGame.setup(
      ids,
      { board: row!.options["board"] as BoardLayout },
      row!.seed,
    );
    const states = [state];
    const events: unknown[][] = [[]];
    const secrets = new Set<string>([row!.seed]);
    for (const entry of log) {
      for (const rng of Object.values(state.rng)) secrets.add(rng.key);
      const result = hexGame.apply(state, entry.action as HexAction, entry.actorId);
      if (!result.ok) throw new Error(result.error.code);
      state = result.value.state;
      states.push(state);
      events.push(result.value.events);
    }
    expect(log.map((entry) => entry.version)).toEqual(log.map((_, index) => index + 1));

    let checked = 0;
    let redacted = 0;
    // Judged against the raw engine events, not against the filtering functions.
    const steals = { told: 0, hidden: 0 };
    for (const client of clients) {
      const updates = client.received.flatMap(({ kind, body }) => {
        if (kind === "match:update") return [body as MatchUpdate];
        if (kind === "ack match:subscribe") return [(body as { match: MatchUpdate }).match];
        return [];
      });
      for (const update of updates) {
        const raw = (events[update.version] as Record<string, unknown>[]).filter(
          (event) => event["type"] === "resourceStolen",
        );
        const got = (update.events as Record<string, unknown>[]).filter(
          (event) => event["type"] === "resourceStolen",
        );
        if (update.events.length > 0) expect(got).toHaveLength(raw.length);
        for (const [index, event] of got.entries()) {
          const stolen = raw[index]!;
          if (client.id === stolen["thief"] || client.id === stolen["victim"]) {
            expect(event["resource"]).toBe(stolen["resource"]);
            steals.told++;
          } else {
            expect(Object.keys(event).sort()).toEqual(["stolen", "thief", "type", "victim"]);
            steals.hidden++;
          }
        }
        const at = states[update.version]!;
        expect(update.view).toEqual(plain(hexGame.viewFor(at, client.id)));
        expect(update.legalActions).toEqual(plain(hexGame.legalActions(at, client.id)));
        if (update.events.length > 0) {
          const visible = (events[update.version] as never[]).map((event) =>
            hexGame.eventFor(event, client.id),
          );
          expect(update.events).toEqual(plain(visible));
        }
        for (const event of update.events as Record<string, unknown>[]) {
          if (event["type"] === "developmentCardBought" && event["player"] !== client.id) {
            expect(event).not.toHaveProperty("card");
            redacted++;
          }
        }
        checked++;
      }

      const everything = JSON.stringify(client.received);
      for (const key of ["rng", "seed", "deck", "supply", "hands"]) {
        expect(keysOf(client.received).has(key), key).toBe(false);
      }
      for (const secret of secrets) expect(everything.includes(secret)).toBe(false);
      for (const other of clients) {
        if (other === client) continue;
        expect(everything.includes(other.recoveryToken)).toBe(false);
        expect(everything.includes(other.cookie.split("=")[1]!)).toBe(false);
      }
    }
    expect(checked).toBeGreaterThan(log.length * 3);
    expect(redacted).toBeGreaterThan(0);
    expect(steals.told).toBeGreaterThan(0);
    expect(steals.hidden).toBeGreaterThan(0);

    const logged = harness.logs.join("");
    for (const secret of secrets) expect(logged.includes(secret)).toBe(false);
    for (const client of clients) {
      expect(logged.includes(client.recoveryToken)).toBe(false);
      expect(logged.includes(client.cookie.split("=")[1]!)).toBe(false);
    }
  });

  it("goes back to the lobby for a rematch", async () => {
    const [host, guest] = clients as [TestClient, TestClient];
    const path = `/api/rooms/${roomId}/rematch`;
    expect((await guest.post(path)).body.error.code).toBe("NOT_HOST");
    const { body } = await host.post(path);
    expect(body.room).toMatchObject({ status: "lobby", matchId: null });
    expect(body.room.members.every((member: { ready: boolean }) => !member.ready)).toBe(true);
  });
});
