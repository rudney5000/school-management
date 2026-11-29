DROP INDEX "idx_enrollment_unique";--> statement-breakpoint
ALTER TABLE "enrollments" ADD COLUMN "archived_at" timestamp;--> statement-breakpoint
CREATE UNIQUE INDEX "idx_enrollment_unique" ON "enrollments" USING btree ("student_id","class_id") WHERE "enrollments"."archived_at" IS NULL;