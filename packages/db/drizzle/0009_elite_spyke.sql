CREATE TABLE "chess_matches" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"white_user_id" uuid,
	"black_user_id" uuid,
	"is_bot_match" boolean DEFAULT false NOT NULL,
	"bot_profile" varchar(16),
	"status" varchar(16) DEFAULT 'invited' NOT NULL,
	"wager" bigint DEFAULT 5000 NOT NULL,
	"proposed_by_user_id" uuid NOT NULL,
	"white_ready" boolean DEFAULT false NOT NULL,
	"black_ready" boolean DEFAULT false NOT NULL,
	"white_rematch" boolean DEFAULT false NOT NULL,
	"black_rematch" boolean DEFAULT false NOT NULL,
	"white_score" integer DEFAULT 0 NOT NULL,
	"black_score" integer DEFAULT 0 NOT NULL,
	"draws" integer DEFAULT 0 NOT NULL,
	"games_played" integer DEFAULT 0 NOT NULL,
	"board_state" jsonb,
	"winner_user_id" uuid,
	"win_reason" varchar(32),
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	"finished_at" timestamp with time zone
);
--> statement-breakpoint
CREATE TABLE "chess_stats" (
	"user_id" uuid PRIMARY KEY NOT NULL,
	"elo" integer DEFAULT 1200 NOT NULL,
	"wins" integer DEFAULT 0 NOT NULL,
	"losses" integer DEFAULT 0 NOT NULL,
	"draws" integer DEFAULT 0 NOT NULL,
	"win_streak" integer DEFAULT 0 NOT NULL,
	"best_streak" integer DEFAULT 0 NOT NULL,
	"net_profit" bigint DEFAULT 0 NOT NULL,
	"total_wagered" bigint DEFAULT 0 NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "chess_matches" ADD CONSTRAINT "chess_matches_white_user_id_users_id_fk" FOREIGN KEY ("white_user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "chess_matches" ADD CONSTRAINT "chess_matches_black_user_id_users_id_fk" FOREIGN KEY ("black_user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "chess_matches" ADD CONSTRAINT "chess_matches_proposed_by_user_id_users_id_fk" FOREIGN KEY ("proposed_by_user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "chess_matches" ADD CONSTRAINT "chess_matches_winner_user_id_users_id_fk" FOREIGN KEY ("winner_user_id") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "chess_stats" ADD CONSTRAINT "chess_stats_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "chess_matches_white_idx" ON "chess_matches" USING btree ("white_user_id","status");--> statement-breakpoint
CREATE INDEX "chess_matches_black_idx" ON "chess_matches" USING btree ("black_user_id","status");--> statement-breakpoint
CREATE INDEX "chess_matches_updated_idx" ON "chess_matches" USING btree ("updated_at");--> statement-breakpoint
CREATE INDEX "chess_stats_elo_idx" ON "chess_stats" USING btree ("elo");