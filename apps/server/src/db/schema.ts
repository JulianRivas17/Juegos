import {
  boolean,
  index,
  integer,
  json,
  pgTable,
  primaryKey,
  serial,
  text,
  timestamp,
  unique,
} from "drizzle-orm/pg-core";

// `json`, not `jsonb`: jsonb reorders object keys, and a reloaded state must
// behave exactly like the one that was saved.

const time = (name: string) => timestamp(name, { withTimezone: true, mode: "date" });

export const players = pgTable("players", {
  id: text("id").primaryKey(),
  nickname: text("nickname").notNull(),
  recoveryHash: text("recovery_hash").notNull().unique(),
  createdAt: time("created_at").notNull(),
  /**
   * The token just spent on `pendingSessionHash`. It still works, briefly, until that
   * session is used, in case the response carrying the new one was lost.
   */
  previousRecoveryHash: text("previous_recovery_hash").unique(),
  previousRecoveryExpiresAt: time("previous_recovery_expires_at"),
  pendingSessionHash: text("pending_session_hash"),
});

export const sessions = pgTable(
  "sessions",
  {
    tokenHash: text("token_hash").primaryKey(),
    playerId: text("player_id")
      .notNull()
      .references(() => players.id, { onDelete: "cascade" }),
    createdAt: time("created_at").notNull(),
    expiresAt: time("expires_at").notNull(),
  },
  (table) => [index("sessions_player_idx").on(table.playerId)],
);

export const rooms = pgTable("rooms", {
  id: text("id").primaryKey(),
  gameId: text("game_id").notNull(),
  hostId: text("host_id")
    .notNull()
    .references(() => players.id),
  status: text("status", { enum: ["lobby", "playing", "finished"] }).notNull(),
  /** Kept readable so the host can share it again. Null once revoked. */
  inviteToken: text("invite_token").unique(),
  options: json("options").$type<Record<string, unknown>>().notNull(),
  turnTimerSeconds: integer("turn_timer_seconds"),
  matchId: text("match_id"),
  /** Raised with every published change. */
  version: integer("version").notNull(),
  createdAt: time("created_at").notNull(),
  /** Rooms idle for too long are deleted. */
  activeAt: time("active_at").notNull(),
});

export const roomMembers = pgTable(
  "room_members",
  {
    roomId: text("room_id")
      .notNull()
      .references(() => rooms.id, { onDelete: "cascade" }),
    playerId: text("player_id")
      .notNull()
      .references(() => players.id),
    color: text("color").notNull(),
    ready: boolean("ready").notNull(),
    /** Join order: it decides seating and who becomes host. */
    position: integer("position").notNull(),
  },
  (table) => [
    primaryKey({ columns: [table.roomId, table.playerId] }),
    unique("room_members_color_unique").on(table.roomId, table.color),
    index("room_members_player_idx").on(table.playerId),
  ],
);

export const matches = pgTable("matches", {
  id: text("id").primaryKey(),
  /** Null once the room has been deleted; the history stays. */
  roomId: text("room_id").references(() => rooms.id, { onDelete: "set null" }),
  gameId: text("game_id").notNull(),
  engineVersion: text("engine_version").notNull(),
  /** Secret. */
  seed: text("seed").notNull(),
  options: json("options").$type<Record<string, unknown>>().notNull(),
  turnTimerSeconds: integer("turn_timer_seconds"),
  status: text("status", { enum: ["active", "finished", "abandoned"] }).notNull(),
  winnerId: text("winner_id"),
  /** Game specific final scores. */
  scores: json("scores"),
  createdAt: time("created_at").notNull(),
  finishedAt: time("finished_at"),
});

export const matchPlayers = pgTable(
  "match_players",
  {
    matchId: text("match_id")
      .notNull()
      .references(() => matches.id, { onDelete: "cascade" }),
    playerId: text("player_id")
      .notNull()
      .references(() => players.id),
    seat: integer("seat").notNull(),
    autoPlay: boolean("auto_play").notNull(),
    /** Gave up the seat for good: the server plays it and the player sees no more of it. */
    withdrawn: boolean("withdrawn").notNull().default(false),
  },
  (table) => [
    primaryKey({ columns: [table.matchId, table.playerId] }),
    index("match_players_player_idx").on(table.playerId),
  ],
);

/** Append-only. */
export const matchActions = pgTable(
  "match_actions",
  {
    matchId: text("match_id")
      .notNull()
      .references(() => matches.id, { onDelete: "cascade" }),
    version: integer("version").notNull(),
    /** A player ID, or "system". */
    actorId: text("actor_id").notNull(),
    /** Null for system actions. */
    commandId: text("command_id"),
    action: json("action").notNull(),
    createdAt: time("created_at").notNull(),
  },
  (table) => [
    primaryKey({ columns: [table.matchId, table.version] }),
    unique("match_actions_command_unique").on(table.matchId, table.actorId, table.commandId),
  ],
);

/** The latest state only. */
export const matchSnapshots = pgTable("match_snapshots", {
  matchId: text("match_id")
    .primaryKey()
    .references(() => matches.id, { onDelete: "cascade" }),
  version: integer("version").notNull(),
  state: json("state").notNull(),
  waitingKey: text("waiting_key").notNull(),
  deadlineAt: time("deadline_at"),
  /** What is left of the turn timer while it is paused. */
  remainingMs: integer("remaining_ms"),
  /** When the last player left. Null while someone is connected. */
  unattendedSince: time("unattended_since"),
});

export const chatMessages = pgTable(
  "chat_messages",
  {
    id: serial("id").primaryKey(),
    roomId: text("room_id")
      .notNull()
      .references(() => rooms.id, { onDelete: "cascade" }),
    playerId: text("player_id")
      .notNull()
      .references(() => players.id),
    text: text("text").notNull(),
    sentAt: time("sent_at").notNull(),
  },
  (table) => [index("chat_messages_room_idx").on(table.roomId, table.id)],
);
