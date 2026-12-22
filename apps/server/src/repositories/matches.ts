import { and, asc, count, desc, eq, inArray, ne } from "drizzle-orm";

import type { Db } from "../db/database.js";
import {
  matchActions,
  matchPlayers,
  matchSnapshots,
  matches,
  roomMembers,
  rooms,
} from "../db/schema.js";

export type MatchRow = typeof matches.$inferSelect;
export type SnapshotRow = typeof matchSnapshots.$inferSelect;
export type ActionRow = typeof matchActions.$inferSelect;

export async function insertMatch(
  db: Db,
  match: typeof matches.$inferInsert,
  playerIds: readonly string[],
  snapshot: SnapshotRow,
): Promise<void> {
  await db.insert(matches).values(match);
  await db
    .insert(matchPlayers)
    .values(
      playerIds.map((playerId, seat) => ({ matchId: match.id, playerId, seat, autoPlay: false })),
    );
  await db.insert(matchSnapshots).values(snapshot);
}

export async function loadMatch(db: Db, matchId: string) {
  const [match] = await db.select().from(matches).where(eq(matches.id, matchId));
  if (!match) return undefined;
  const [snapshot] = await db
    .select()
    .from(matchSnapshots)
    .where(eq(matchSnapshots.matchId, matchId));
  if (!snapshot) return undefined;
  const seats = await db
    .select()
    .from(matchPlayers)
    .where(eq(matchPlayers.matchId, matchId))
    .orderBy(asc(matchPlayers.seat));
  return { match, snapshot, seats };
}

/** The version a command produced, if it was applied before. */
export async function findCommandVersion(
  db: Db,
  matchId: string,
  actorId: string,
  commandId: string,
): Promise<number | undefined> {
  const [row] = await db
    .select({ version: matchActions.version })
    .from(matchActions)
    .where(
      and(
        eq(matchActions.matchId, matchId),
        eq(matchActions.actorId, actorId),
        eq(matchActions.commandId, commandId),
      ),
    );
  return row?.version;
}

/** Call inside a transaction: the action and the snapshot must change together. */
export async function appendAction(db: Db, action: ActionRow, snapshot: SnapshotRow) {
  await db.insert(matchActions).values(action);
  await db.update(matchSnapshots).set(snapshot).where(eq(matchSnapshots.matchId, action.matchId));
}

export async function finishMatch(
  db: Db,
  matchId: string,
  result: { winnerId: string; scores: unknown; finishedAt: Date },
): Promise<void> {
  await db
    .update(matches)
    .set({ status: "finished", ...result })
    .where(eq(matches.id, matchId));
}

export async function setAutoPlay(
  db: Db,
  matchId: string,
  playerId: string,
  autoPlay: boolean,
): Promise<void> {
  await db
    .update(matchPlayers)
    .set({ autoPlay })
    .where(and(eq(matchPlayers.matchId, matchId), eq(matchPlayers.playerId, playerId)));
}

/** Running matches the player still takes part in. */
const activeSeatOf = (playerId: string) =>
  and(
    eq(matchPlayers.playerId, playerId),
    eq(matchPlayers.withdrawn, false),
    eq(matches.status, "active"),
  );

export async function setWithdrawn(db: Db, matchId: string, playerId: string): Promise<void> {
  await db
    .update(matchPlayers)
    .set({ withdrawn: true, autoPlay: false })
    .where(and(eq(matchPlayers.matchId, matchId), eq(matchPlayers.playerId, playerId)));
}

export async function listActiveMatches(db: Db, playerId: string): Promise<string[]> {
  const rows = await db
    .select({ matchId: matches.id })
    .from(matchPlayers)
    .innerJoin(matches, eq(matches.id, matchPlayers.matchId))
    .where(activeSeatOf(playerId));
  return rows.map((row) => row.matchId);
}

/** The absent players being played for, across the given matches. */
export async function listAutoPlayers(db: Db, ...matchIds: string[]): Promise<Set<string>> {
  if (matchIds.length === 0) return new Set();
  const rows = await db
    .select({ matchId: matchPlayers.matchId, playerId: matchPlayers.playerId })
    .from(matchPlayers)
    .where(and(inArray(matchPlayers.matchId, matchIds), eq(matchPlayers.autoPlay, true)));
  return new Set(rows.map((row) => `${row.matchId}/${row.playerId}`));
}

export async function listActiveMatchIds(db: Db): Promise<string[]> {
  const rows = await db
    .select({ id: matches.id })
    .from(matches)
    .where(eq(matches.status, "active"));
  return rows.map((row) => row.id);
}

export async function countActiveMatches(db: Db, playerId: string): Promise<number> {
  const [row] = await db
    .select({ total: count() })
    .from(matchPlayers)
    .innerJoin(matches, eq(matches.id, matchPlayers.matchId))
    .where(activeSeatOf(playerId));
  return row?.total ?? 0;
}

export async function setClock(
  db: Db,
  matchId: string,
  clock: Pick<SnapshotRow, "deadlineAt" | "remainingMs" | "unattendedSince">,
): Promise<void> {
  await db.update(matchSnapshots).set(clock).where(eq(matchSnapshots.matchId, matchId));
}

/** Call inside a transaction. Ends the match and sends its room back to the lobby. */
export async function abandonMatch(db: Db, matchId: string, now: Date): Promise<void> {
  await db
    .update(matches)
    .set({ status: "abandoned", finishedAt: now })
    .where(eq(matches.id, matchId));
  await setClock(db, matchId, { deadlineAt: null, remainingMs: null, unattendedSince: null });
  const freed = await db
    .update(rooms)
    .set({ status: "lobby", matchId: null, activeAt: now })
    .where(eq(rooms.matchId, matchId))
    .returning({ id: rooms.id });
  for (const { id } of freed) {
    await db.update(roomMembers).set({ ready: false }).where(eq(roomMembers.roomId, id));
  }
}

export async function listEnded(db: Db, playerId: string, limit: number) {
  const rows = await db
    .select({ match: matches })
    .from(matchPlayers)
    .innerJoin(matches, eq(matches.id, matchPlayers.matchId))
    .where(and(eq(matchPlayers.playerId, playerId), ne(matches.status, "active")))
    .orderBy(desc(matches.finishedAt))
    .limit(limit);
  return rows.map((row) => row.match);
}

export async function listSeats(db: Db, matchIds: string[]) {
  if (matchIds.length === 0) return [];
  return db
    .select()
    .from(matchPlayers)
    .where(inArray(matchPlayers.matchId, matchIds))
    .orderBy(asc(matchPlayers.seat));
}
