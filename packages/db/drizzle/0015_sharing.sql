CREATE TYPE "public"."share_access" AS ENUM('restricted', 'anyone');--> statement-breakpoint
CREATE TABLE "recording_share_people" (
	"share_id" uuid NOT NULL,
	"email" text NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "recording_share_people_share_id_email_pk" PRIMARY KEY("share_id","email")
);
--> statement-breakpoint
CREATE TABLE "recording_share_views" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"share_id" uuid NOT NULL,
	"email" text,
	"visitor_id" text NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "recording_shares" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"recording_id" uuid NOT NULL,
	"user_id" uuid NOT NULL,
	"link_nonce" text NOT NULL,
	"token_hash" text NOT NULL,
	"access" "share_access" DEFAULT 'restricted' NOT NULL,
	"parts" jsonb NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "recording_shares_recordingId_unique" UNIQUE("recording_id"),
	CONSTRAINT "recording_shares_tokenHash_unique" UNIQUE("token_hash")
);
--> statement-breakpoint
ALTER TABLE "recording_share_people" ADD CONSTRAINT "recording_share_people_share_id_recording_shares_id_fk" FOREIGN KEY ("share_id") REFERENCES "public"."recording_shares"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "recording_share_views" ADD CONSTRAINT "recording_share_views_share_id_recording_shares_id_fk" FOREIGN KEY ("share_id") REFERENCES "public"."recording_shares"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "recording_shares" ADD CONSTRAINT "recording_shares_recording_id_recordings_id_fk" FOREIGN KEY ("recording_id") REFERENCES "public"."recordings"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "recording_shares" ADD CONSTRAINT "recording_shares_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "recording_share_people_email_index" ON "recording_share_people" USING btree ("email");--> statement-breakpoint
CREATE INDEX "recording_share_views_share_id_created_at_index" ON "recording_share_views" USING btree ("share_id","created_at" DESC NULLS LAST);