CREATE TYPE "public"."fee_frequency" AS ENUM('MONTHLY', 'YEARLY');--> statement-breakpoint
ALTER TABLE "payments" ADD COLUMN "fee_month" varchar(7);--> statement-breakpoint
ALTER TABLE "payments" ADD COLUMN "batch_id" uuid;--> statement-breakpoint
ALTER TABLE "class_fees" ADD COLUMN "frequency" "fee_frequency" DEFAULT 'YEARLY' NOT NULL;--> statement-breakpoint
ALTER TABLE "payments" ADD CONSTRAINT "ck_payments_fee_month" CHECK ("payments"."fee_month" IS NULL OR "payments"."fee_month" ~ '^[0-9]{4}-(0[1-9]|1[0-2])$');