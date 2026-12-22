import { and, eq, gt, inArray, lte, ne } from "drizzle-orm";

import type { Db } from "../db/database.js";
import { players, sessions } from "../db/schema.js";

export type PlayerRow = typeof players.$inferSelect;

export async function insertPlayer(db: Db, row: typeof players.$inferInsert): Promise<void> {
  await db.insert(players).values(row);
}

/** What a successful recovery leaves behind. */
export interface Recovery {
  recoveryHash: string;
  pendingSessionHash: string;
}

/** Consumes the current recovery token: of two uses at once, only one finds it. */
export async function swapRecoveryHash(
  db: Db,
  from: string,
  to: Recovery,
  previousExpiresAt: Date,
): Promise<PlayerRow | undefined> {
  const [row] = await db
    .update(players)
    .set({ ...to, previousRecoveryHash: from, previousRecoveryExpiresAt: previousExpiresAt })
    .where(eq(players.recoveryHash, from))
    .returning();
  return row;
}

/** Uses a spent token again while its session is unused. The expiry is not extended. */
export async function reuseRecoveryHash(
  db: Db,
  previous: string,
  to: Recovery,
  now: Date,
): Promise<PlayerRow | undefined> {
  const [row] = await db
    .update(players)
    .set(to)
    .where(
      and(eq(players.previousRecoveryHash, previous), gt(players.previousRecoveryExpiresAt, now)),
    )
    .returning();
  return row;
}

const noPrevious = {
  previousRecoveryHash: null,
  previousRecoveryExpiresAt: null,
  pendingSessionHash: null,
};

/** The new session has been used, so the spent token stops working. */
export async function confirmRecovery(db: Db, sessionHash: string): Promise<void> {
  await db.update(players).set(noPrevious).where(eq(players.pendingSessionHash, sessionHash));
}

export async function setRecoveryHash(db: Db, playerId: string, hash: string): Promise<void> {
  await db
    .update(players)
    .set({ recoveryHash: hash, ...noPrevious })
    .where(eq(players.id, playerId));
}

export async function nicknames(db: Db, ids: string[]): Promise<Map<string, string>> {
  if (ids.length === 0) return new Map();
  const rows = await db
    .select({ id: players.id, nickname: players.nickname })
    .from(players)
    .where(inArray(players.id, ids));
  return new Map(rows.map((row) => [row.id, row.nickname]));
}

export async function insertSession(db: Db, row: typeof sessions.$inferInsert): Promise<void> {
  await db.insert(sessions).values(row);
}

export async function findSession(db: Db, tokenHash: string, now: Date) {
  const [row] = await db
    .select({
      playerId: players.id,
      nickname: players.nickname,
      expiresAt: sessions.expiresAt,
      pendingSessionHash: players.pendingSessionHash,
    })
    .from(sessions)
    .innerJoin(players, eq(players.id, sessions.playerId))
    .where(and(eq(sessions.tokenHash, tokenHash), gt(sessions.expiresAt, now)));
  return row;
}

export async function deleteSession(db: Db, tokenHash: string): Promise<void> {
  await db.delete(sessions).where(eq(sessions.tokenHash, tokenHash));
}

export async function deleteExpiredSessions(db: Db, now: Date): Promise<void> {
  await db.delete(sessions).where(lte(sessions.expiresAt, now));
}

/** Returns the hashes of the sessions it ended. */
export async function deleteSessionsOf(
  db: Db,
  playerId: string,
  keepHash?: string,
): Promise<string[]> {
  const own = eq(sessions.playerId, playerId);
  const rows = await db
    .delete(sessions)
    .where(keepHash === undefined ? own : and(own, ne(sessions.tokenHash, keepHash)))
    .returning({ tokenHash: sessions.tokenHash });
  return rows.map((row) => row.tokenHash);
}
