import { CHAT_HISTORY_LIMIT, type ChatMessage, type Room } from "@bgp/protocol";

import type { Db } from "../db/database.js";
import type { Clock, Publisher } from "../domain/ports.js";
import * as repo from "../repositories/chat.js";
import { touchRoom } from "../repositories/rooms.js";
import type { RoomService } from "./rooms.js";

/** Chat shares the room's queue, so delivery follows message order and membership. */
export class ChatService {
  constructor(
    private readonly db: Db,
    private readonly clock: Clock,
    private readonly rooms: RoomService,
    private readonly publisher: Publisher,
  ) {}

  send(
    player: { id: string; nickname: string },
    roomId: string,
    text: string,
  ): Promise<ChatMessage> {
    return this.rooms.asParticipant(player.id, roomId, async (_room, members) => {
      const sentAt = this.clock.now();
      const id = await repo.insertMessage(this.db, {
        roomId,
        playerId: player.id,
        text,
        sentAt: new Date(sentAt),
      });
      await touchRoom(this.db, roomId, new Date(sentAt));
      const message = { id, roomId, playerId: player.id, nickname: player.nickname, text, sentAt };
      for (const member of members) this.publisher.toPlayer(member, "chat:message", message);
      return message;
    });
  }

  /** Hands the room and its chat to `deliver` before any later update can be sent. */
  async subscribe(
    playerId: string,
    roomId: string,
    deliver: (room: Room, chat: ChatMessage[]) => void,
  ): Promise<void> {
    await this.rooms.asParticipant(playerId, roomId, async (room) => {
      const rows = await repo.latestMessages(this.db, roomId, CHAT_HISTORY_LIMIT);
      deliver(
        room,
        rows.map(({ message, nickname }) => ({
          id: message.id,
          roomId: message.roomId,
          playerId: message.playerId,
          nickname,
          text: message.text,
          sentAt: message.sentAt.getTime(),
        })),
      );
    });
  }
}
