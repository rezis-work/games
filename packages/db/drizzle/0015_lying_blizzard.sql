ALTER TABLE "sports_events" ADD COLUMN "espn_event_id" varchar(32);--> statement-breakpoint
ALTER TABLE "sports_events" ADD COLUMN "espn_league_slug" varchar(48);--> statement-breakpoint
ALTER TABLE "sports_events" ADD COLUMN "live_clock" varchar(24);--> statement-breakpoint
ALTER TABLE "sports_events" ADD CONSTRAINT "sports_events_espn_event_id_unique" UNIQUE("espn_event_id");