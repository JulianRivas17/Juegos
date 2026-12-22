import { desc, eq } from "drizzle-orm";

import type { Db } from "../db/database.js";
import { chatMessages, players } from "../db/schema.js";

export async function insertMessage(
  db: Db,
  message: { roomId: string; playerId: string; text: string; sentAt: Date },
): Promise<number> {
  const [row] = await db.insert(chatMessages).values(message).returning({ id: chatMessages.id });
  return (row as { id: number }).id;
}

/** The latest messages of a room, oldest first. */
export async function latestMessages(db: Db, roomId: string, limit: number) {
  const rows = await db
    .select({ message: chatMessages, nickname: players.nickname })
    .from(chatMessages)
    .innerJoin(players, eq(players.id, chatMessages.playerId))
    .where(eq(chatMessages.roomId, roomId))
    .orderBy(desc(chatMessages.id))
    .limit(limit);
  return rows.reverse();
}
