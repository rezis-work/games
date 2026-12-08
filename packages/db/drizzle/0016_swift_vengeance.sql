CREATE TABLE "feud_matches" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"host_user_id" uuid NOT NULL,
	"p2_user_id" uuid,
	"is_bot_match" boolean DEFAULT false NOT NULL,
	"bot_profile" varchar(16),
	"status" varchar(24) DEFAULT 'lobby' NOT NULL,
	"mode" varchar(16) DEFAULT 'classic_4' NOT NULL,
	"team1_name" varchar(32) DEFAULT 'Team Blue' NOT NULL,
	"team2_name" varchar(32) DEFAULT 'Team Gold' NOT NULL,
	"team1_user_ids" jsonb DEFAULT '[]'::jsonb NOT NULL,
	"team2_user_ids" jsonb DEFAULT '[]'::jsonb NOT NULL,
	"wager" bigint DEFAULT 5000 NOT NULL,
	"proposed_by_user_id" uuid NOT NULL,
	"p1_ready" boolean DEFAULT false NOT NULL,
	"p2_ready" boolean DEFAULT false NOT NULL,
	"p1_rematch" boolean DEFAULT false NOT NULL,
	"p2_rematch" boolean DEFAULT false NOT NULL,
	"team1_series_score" integer DEFAULT 0 NOT NULL,
	"team2_series_score" integer DEFAULT 0 NOT NULL,
	"games_played" integer DEFAULT 0 NOT NULL,
	"game_state" jsonb,
	"winner_team" varchar(8),
	"winner_user_id" uuid,
	"win_reason" varchar(32),
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	"finished_at" timestamp with time zone
);
--> statement-breakpoint
CREATE TABLE "feud_stats" (
	"user_id" uuid PRIMARY KEY NOT NULL,
	"elo" integer DEFAULT 1200 NOT NULL,
	"wins" integer DEFAULT 0 NOT NULL,
	"losses" integer DEFAULT 0 NOT NULL,
	"fast_money_wins" integer DEFAULT 0 NOT NULL,
	"total_points" integer DEFAULT 0 NOT NULL,
	"win_streak" integer DEFAULT 0 NOT NULL,
	"best_streak" integer DEFAULT 0 NOT NULL,
	"net_profit" bigint DEFAULT 0 NOT NULL,
	"total_wagered" bigint DEFAULT 0 NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "feud_matches" ADD CONSTRAINT "feud_matches_host_user_id_users_id_fk" FOREIGN KEY ("host_user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "feud_matches" ADD CONSTRAINT "feud_matches_p2_user_id_users_id_fk" FOREIGN KEY ("p2_user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "feud_matches" ADD CONSTRAINT "feud_matches_proposed_by_user_id_users_id_fk" FOREIGN KEY ("proposed_by_user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "feud_matches" ADD CONSTRAINT "feud_matches_winner_user_id_users_id_fk" FOREIGN KEY ("winner_user_id") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "feud_stats" ADD CONSTRAINT "feud_stats_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "feud_matches_host_idx" ON "feud_matches" USING btree ("host_user_id","status");--> statement-breakpoint
CREATE INDEX "feud_matches_p2_idx" ON "feud_matches" USING btree ("p2_user_id","status");--> statement-breakpoint
CREATE INDEX "feud_matches_updated_idx" ON "feud_matches" USING btree ("updated_at");--> statement-breakpoint
CREATE INDEX "feud_stats_elo_idx" ON "feud_stats" USING btree ("elo");