CREATE TABLE "sports_ai_playbook" (
	"key" varchar(32) PRIMARY KEY NOT NULL,
	"version" integer DEFAULT 1 NOT NULL,
	"matches_reviewed" integer DEFAULT 0 NOT NULL,
	"green_picks" integer DEFAULT 0 NOT NULL,
	"red_picks" integer DEFAULT 0 NOT NULL,
	"avg_brier_score" double precision,
	"market_accuracy_json" jsonb DEFAULT '{}'::jsonb NOT NULL,
	"mistake_breakdown_json" jsonb DEFAULT '{}'::jsonb NOT NULL,
	"active_rules_json" jsonb DEFAULT '[]'::jsonb NOT NULL,
	"prompt_directive" text DEFAULT '' NOT NULL,
	"prompt_directive_ka" text DEFAULT '' NOT NULL,
	"last_improved_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "sports_ai_postmortems" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"prediction_id" uuid NOT NULL,
	"event_id" uuid NOT NULL,
	"league_code" varchar(32) DEFAULT 'PL' NOT NULL,
	"status" varchar(24) DEFAULT 'completed' NOT NULL,
	"predicted_outcome" varchar(16),
	"actual_outcome" varchar(16) NOT NULL,
	"outcome_correct" boolean NOT NULL,
	"predicted_score" varchar(16),
	"actual_score" varchar(16) NOT NULL,
	"exact_score_correct" boolean DEFAULT false NOT NULL,
	"recommended_market" varchar(24),
	"recommended_selection" varchar(32),
	"recommended_label" varchar(120),
	"recommended_odds" double precision,
	"pick_result" varchar(16) NOT NULL,
	"user_bets_count" integer DEFAULT 0 NOT NULL,
	"user_bets_won" integer DEFAULT 0 NOT NULL,
	"user_bets_lost" integer DEFAULT 0 NOT NULL,
	"user_stake_total" bigint DEFAULT 0 NOT NULL,
	"user_payout_total" bigint DEFAULT 0 NOT NULL,
	"confidence_at_prediction" integer,
	"brier_score" double precision,
	"mistake_category" varchar(48) DEFAULT 'none' NOT NULL,
	"verdict_summary" text NOT NULL,
	"verdict_summary_ka" text NOT NULL,
	"what_went_right_json" jsonb DEFAULT '[]'::jsonb NOT NULL,
	"what_went_right_ka_json" jsonb DEFAULT '[]'::jsonb NOT NULL,
	"what_went_wrong_json" jsonb DEFAULT '[]'::jsonb NOT NULL,
	"what_went_wrong_ka_json" jsonb DEFAULT '[]'::jsonb NOT NULL,
	"lessons_learned_json" jsonb DEFAULT '[]'::jsonb NOT NULL,
	"calibration_adjustment_json" jsonb,
	"qdrant_indexed_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "sports_ai_postmortems_prediction_id_unique" UNIQUE("prediction_id")
);
--> statement-breakpoint
ALTER TABLE "sports_bet_legs" ADD COLUMN "ai_prediction_id" uuid;--> statement-breakpoint
ALTER TABLE "sports_ai_postmortems" ADD CONSTRAINT "sports_ai_postmortems_prediction_id_sports_ai_predictions_id_fk" FOREIGN KEY ("prediction_id") REFERENCES "public"."sports_ai_predictions"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "sports_ai_postmortems" ADD CONSTRAINT "sports_ai_postmortems_event_id_sports_events_id_fk" FOREIGN KEY ("event_id") REFERENCES "public"."sports_events"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "sports_ai_pm_league_result_idx" ON "sports_ai_postmortems" USING btree ("league_code","pick_result","created_at");--> statement-breakpoint
CREATE INDEX "sports_ai_pm_mistake_idx" ON "sports_ai_postmortems" USING btree ("mistake_category","created_at");--> statement-breakpoint
ALTER TABLE "sports_bet_legs" ADD CONSTRAINT "sports_bet_legs_ai_prediction_id_sports_ai_predictions_id_fk" FOREIGN KEY ("ai_prediction_id") REFERENCES "public"."sports_ai_predictions"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "sports_bet_legs_ai_pred_idx" ON "sports_bet_legs" USING btree ("ai_prediction_id");