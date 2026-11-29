CREATE TABLE "transcript_chunks" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"recording_id" uuid NOT NULL,
	"provider" text NOT NULL,
	"model" text NOT NULL,
	"start_s" real NOT NULL,
	"duration_s" real NOT NULL,
	"language" text,
	"segments" jsonb NOT NULL,
	"cost_eur" numeric(12, 6) NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "ai_settings" ADD COLUMN "transcription_mode" text DEFAULT 'single' NOT NULL;--> statement-breakpoint
ALTER TABLE "transcripts" ADD COLUMN "route" text;--> statement-breakpoint
ALTER TABLE "transcript_chunks" ADD CONSTRAINT "transcript_chunks_recording_id_recordings_id_fk" FOREIGN KEY ("recording_id") REFERENCES "public"."recordings"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "transcript_chunks_recording_id_provider_model_start_s_duration_s_index" ON "transcript_chunks" USING btree ("recording_id","provider","model","start_s","duration_s");