CREATE TYPE "public"."enrollment_outcome" AS ENUM('promoted', 'repeated', 'graduated', 'left');--> statement-breakpoint
ALTER TABLE "enrollments" ADD COLUMN "outcome" "enrollment_outcome";