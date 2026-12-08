CREATE TABLE "checkers_matches" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"room_code" varchar(8) NOT NULL,
	"red_user_id" uuid NOT NULL,
	"white_user_id" uuid,
	"is_public" boolean DEFAULT true NOT NULL,
	"is_bot_match" boolean DEFAULT false NOT NULL,
	"bot_difficulty" varchar(16),
	"status" varchar(24) DEFAULT 'lobby' NOT NULL,
	"rule_set" varchar(16) DEFAULT 'american' NOT NULL,
	"mode" varchar(24) DEFAULT 'classic' NOT NULL,
	"board_size" integer DEFAULT 8 NOT NULL,
	"is_ranked" boolean DEFAULT false NOT NULL,
	"time_control" varchar(16) DEFAULT 'rapid' NOT NULL,
	"initial_time_ms" integer DEFAULT 300000 NOT NULL,
	"spectator_user_ids" jsonb DEFAULT '[]'::jsonb NOT NULL,
	"game_state" jsonb,
	"tournament_state" jsonb,
	"winner_user_id" uuid,
	"winner_color" varchar(8),
	"win_reason" varchar(96),
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	"finished_at" timestamp with time zone
);
--> statement-breakpoint
CREATE TABLE "checkers_stats" (
	"user_id" uuid PRIMARY KEY NOT NULL,
	"elo" integer DEFAULT 1200 NOT NULL,
	"wins" integer DEFAULT 0 NOT NULL,
	"losses" integer DEFAULT 0 NOT NULL,
	"draws" integer DEFAULT 0 NOT NULL,
	"matches_played" integer DEFAULT 0 NOT NULL,
	"pieces_captured" integer DEFAULT 0 NOT NULL,
	"kings_crowned" integer DEFAULT 0 NOT NULL,
	"multi_captures" integer DEFAULT 0 NOT NULL,
	"weekly_points" integer DEFAULT 0 NOT NULL,
	"weekly_reset_key" varchar(16) DEFAULT '' NOT NULL,
	"win_streak" integer DEFAULT 0 NOT NULL,
	"best_streak" integer DEFAULT 0 NOT NULL,
	"tournaments_won" integer DEFAULT 0 NOT NULL,
	"puzzles_solved" jsonb DEFAULT '[]'::jsonb NOT NULL,
	"daily_puzzles_solved" jsonb DEFAULT '[]'::jsonb NOT NULL,
	"achievements" jsonb DEFAULT '[]'::jsonb NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "checkers_matches" ADD CONSTRAINT "checkers_matches_red_user_id_users_id_fk" FOREIGN KEY ("red_user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "checkers_matches" ADD CONSTRAINT "checkers_matches_white_user_id_users_id_fk" FOREIGN KEY ("white_user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "checkers_matches" ADD CONSTRAINT "checkers_matches_winner_user_id_users_id_fk" FOREIGN KEY ("winner_user_id") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "checkers_stats" ADD CONSTRAINT "checkers_stats_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "checkers_matches_room_code_uidx" ON "checkers_matches" USING btree ("room_code");--> statement-breakpoint
CREATE INDEX "checkers_matches_red_idx" ON "checkers_matches" USING btree ("red_user_id","status");--> statement-breakpoint
CREATE INDEX "checkers_matches_white_idx" ON "checkers_matches" USING btree ("white_user_id","status");--> statement-breakpoint
CREATE INDEX "checkers_matches_public_idx" ON "checkers_matches" USING btree ("is_public","status","updated_at");--> statement-breakpoint
CREATE INDEX "checkers_stats_elo_idx" ON "checkers_stats" USING btree ("elo");--> statement-breakpoint
CREATE INDEX "checkers_stats_weekly_idx" ON "checkers_stats" USING btree ("weekly_reset_key","weekly_points");