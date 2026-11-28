ALTER TABLE "transcripts" drop column "search";--> statement-breakpoint
ALTER TABLE "transcripts" ADD COLUMN "search" "tsvector" GENERATED ALWAYS AS (to_tsvector('spanish', coalesce("text", ''))) STORED;--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "transcripts_search_index" ON "transcripts" USING gin ("search");
