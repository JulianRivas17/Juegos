import { z } from "zod";

import { idSchema, plainText, tokenSchema } from "./common.js";

export const TURN_TIMER_SECONDS = [60, 90, 120, 180] as const;
export const NICKNAME_MAX = 24;

export const createSessionSchema = z.strictObject({ nickname: plainText(NICKNAME_MAX) });
export type CreateSessionBody = z.infer<typeof createSessionSchema>;

export const recoverSessionSchema = z.strictObject({ recoveryToken: tokenSchema });
export type RecoverSessionBody = z.infer<typeof recoverSessionSchema>;

export const playerSchema = z.object({ id: idSchema, nickname: z.string() });
export type Player = z.infer<typeof playerSchema>;

export const sessionResponseSchema = z.object({ player: playerSchema });
export type SessionResponse = z.infer<typeof sessionResponseSchema>;

export const newSessionResponseSchema = sessionResponseSchema.extend({
  recoveryToken: tokenSchema,
});
export type NewSessionResponse = z.infer<typeof newSessionResponseSchema>;

export const recoveryTokenResponseSchema = z.object({ recoveryToken: tokenSchema });
export type RecoveryTokenResponse = z.infer<typeof recoveryTokenResponseSchema>;

/** The server checks game options against the schema of the selected game. */
const gameOptionsSchema = z.record(z.string().max(40), z.unknown());

const turnTimerSchema = z.union([z.literal([...TURN_TIMER_SECONDS]), z.null()]);

export const createRoomSchema = z.strictObject({ gameId: idSchema });
export type CreateRoomBody = z.infer<typeof createRoomSchema>;

export const joinRoomSchema = z.strictObject({ inviteToken: tokenSchema });
export type JoinRoomBody = z.infer<typeof joinRoomSchema>;

export const roomParamsSchema = z.strictObject({ roomId: idSchema });

export const kickSchema = z.strictObject({ playerId: idSchema });
export type KickBody = z.infer<typeof kickSchema>;

export const colorSchema = z.strictObject({ color: z.string().min(1).max(20) });
export type ColorBody = z.infer<typeof colorSchema>;

export const readySchema = z.strictObject({ ready: z.boolean() });
export type ReadyBody = z.infer<typeof readySchema>;

export const roomOptionsSchema = z.strictObject({
  options: gameOptionsSchema.optional(),
  turnTimerSeconds: turnTimerSchema.optional(),
});
export type RoomOptionsBody = z.infer<typeof roomOptionsSchema>;

export const autoPlaySchema = z.strictObject({ playerId: idSchema, enabled: z.boolean() });
export type AutoPlayBody = z.infer<typeof autoPlaySchema>;

export const roomStatusSchema = z.enum(["lobby", "playing", "finished"]);
export type RoomStatus = z.infer<typeof roomStatusSchema>;

export const roomMemberSchema = z.object({
  playerId: idSchema,
  nickname: z.string(),
  color: z.string(),
  ready: z.boolean(),
  connected: z.boolean(),
  /** The server is playing safe defaults for this absent member. */
  autoPlay: z.boolean(),
});
export type RoomMember = z.infer<typeof roomMemberSchema>;

export const roomSchema = z.object({
  id: idSchema,
  /** Only increases. Discard an update older than the one you hold. */
  version: z.number().int().min(0),
  gameId: idSchema,
  status: roomStatusSchema,
  hostId: idSchema,
  colors: z.array(z.string()),
  options: gameOptionsSchema,
  turnTimerSeconds: turnTimerSchema,
  members: z.array(roomMemberSchema),
  matchId: idSchema.nullable(),
  /** Sent to the host only. Null once revoked. */
  inviteToken: tokenSchema.nullable().optional(),
});
export type Room = z.infer<typeof roomSchema>;

export const roomResponseSchema = z.object({ room: roomSchema });
export type RoomResponse = z.infer<typeof roomResponseSchema>;

export const roomListResponseSchema = z.object({ rooms: z.array(roomSchema) });
export type RoomListResponse = z.infer<typeof roomListResponseSchema>;

export const inviteResponseSchema = z.object({ inviteToken: tokenSchema });
export type InviteResponse = z.infer<typeof inviteResponseSchema>;

export const startResponseSchema = z.object({ matchId: idSchema });
export type StartResponse = z.infer<typeof startResponseSchema>;

export const historyResponseSchema = z.object({
  matches: z.array(
    z.object({
      matchId: idSchema,
      gameId: idSchema,
      status: z.enum(["finished", "abandoned"]),
      finishedAt: z.number().int(),
      /** Null for an abandoned match. */
      winnerId: idSchema.nullable(),
      players: z.array(z.object({ playerId: idSchema, nickname: z.string() })),
      /** Game specific final scores. */
      scores: z.unknown(),
    }),
  ),
});
export type HistoryResponse = z.infer<typeof historyResponseSchema>;

export const healthResponseSchema = z.object({ status: z.enum(["ok", "unavailable"]) });
export type HealthResponse = z.infer<typeof healthResponseSchema>;
