import { and, asc, count, eq, inArray, lt, ne, or, sql } from "drizzle-orm";

import type { Db } from "../db/database.js";
import { players, roomMembers, rooms } from "../db/schema.js";

export type RoomRow = typeof rooms.$inferSelect;
export type MemberRow = typeof roomMembers.$inferSelect;
export type MemberWithName = MemberRow & { nickname: string };

export async function insertRoom(db: Db, row: RoomRow): Promise<void> {
  await db.insert(rooms).values(row);
}

export async function findRoom(db: Db, roomId: string): Promise<RoomRow | undefined> {
  const [row] = await db.select().from(rooms).where(eq(rooms.id, roomId));
  return row;
}

export async function findRoomByInvite(db: Db, token: string): Promise<RoomRow | undefined> {
  const [row] = await db.select().from(rooms).where(eq(rooms.inviteToken, token));
  return row;
}

export async function updateRoom(db: Db, roomId: string, change: Partial<RoomRow>): Promise<void> {
  await db.update(rooms).set(change).where(eq(rooms.id, roomId));
}

export async function findRooms(db: Db, roomIds: string[]): Promise<RoomRow[]> {
  if (roomIds.length === 0) return [];
  return db.select().from(rooms).where(inArray(rooms.id, roomIds)).orderBy(asc(rooms.createdAt));
}

/** In join order. */
export async function listMembers(db: Db, ...roomIds: string[]): Promise<MemberWithName[]> {
  if (roomIds.length === 0) return [];
  const rows = await db
    .select({ member: roomMembers, nickname: players.nickname })
    .from(roomMembers)
    .innerJoin(players, eq(players.id, roomMembers.playerId))
    .where(inArray(roomMembers.roomId, roomIds))
    .orderBy(asc(roomMembers.position));
  return rows.map(({ member, nickname }) => ({ ...member, nickname }));
}

export async function listRoomIds(db: Db, playerId: string): Promise<string[]> {
  const rows = await db
    .select({ roomId: roomMembers.roomId })
    .from(roomMembers)
    .where(eq(roomMembers.playerId, playerId));
  return rows.map((row) => row.roomId);
}

export async function countMemberships(db: Db, playerId: string): Promise<number> {
  const [row] = await db
    .select({ total: count() })
    .from(roomMembers)
    .where(eq(roomMembers.playerId, playerId));
  return row?.total ?? 0;
}

/** Rooms with a running match or at least one member. */
export async function listOccupiedRoomIds(db: Db): Promise<string[]> {
  const members = db.select({ roomId: roomMembers.roomId }).from(roomMembers);
  const rows = await db
    .select({ id: rooms.id })
    .from(rooms)
    .where(or(eq(rooms.status, "playing"), inArray(rooms.id, members)));
  return rows.map((row) => row.id);
}

export async function listIdleRoomIds(db: Db, before: Date): Promise<string[]> {
  const rows = await db
    .select({ id: rooms.id })
    .from(rooms)
    .where(and(lt(rooms.activeAt, before), ne(rooms.status, "playing")));
  return rows.map((row) => row.id);
}

/** Marks the room as changed now. */
export async function bumpRoom(db: Db, roomId: string, now: Date): Promise<void> {
  await db
    .update(rooms)
    .set({ version: sql`${rooms.version} + 1`, activeAt: now })
    .where(eq(rooms.id, roomId));
}

export async function touchRoom(db: Db, roomId: string, now: Date): Promise<void> {
  await db.update(rooms).set({ activeAt: now }).where(eq(rooms.id, roomId));
}

export async function deleteRoom(db: Db, roomId: string): Promise<void> {
  await db.delete(rooms).where(eq(rooms.id, roomId));
}

export async function insertMember(db: Db, row: MemberRow): Promise<void> {
  await db.insert(roomMembers).values(row);
}

const member = (roomId: string, playerId: string) =>
  and(eq(roomMembers.roomId, roomId), eq(roomMembers.playerId, playerId));

export async function updateMember(
  db: Db,
  roomId: string,
  playerId: string,
  change: Partial<Pick<MemberRow, "color" | "ready">>,
): Promise<void> {
  await db.update(roomMembers).set(change).where(member(roomId, playerId));
}

export async function unreadyAll(db: Db, roomId: string): Promise<void> {
  await db.update(roomMembers).set({ ready: false }).where(eq(roomMembers.roomId, roomId));
}

export async function deleteMember(db: Db, roomId: string, playerId: string): Promise<void> {
  await db.delete(roomMembers).where(member(roomId, playerId));
}
