CREATE TYPE "public"."stt_attempt_status" AS ENUM('started', 'ok', 'rejected', 'lost');--> statement-breakpoint
CREATE TABLE "stt_attempts" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"recording_id" uuid,
	"user_id" uuid NOT NULL,
	"provider" text NOT NULL,
	"model" text NOT NULL,
	"start_s" real NOT NULL,
	"duration_s" real NOT NULL,
	"status" "stt_attempt_status" DEFAULT 'started' NOT NULL,
	"estimated_cost_eur" numeric(12, 6) NOT NULL,
	"error" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"finished_at" timestamp with time zone
);
--> statement-breakpoint
CREATE TABLE "stt_locks" (
	"recording_id" uuid PRIMARY KEY NOT NULL,
	"holder" text NOT NULL,
	"expires_at" timestamp with time zone NOT NULL
);
--> statement-breakpoint
ALTER TABLE "stt_attempts" ADD CONSTRAINT "stt_attempts_recording_id_recordings_id_fk" FOREIGN KEY ("recording_id") REFERENCES "public"."recordings"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "stt_attempts" ADD CONSTRAINT "stt_attempts_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "stt_locks" ADD CONSTRAINT "stt_locks_recording_id_recordings_id_fk" FOREIGN KEY ("recording_id") REFERENCES "public"."recordings"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "stt_attempts_recording_id_provider_model_start_s_duration_s_index" ON "stt_attempts" USING btree ("recording_id","provider","model","start_s","duration_s");--> statement-breakpoint
CREATE INDEX "stt_attempts_created_at_index" ON "stt_attempts" USING btree ("created_at" DESC NULLS LAST);