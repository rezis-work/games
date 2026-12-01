CREATE TABLE "durak_matches" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"p1_user_id" uuid NOT NULL,
	"p2_user_id" uuid NOT NULL,
	"status" varchar(24) DEFAULT 'pending_invite' NOT NULL,
	"variant" varchar(16) DEFAULT 'podkidnoy' NOT NULL,
	"wager" bigint DEFAULT 5000 NOT NULL,
	"proposed_by_user_id" uuid NOT NULL,
	"p1_ready" boolean DEFAULT false NOT NULL,
	"p2_ready" boolean DEFAULT false NOT NULL,
	"p1_rematch" boolean DEFAULT false NOT NULL,
	"p2_rematch" boolean DEFAULT false NOT NULL,
	"p1_score" integer DEFAULT 0 NOT NULL,
	"p2_score" integer DEFAULT 0 NOT NULL,
	"draws" integer DEFAULT 0 NOT NULL,
	"games_played" integer DEFAULT 0 NOT NULL,
	"game_state" jsonb,
	"winner_user_id" uuid,
	"win_reason" varchar(16),
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	"finished_at" timestamp with time zone
);
--> statement-breakpoint
CREATE TABLE "durak_stats" (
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
ALTER TABLE "durak_matches" ADD CONSTRAINT "durak_matches_p1_user_id_users_id_fk" FOREIGN KEY ("p1_user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "durak_matches" ADD CONSTRAINT "durak_matches_p2_user_id_users_id_fk" FOREIGN KEY ("p2_user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "durak_matches" ADD CONSTRAINT "durak_matches_proposed_by_user_id_users_id_fk" FOREIGN KEY ("proposed_by_user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "durak_matches" ADD CONSTRAINT "durak_matches_winner_user_id_users_id_fk" FOREIGN KEY ("winner_user_id") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "durak_stats" ADD CONSTRAINT "durak_stats_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "durak_matches_p1_idx" ON "durak_matches" USING btree ("p1_user_id","status");--> statement-breakpoint
CREATE INDEX "durak_matches_p2_idx" ON "durak_matches" USING btree ("p2_user_id","status");--> statement-breakpoint
CREATE INDEX "durak_matches_updated_idx" ON "durak_matches" USING btree ("updated_at");--> statement-breakpoint
CREATE INDEX "durak_stats_elo_idx" ON "durak_stats" USING btree ("elo");