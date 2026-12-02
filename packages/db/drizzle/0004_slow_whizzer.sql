CREATE TABLE "joker_matches" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"host_user_id" uuid NOT NULL,
	"status" varchar(24) DEFAULT 'lobby' NOT NULL,
	"variant" varchar(16) DEFAULT 'standard' NOT NULL,
	"khishti_mode" varchar(16) DEFAULT 'fixed' NOT NULL,
	"wager" bigint DEFAULT 5000 NOT NULL,
	"proposed_by_user_id" uuid NOT NULL,
	"seat0_user_id" uuid NOT NULL,
	"seat1_user_id" uuid,
	"seat2_user_id" uuid,
	"seat3_user_id" uuid,
	"seat0_type" varchar(12) DEFAULT 'human' NOT NULL,
	"seat1_type" varchar(12) DEFAULT 'open' NOT NULL,
	"seat2_type" varchar(12) DEFAULT 'open' NOT NULL,
	"seat3_type" varchar(12) DEFAULT 'open' NOT NULL,
	"seat0_ready" boolean DEFAULT false NOT NULL,
	"seat1_ready" boolean DEFAULT false NOT NULL,
	"seat2_ready" boolean DEFAULT false NOT NULL,
	"seat3_ready" boolean DEFAULT false NOT NULL,
	"seat0_rematch" boolean DEFAULT false NOT NULL,
	"seat1_rematch" boolean DEFAULT false NOT NULL,
	"seat2_rematch" boolean DEFAULT false NOT NULL,
	"seat3_rematch" boolean DEFAULT false NOT NULL,
	"seat0_series_wins" integer DEFAULT 0 NOT NULL,
	"seat1_series_wins" integer DEFAULT 0 NOT NULL,
	"seat2_series_wins" integer DEFAULT 0 NOT NULL,
	"seat3_series_wins" integer DEFAULT 0 NOT NULL,
	"games_played" integer DEFAULT 0 NOT NULL,
	"escrow_pot" bigint DEFAULT 0 NOT NULL,
	"escrowed_user_ids" jsonb DEFAULT '[]'::jsonb NOT NULL,
	"game_state" jsonb,
	"winner_seat" integer,
	"winner_user_id" uuid,
	"win_reason" varchar(24),
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	"finished_at" timestamp with time zone
);
--> statement-breakpoint
CREATE TABLE "joker_stats" (
	"user_id" uuid PRIMARY KEY NOT NULL,
	"elo" integer DEFAULT 1200 NOT NULL,
	"wins" integer DEFAULT 0 NOT NULL,
	"losses" integer DEFAULT 0 NOT NULL,
	"games_played" integer DEFAULT 0 NOT NULL,
	"premiums_earned" integer DEFAULT 0 NOT NULL,
	"highest_score" integer DEFAULT 0 NOT NULL,
	"win_streak" integer DEFAULT 0 NOT NULL,
	"best_streak" integer DEFAULT 0 NOT NULL,
	"net_profit" bigint DEFAULT 0 NOT NULL,
	"total_wagered" bigint DEFAULT 0 NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "joker_matches" ADD CONSTRAINT "joker_matches_host_user_id_users_id_fk" FOREIGN KEY ("host_user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "joker_matches" ADD CONSTRAINT "joker_matches_proposed_by_user_id_users_id_fk" FOREIGN KEY ("proposed_by_user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "joker_matches" ADD CONSTRAINT "joker_matches_seat0_user_id_users_id_fk" FOREIGN KEY ("seat0_user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "joker_matches" ADD CONSTRAINT "joker_matches_seat1_user_id_users_id_fk" FOREIGN KEY ("seat1_user_id") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "joker_matches" ADD CONSTRAINT "joker_matches_seat2_user_id_users_id_fk" FOREIGN KEY ("seat2_user_id") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "joker_matches" ADD CONSTRAINT "joker_matches_seat3_user_id_users_id_fk" FOREIGN KEY ("seat3_user_id") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "joker_matches" ADD CONSTRAINT "joker_matches_winner_user_id_users_id_fk" FOREIGN KEY ("winner_user_id") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "joker_stats" ADD CONSTRAINT "joker_stats_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "joker_matches_s0_idx" ON "joker_matches" USING btree ("seat0_user_id","status");--> statement-breakpoint
CREATE INDEX "joker_matches_s1_idx" ON "joker_matches" USING btree ("seat1_user_id","status");--> statement-breakpoint
CREATE INDEX "joker_matches_s2_idx" ON "joker_matches" USING btree ("seat2_user_id","status");--> statement-breakpoint
CREATE INDEX "joker_matches_s3_idx" ON "joker_matches" USING btree ("seat3_user_id","status");--> statement-breakpoint
CREATE INDEX "joker_matches_updated_idx" ON "joker_matches" USING btree ("updated_at");--> statement-breakpoint
CREATE INDEX "joker_stats_elo_idx" ON "joker_stats" USING btree ("elo");