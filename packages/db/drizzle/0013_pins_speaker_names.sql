ALTER TABLE "recordings" ADD COLUMN "pinned_at" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "recordings" ADD COLUMN "speaker_names" jsonb DEFAULT '{}'::jsonb NOT NULL;