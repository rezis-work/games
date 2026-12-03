CREATE TABLE "sports_bet_legs" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"bet_id" uuid NOT NULL,
	"event_id" uuid NOT NULL,
	"market" varchar(24) NOT NULL,
	"selection" varchar(32) NOT NULL,
	"line" double precision,
	"odds" double precision NOT NULL,
	"status" varchar(16) DEFAULT 'pending' NOT NULL,
	"settled_at" timestamp with time zone
);
--> statement-breakpoint
CREATE TABLE "sports_bets" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"user_id" uuid NOT NULL,
	"ticket_type" varchar(16) NOT NULL,
	"stake" bigint NOT NULL,
	"total_odds" double precision NOT NULL,
	"potential_payout" bigint NOT NULL,
	"payout" bigint DEFAULT 0 NOT NULL,
	"status" varchar(16) DEFAULT 'pending' NOT NULL,
	"legs_count" integer NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"settled_at" timestamp with time zone
);
--> statement-breakpoint
CREATE TABLE "sports_events" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"football_data_id" integer,
	"odds_api_id" varchar(96),
	"league_code" varchar(32) NOT NULL,
	"league_name" varchar(96) NOT NULL,
	"league_emblem" text,
	"odds_sport_key" varchar(64),
	"home_team" varchar(120) NOT NULL,
	"away_team" varchar(120) NOT NULL,
	"home_short_name" varchar(64),
	"away_short_name" varchar(64),
	"home_crest" text,
	"away_crest" text,
	"commence_time" timestamp with time zone NOT NULL,
	"status" varchar(24) DEFAULT 'upcoming' NOT NULL,
	"home_score" integer,
	"away_score" integer,
	"half_time_home" integer,
	"half_time_away" integer,
	"odds_json" jsonb,
	"odds_updated_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "sports_events_football_data_id_unique" UNIQUE("football_data_id"),
	CONSTRAINT "sports_events_odds_api_id_unique" UNIQUE("odds_api_id")
);
--> statement-breakpoint
CREATE TABLE "sports_sync_state" (
	"key" varchar(64) PRIMARY KEY NOT NULL,
	"last_synced_at" timestamp with time zone DEFAULT now() NOT NULL,
	"credits_remaining" integer,
	"credits_used" integer,
	"meta_json" jsonb,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "sports_bet_legs" ADD CONSTRAINT "sports_bet_legs_bet_id_sports_bets_id_fk" FOREIGN KEY ("bet_id") REFERENCES "public"."sports_bets"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "sports_bet_legs" ADD CONSTRAINT "sports_bet_legs_event_id_sports_events_id_fk" FOREIGN KEY ("event_id") REFERENCES "public"."sports_events"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "sports_bets" ADD CONSTRAINT "sports_bets_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "sports_bet_legs_bet_idx" ON "sports_bet_legs" USING btree ("bet_id");--> statement-breakpoint
CREATE INDEX "sports_bet_legs_event_status_idx" ON "sports_bet_legs" USING btree ("event_id","status");--> statement-breakpoint
CREATE INDEX "sports_bets_user_created_idx" ON "sports_bets" USING btree ("user_id","created_at");--> statement-breakpoint
CREATE INDEX "sports_bets_status_created_idx" ON "sports_bets" USING btree ("status","created_at");--> statement-breakpoint
CREATE INDEX "sports_events_league_time_idx" ON "sports_events" USING btree ("league_code","commence_time");--> statement-breakpoint
CREATE INDEX "sports_events_status_time_idx" ON "sports_events" USING btree ("status","commence_time");