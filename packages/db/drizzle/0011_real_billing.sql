CREATE TABLE "billing_days" (
	"provider" text NOT NULL,
	"day" date NOT NULL,
	"amount_usd" numeric(14, 6) NOT NULL,
	"list_amount_usd" numeric(14, 6) NOT NULL,
	"fetched_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "billing_days_provider_day_pk" PRIMARY KEY("provider","day")
);
--> statement-breakpoint
CREATE TABLE "billing_sources" (
	"provider" text PRIMARY KEY NOT NULL,
	"sealed_admin_key" text NOT NULL,
	"hint" text NOT NULL,
	"api_key_id" text,
	"api_key_name" text,
	"last_sync_at" timestamp with time zone,
	"last_sync_ok" boolean,
	"last_error" text,
	"data_refreshed_at" timestamp with time zone,
	"updated_by" uuid,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "fx_rates" (
	"day" date PRIMARY KEY NOT NULL,
	"usd_to_eur" numeric(10, 6) NOT NULL,
	"source" text NOT NULL,
	"fetched_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "billing_sources" ADD CONSTRAINT "billing_sources_updated_by_users_id_fk" FOREIGN KEY ("updated_by") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;