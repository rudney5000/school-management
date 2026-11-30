DROP INDEX "unique_grade_idx";--> statement-breakpoint
-- Grades entered again in a batch, without an exam, were added next to the
-- first one instead of correcting it: the old index let two NULL exam_ids
-- through. Keep the latest of each such group, the one the teacher meant;
-- the new constraint below could not be created over the duplicates.
-- PARTITION BY puts NULL exam_ids in the same group.
DELETE FROM "grades" g
USING (
  SELECT id, row_number() OVER (
    PARTITION BY student_id, course_id, academic_period_id, exam_id, grade_type
    ORDER BY updated_at DESC, created_at DESC, id DESC
  ) AS rank
  FROM "grades"
) ranked
WHERE g.id = ranked.id AND ranked.rank > 1;--> statement-breakpoint
ALTER TABLE "grades" ADD CONSTRAINT "unique_grade_idx" UNIQUE NULLS NOT DISTINCT("student_id","course_id","academic_period_id","exam_id","grade_type");
