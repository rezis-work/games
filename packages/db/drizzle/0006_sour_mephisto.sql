ALTER TABLE "joker_matches" ADD COLUMN "team_mode" varchar(12) DEFAULT 'solo' NOT NULL;--> statement-breakpoint
ALTER TABLE "joker_matches" ADD COLUMN "double_pass_bonus" integer DEFAULT 100 NOT NULL;