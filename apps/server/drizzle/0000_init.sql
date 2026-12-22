CREATE TABLE "chat_messages" (
	"id" serial PRIMARY KEY NOT NULL,
	"room_id" text NOT NULL,
	"player_id" text NOT NULL,
	"text" text NOT NULL,
	"sent_at" timestamp with time zone NOT NULL
);
--> statement-breakpoint
CREATE TABLE "match_actions" (
	"match_id" text NOT NULL,
	"version" integer NOT NULL,
	"actor_id" text NOT NULL,
	"command_id" text,
	"action" json NOT NULL,
	"created_at" timestamp with time zone NOT NULL,
	CONSTRAINT "match_actions_match_id_version_pk" PRIMARY KEY("match_id","version"),
	CONSTRAINT "match_actions_command_unique" UNIQUE("match_id","actor_id","command_id")
);
--> statement-breakpoint
CREATE TABLE "match_players" (
	"match_id" text NOT NULL,
	"player_id" text NOT NULL,
	"seat" integer NOT NULL,
	"auto_play" boolean NOT NULL,
	"withdrawn" boolean DEFAULT false NOT NULL,
	CONSTRAINT "match_players_match_id_player_id_pk" PRIMARY KEY("match_id","player_id")
);
--> statement-breakpoint
CREATE TABLE "match_snapshots" (
	"match_id" text PRIMARY KEY NOT NULL,
	"version" integer NOT NULL,
	"state" json NOT NULL,
	"waiting_key" text NOT NULL,
	"deadline_at" timestamp with time zone,
	"remaining_ms" integer,
	"unattended_since" timestamp with time zone
);
--> statement-breakpoint
CREATE TABLE "matches" (
	"id" text PRIMARY KEY NOT NULL,
	"room_id" text,
	"game_id" text NOT NULL,
	"engine_version" text NOT NULL,
	"seed" text NOT NULL,
	"options" json NOT NULL,
	"turn_timer_seconds" integer,
	"status" text NOT NULL,
	"winner_id" text,
	"scores" json,
	"created_at" timestamp with time zone NOT NULL,
	"finished_at" timestamp with time zone
);
--> statement-breakpoint
CREATE TABLE "players" (
	"id" text PRIMARY KEY NOT NULL,
	"nickname" text NOT NULL,
	"recovery_hash" text NOT NULL,
	"created_at" timestamp with time zone NOT NULL,
	"previous_recovery_hash" text,
	"previous_recovery_expires_at" timestamp with time zone,
	"pending_session_hash" text,
	CONSTRAINT "players_recovery_hash_unique" UNIQUE("recovery_hash"),
	CONSTRAINT "players_previous_recovery_hash_unique" UNIQUE("previous_recovery_hash")
);
--> statement-breakpoint
CREATE TABLE "room_members" (
	"room_id" text NOT NULL,
	"player_id" text NOT NULL,
	"color" text NOT NULL,
	"ready" boolean NOT NULL,
	"position" integer NOT NULL,
	CONSTRAINT "room_members_room_id_player_id_pk" PRIMARY KEY("room_id","player_id"),
	CONSTRAINT "room_members_color_unique" UNIQUE("room_id","color")
);
--> statement-breakpoint
CREATE TABLE "rooms" (
	"id" text PRIMARY KEY NOT NULL,
	"game_id" text NOT NULL,
	"host_id" text NOT NULL,
	"status" text NOT NULL,
	"invite_token" text,
	"options" json NOT NULL,
	"turn_timer_seconds" integer,
	"match_id" text,
	"version" integer NOT NULL,
	"created_at" timestamp with time zone NOT NULL,
	"active_at" timestamp with time zone NOT NULL,
	CONSTRAINT "rooms_invite_token_unique" UNIQUE("invite_token")
);
--> statement-breakpoint
CREATE TABLE "sessions" (
	"token_hash" text PRIMARY KEY NOT NULL,
	"player_id" text NOT NULL,
	"created_at" timestamp with time zone NOT NULL,
	"expires_at" timestamp with time zone NOT NULL
);
--> statement-breakpoint
ALTER TABLE "chat_messages" ADD CONSTRAINT "chat_messages_room_id_rooms_id_fk" FOREIGN KEY ("room_id") REFERENCES "public"."rooms"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "chat_messages" ADD CONSTRAINT "chat_messages_player_id_players_id_fk" FOREIGN KEY ("player_id") REFERENCES "public"."players"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "match_actions" ADD CONSTRAINT "match_actions_match_id_matches_id_fk" FOREIGN KEY ("match_id") REFERENCES "public"."matches"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "match_players" ADD CONSTRAINT "match_players_match_id_matches_id_fk" FOREIGN KEY ("match_id") REFERENCES "public"."matches"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "match_players" ADD CONSTRAINT "match_players_player_id_players_id_fk" FOREIGN KEY ("player_id") REFERENCES "public"."players"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "match_snapshots" ADD CONSTRAINT "match_snapshots_match_id_matches_id_fk" FOREIGN KEY ("match_id") REFERENCES "public"."matches"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "matches" ADD CONSTRAINT "matches_room_id_rooms_id_fk" FOREIGN KEY ("room_id") REFERENCES "public"."rooms"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "room_members" ADD CONSTRAINT "room_members_room_id_rooms_id_fk" FOREIGN KEY ("room_id") REFERENCES "public"."rooms"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "room_members" ADD CONSTRAINT "room_members_player_id_players_id_fk" FOREIGN KEY ("player_id") REFERENCES "public"."players"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "rooms" ADD CONSTRAINT "rooms_host_id_players_id_fk" FOREIGN KEY ("host_id") REFERENCES "public"."players"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "sessions" ADD CONSTRAINT "sessions_player_id_players_id_fk" FOREIGN KEY ("player_id") REFERENCES "public"."players"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "chat_messages_room_idx" ON "chat_messages" USING btree ("room_id","id");--> statement-breakpoint
CREATE INDEX "match_players_player_idx" ON "match_players" USING btree ("player_id");--> statement-breakpoint
CREATE INDEX "room_members_player_idx" ON "room_members" USING btree ("player_id");--> statement-breakpoint
CREATE INDEX "sessions_player_idx" ON "sessions" USING btree ("player_id");