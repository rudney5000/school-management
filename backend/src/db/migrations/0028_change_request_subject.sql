-- Requests made before this column have no wording of their record: they get an
-- empty one, so adding it never fails on a database that already holds some.
ALTER TABLE "change_requests" ADD COLUMN "subject" jsonb;--> statement-breakpoint
UPDATE "change_requests" SET "subject" = '{"studentName": "—", "courseName": null}';--> statement-breakpoint
ALTER TABLE "change_requests" ALTER COLUMN "subject" SET NOT NULL;
