CREATE TYPE "public"."change_request_status" AS ENUM('pending', 'applied', 'conflict', 'rejected');--> statement-breakpoint
CREATE TABLE "sync_journal" (
	"seq" bigserial PRIMARY KEY NOT NULL,
	"server_id" uuid NOT NULL,
	"table_name" varchar(64) NOT NULL,
	"row" jsonb NOT NULL,
	"created_at" timestamp DEFAULT now() NOT NULL,
	"delivered_at" timestamp
);
--> statement-breakpoint
CREATE TABLE "change_requests" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"sub_school_id" uuid NOT NULL,
	"table_name" varchar(64) NOT NULL,
	"row_id" uuid NOT NULL,
	"changes" jsonb NOT NULL,
	"base_version" integer NOT NULL,
	"reason" text NOT NULL,
	"status" "change_request_status" DEFAULT 'pending' NOT NULL,
	"requested_by" uuid NOT NULL,
	"requested_by_name" varchar(255) NOT NULL,
	"created_at" timestamp DEFAULT now() NOT NULL,
	"decided_by" uuid,
	"decided_by_name" varchar(255),
	"decided_at" timestamp,
	"decision_note" text
);
--> statement-breakpoint
ALTER TABLE "sync_journal" ADD CONSTRAINT "sync_journal_server_id_school_servers_id_fk" FOREIGN KEY ("server_id") REFERENCES "public"."school_servers"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "change_requests" ADD CONSTRAINT "change_requests_sub_school_id_sub_schools_id_fk" FOREIGN KEY ("sub_school_id") REFERENCES "public"."sub_schools"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "idx_sync_journal_pending" ON "sync_journal" USING btree ("server_id","delivered_at","seq");--> statement-breakpoint
CREATE INDEX "idx_change_requests_campus" ON "change_requests" USING btree ("sub_school_id","status");