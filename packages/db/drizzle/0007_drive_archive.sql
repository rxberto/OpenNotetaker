ALTER TABLE "recordings" ADD COLUMN "archived_at" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "user_settings" ADD COLUMN "archive_to_drive" boolean DEFAULT false NOT NULL;