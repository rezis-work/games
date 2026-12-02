ALTER TABLE "backgammon_matches" ALTER COLUMN "black_user_id" DROP NOT NULL;--> statement-breakpoint
ALTER TABLE "backgammon_matches" ADD COLUMN "is_bot_match" boolean DEFAULT false NOT NULL;--> statement-breakpoint
ALTER TABLE "backgammon_matches" ADD COLUMN "bot_profile" varchar(16);