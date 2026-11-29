CREATE TABLE "sync_outbox" (
	"seq" bigserial PRIMARY KEY NOT NULL,
	"table_name" varchar(64) NOT NULL,
	"row_id" uuid NOT NULL,
	"op" varchar(10) NOT NULL,
	"row" jsonb NOT NULL,
	"version" integer NOT NULL,
	"created_at" timestamp DEFAULT now() NOT NULL,
	"sent_at" timestamp
);
--> statement-breakpoint
CREATE TABLE "sync_settings" (
	"key" varchar(64) PRIMARY KEY NOT NULL,
	"value" varchar(255) NOT NULL
);
--> statement-breakpoint
ALTER TABLE "grades" ADD COLUMN "version" integer DEFAULT 1 NOT NULL;--> statement-breakpoint
ALTER TABLE "student_attendances" ADD COLUMN "version" integer DEFAULT 1 NOT NULL;