CREATE TABLE "word_battle_matches" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"room_code" varchar(8) NOT NULL,
	"host_user_id" uuid NOT NULL,
	"is_public" boolean DEFAULT true NOT NULL,
	"is_bot_match" boolean DEFAULT false NOT NULL,
	"status" varchar(24) DEFAULT 'lobby' NOT NULL,
	"mode" varchar(24) DEFAULT 'classic' NOT NULL,
	"language" varchar(8) DEFAULT 'en' NOT NULL,
	"difficulty" varchar(16) DEFAULT 'medium' NOT NULL,
	"category" varchar(24) DEFAULT 'all' NOT NULL,
	"word_length" integer DEFAULT 5 NOT NULL,
	"max_attempts" integer DEFAULT 6 NOT NULL,
	"round_duration_sec" integer DEFAULT 120 NOT NULL,
	"hints_per_player" integer DEFAULT 2 NOT NULL,
	"max_players" integer DEFAULT 4 NOT NULL,
	"wager" bigint DEFAULT 0 NOT NULL,
	"player_user_ids" jsonb DEFAULT '[]'::jsonb NOT NULL,
	"spectator_user_ids" jsonb DEFAULT '[]'::jsonb NOT NULL,
	"game_state" jsonb,
	"winner_user_id" uuid,
	"winner_team" varchar(8),
	"daily_date_key" varchar(16),
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	"finished_at" timestamp with time zone
);
--> statement-breakpoint
CREATE TABLE "word_battle_stats" (
	"user_id" uuid PRIMARY KEY NOT NULL,
	"elo" integer DEFAULT 1200 NOT NULL,
	"xp" integer DEFAULT 0 NOT NULL,
	"wins" integer DEFAULT 0 NOT NULL,
	"losses" integer DEFAULT 0 NOT NULL,
	"matches_played" integer DEFAULT 0 NOT NULL,
	"words_solved" integer DEFAULT 0 NOT NULL,
	"first_attempt_solves" integer DEFAULT 0 NOT NULL,
	"total_score" integer DEFAULT 0 NOT NULL,
	"weekly_score" integer DEFAULT 0 NOT NULL,
	"weekly_reset_key" varchar(16) DEFAULT '' NOT NULL,
	"win_streak" integer DEFAULT 0 NOT NULL,
	"best_streak" integer DEFAULT 0 NOT NULL,
	"best_survival_streak" integer DEFAULT 0 NOT NULL,
	"fastest_solve_ms" integer,
	"languages_won" jsonb DEFAULT '[]'::jsonb NOT NULL,
	"achievements" jsonb DEFAULT '[]'::jsonb NOT NULL,
	"daily_solved_dates" jsonb DEFAULT '[]'::jsonb NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "word_battle_matches" ADD CONSTRAINT "word_battle_matches_host_user_id_users_id_fk" FOREIGN KEY ("host_user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "word_battle_matches" ADD CONSTRAINT "word_battle_matches_winner_user_id_users_id_fk" FOREIGN KEY ("winner_user_id") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "word_battle_stats" ADD CONSTRAINT "word_battle_stats_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "word_battle_matches_room_code_uidx" ON "word_battle_matches" USING btree ("room_code");--> statement-breakpoint
CREATE INDEX "word_battle_matches_host_idx" ON "word_battle_matches" USING btree ("host_user_id","status");--> statement-breakpoint
CREATE INDEX "word_battle_matches_public_idx" ON "word_battle_matches" USING btree ("is_public","status","updated_at");--> statement-breakpoint
CREATE INDEX "word_battle_matches_daily_idx" ON "word_battle_matches" USING btree ("mode","daily_date_key","language");--> statement-breakpoint
CREATE INDEX "word_battle_stats_elo_idx" ON "word_battle_stats" USING btree ("elo");--> statement-breakpoint
CREATE INDEX "word_battle_stats_weekly_idx" ON "word_battle_stats" USING btree ("weekly_reset_key","weekly_score");