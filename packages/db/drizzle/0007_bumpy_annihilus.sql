ALTER TABLE "durak_matches" ALTER COLUMN "p2_user_id" DROP NOT NULL;--> statement-breakpoint
ALTER TABLE "durak_matches" ADD COLUMN "is_bot_match" boolean DEFAULT false NOT NULL;--> statement-breakpoint
ALTER TABLE "durak_matches" ADD COLUMN "bot_profile" varchar(16);