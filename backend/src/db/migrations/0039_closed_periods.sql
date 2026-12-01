CREATE TABLE "academic_period_events" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"sub_school_id" uuid NOT NULL,
	"academic_period_id" uuid NOT NULL,
	"period_name" varchar(100) NOT NULL,
	"action" varchar(10) NOT NULL,
	"reason" text,
	"actor_id" uuid,
	"actor_name" varchar(255),
	"created_at" timestamp DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "academic_periods" ADD COLUMN "closed_at" timestamp;--> statement-breakpoint
ALTER TABLE "academic_periods" ADD COLUMN "closed_by" uuid;--> statement-breakpoint
ALTER TABLE "data_history" ADD COLUMN "reason" text;--> statement-breakpoint
CREATE INDEX "idx_academic_period_events_period" ON "academic_period_events" USING btree ("academic_period_id","created_at");