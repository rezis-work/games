CREATE TABLE "sports_ai_predictions" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"event_id" uuid NOT NULL,
	"league_code" varchar(32) DEFAULT 'PL' NOT NULL,
	"status" varchar(24) DEFAULT 'queued' NOT NULL,
	"stage" varchar(32) DEFAULT 'queued' NOT NULL,
	"progress" integer DEFAULT 0 NOT NULL,
	"model" varchar(64) DEFAULT 'gpt-6-luna' NOT NULL,
	"requested_by_user_id" uuid,
	"recommended_market" varchar(24),
	"recommended_selection" varchar(32),
	"recommended_label" varchar(120),
	"recommended_odds" double precision,
	"predicted_outcome" varchar(16),
	"predicted_home_goals" integer,
	"predicted_away_goals" integer,
	"home_win_prob" integer,
	"draw_prob" integer,
	"away_win_prob" integer,
	"confidence" integer,
	"value_edge_pct" double precision,
	"risk_level" varchar(16),
	"headline" text,
	"analysis_json" jsonb,
	"actual_outcome" varchar(16),
	"outcome_correct" boolean,
	"exact_score_correct" boolean,
	"pick_won" boolean,
	"error_message" text,
	"started_at" timestamp with time zone,
	"completed_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "sports_ai_predictions_event_id_unique" UNIQUE("event_id")
);
--> statement-breakpoint
CREATE TABLE "sports_news_articles" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"url_hash" varchar(64) NOT NULL,
	"source" varchar(48) NOT NULL,
	"league_code" varchar(32) DEFAULT 'PL' NOT NULL,
	"title" text NOT NULL,
	"summary" text NOT NULL,
	"content" text NOT NULL,
	"url" text NOT NULL,
	"image_url" text,
	"category" varchar(24) DEFAULT 'general' NOT NULL,
	"teams_json" jsonb DEFAULT '[]'::jsonb NOT NULL,
	"published_at" timestamp with time zone NOT NULL,
	"qdrant_indexed_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "sports_news_articles_url_hash_unique" UNIQUE("url_hash")
);
--> statement-breakpoint
ALTER TABLE "sports_ai_predictions" ADD CONSTRAINT "sports_ai_predictions_event_id_sports_events_id_fk" FOREIGN KEY ("event_id") REFERENCES "public"."sports_events"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "sports_ai_predictions" ADD CONSTRAINT "sports_ai_predictions_requested_by_user_id_users_id_fk" FOREIGN KEY ("requested_by_user_id") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "sports_ai_pred_league_status_idx" ON "sports_ai_predictions" USING btree ("league_code","status","updated_at");--> statement-breakpoint
CREATE INDEX "sports_ai_pred_status_created_idx" ON "sports_ai_predictions" USING btree ("status","created_at");--> statement-breakpoint
CREATE INDEX "sports_news_league_pub_idx" ON "sports_news_articles" USING btree ("league_code","published_at");--> statement-breakpoint
CREATE INDEX "sports_news_category_pub_idx" ON "sports_news_articles" USING btree ("category","published_at");