import { z } from "zod";

import { errorSchema, idSchema, plainText } from "./common.js";
import { roomSchema } from "./http.js";

export const CHAT_MAX_LENGTH = 500;
export const CHAT_HISTORY_LIMIT = 100;
export const ACTION_MAX_LENGTH = 2048;

/** Only the envelope is checked here; the game engine validates the rest. */
export const gameActionSchema = z
  .looseObject({ type: z.string().min(1).max(40) })
  .refine(
    (action) => JSON.stringify(action).length <= ACTION_MAX_LENGTH,
    "The action is too large.",
  );
export type GameAction = z.infer<typeof gameActionSchema>;

export const commandSchema = z.strictObject({
  matchId: idSchema,
  commandId: z.string().regex(/^[A-Za-z0-9_-]{8,64}$/),
  expectedVersion: z.number().int().min(0),
  action: gameActionSchema,
});
export type MatchCommand = z.infer<typeof commandSchema>;

/** One player's own view of a match. Never shared between players. */
export const matchUpdateSchema = z.object({
  matchId: idSchema,
  version: z.number().int().min(0),
  /** A change of status or deadline arrives under an unchanged version. */
  status: z.enum(["active", "finished", "abandoned"]),
  view: z.unknown(),
  events: z.array(z.unknown()),
  legalActions: z.array(z.looseObject({ type: z.string() })),
  waitingOn: z.array(idSchema),
  /** Milliseconds since the epoch, or null without a running timer. */
  deadline: z.number().int().nullable(),
});
export type MatchUpdate = z.infer<typeof matchUpdateSchema>;

export const roomRefSchema = z.strictObject({ roomId: idSchema });
export type RoomRef = z.infer<typeof roomRefSchema>;

export const matchRefSchema = z.strictObject({ matchId: idSchema });
export type MatchRef = z.infer<typeof matchRefSchema>;

export const chatSendSchema = z.strictObject({
  roomId: idSchema,
  text: plainText(CHAT_MAX_LENGTH),
});
export type ChatSend = z.infer<typeof chatSendSchema>;

export const chatMessageSchema = z.object({
  id: z.number().int(),
  roomId: idSchema,
  playerId: idSchema,
  nickname: z.string(),
  text: z.string(),
  sentAt: z.number().int(),
});
export type ChatMessage = z.infer<typeof chatMessageSchema>;

const failureSchema = z.object({ ok: z.literal(false), error: errorSchema });

export const roomSubscribeAckSchema = z.discriminatedUnion("ok", [
  z.object({ ok: z.literal(true), room: roomSchema, chat: z.array(chatMessageSchema) }),
  failureSchema,
]);
export type RoomSubscribeAck = z.infer<typeof roomSubscribeAckSchema>;

export const matchSubscribeAckSchema = z.discriminatedUnion("ok", [
  z.object({ ok: z.literal(true), match: matchUpdateSchema }),
  failureSchema,
]);
export type MatchSubscribeAck = z.infer<typeof matchSubscribeAckSchema>;

export const commandAckSchema = z.discriminatedUnion("ok", [
  /** `version` is the one this command produced, also when it is a repeat. */
  z.object({ ok: z.literal(true), version: z.number().int() }),
  failureSchema.extend({
    /** A fresh view, sent when the command was stale. */
    match: matchUpdateSchema.optional(),
  }),
]);
export type CommandAck = z.infer<typeof commandAckSchema>;

export const chatSendAckSchema = z.discriminatedUnion("ok", [
  z.object({ ok: z.literal(true), message: chatMessageSchema }),
  failureSchema,
]);
export type ChatSendAck = z.infer<typeof chatSendAckSchema>;

export interface ClientToServerEvents {
  "room:subscribe": (body: RoomRef, ack: (result: RoomSubscribeAck) => void) => void;
  "match:subscribe": (body: MatchRef, ack: (result: MatchSubscribeAck) => void) => void;
  "match:command": (body: MatchCommand, ack: (result: CommandAck) => void) => void;
  "chat:send": (body: ChatSend, ack: (result: ChatSendAck) => void) => void;
}

export interface ServerToClientEvents {
  "room:update": (body: z.infer<typeof roomSchema>) => void;
  /** The receiver left or was removed from the room. */
  "room:removed": (body: RoomRef) => void;
  "match:update": (body: MatchUpdate) => void;
  "chat:message": (body: ChatMessage) => void;
}
