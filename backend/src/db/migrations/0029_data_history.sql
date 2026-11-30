CREATE TABLE "data_history" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"sub_school_id" uuid NOT NULL,
	"table_name" varchar(64) NOT NULL,
	"row_id" uuid NOT NULL,
	"action" varchar(10) NOT NULL,
	"subject" jsonb NOT NULL,
	"before" jsonb,
	"after" jsonb,
	"actor_id" uuid,
	"actor_name" varchar(255),
	"actor_role" varchar(20),
	"change_request_id" uuid,
	"approved_by_name" varchar(255),
	"created_at" timestamp DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE INDEX "idx_data_history_campus" ON "data_history" USING btree ("sub_school_id","created_at");