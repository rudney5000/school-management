CREATE TYPE "public"."fee_audience" AS ENUM('ALL', 'NEW', 'RETURNING');--> statement-breakpoint
ALTER TABLE "class_fees" ADD COLUMN "audience" "fee_audience" DEFAULT 'ALL' NOT NULL;