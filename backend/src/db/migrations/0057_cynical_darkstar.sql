-- An enrollment belongs to a school year: a class lasts from year to year, its students do not.
-- Written by hand from what drizzle-kit generated: the column is added empty, filled from each
-- row's own date, and only then made NOT NULL, which a database that already holds
-- enrollments needs.
DROP INDEX "idx_enrollment_unique";--> statement-breakpoint
ALTER TABLE "enrollments" ADD COLUMN "school_year" varchar(9);--> statement-breakpoint
-- The year of a date, as schoolYearOf does in the code: a year starts in August, so September 2025
-- and March 2026 are both in 2025-2026. Done as the sync does when it applies a change: the guard
-- that keeps the cloud out of a campus with its own server lets it through, and the row's version
-- is not raised, since every server computes the same year from the same date.
DO $$
BEGIN
  PERFORM set_config('ecolinga.applying_sync', 'on', true);
  UPDATE "enrollments" AS e
  SET "school_year" = y."first_year"::text || '-' || (y."first_year" + 1)::text
  FROM (
    SELECT
      "id",
      EXTRACT(YEAR FROM "enrollment_date")::int
        - CASE WHEN EXTRACT(MONTH FROM "enrollment_date") >= 8 THEN 0 ELSE 1 END AS "first_year"
    FROM "enrollments"
  ) AS y
  WHERE y."id" = e."id";
  PERFORM set_config('ecolinga.applying_sync', 'off', true);
END
$$;--> statement-breakpoint
ALTER TABLE "enrollments" ALTER COLUMN "school_year" SET NOT NULL;--> statement-breakpoint
CREATE UNIQUE INDEX "idx_enrollment_unique" ON "enrollments" USING btree ("student_id","class_id","school_year") WHERE "enrollments"."archived_at" IS NULL;
