-- Every table of a campus's own data goes to the cloud (ADR-011, family 1),
-- not only grades and attendance: a grade points to its exam, its class, its
-- course, and the cloud must have them too.

-- Now generic: a table may have no `version` (it then counts as 1) and no
-- single `id` (parent_students is keyed by its two columns: row_id is null and
-- the row itself carries the key).
CREATE OR REPLACE FUNCTION ecolinga_sync_record() RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE
  changed jsonb;
BEGIN
  IF NOT EXISTS (SELECT 1 FROM sync_settings WHERE key = 'outbox' AND value = 'on') THEN
    RETURN NULL;
  END IF;

  IF TG_OP = 'DELETE' THEN
    changed := to_jsonb(OLD);
  ELSE
    changed := to_jsonb(NEW);
  END IF;

  INSERT INTO sync_outbox (table_name, row_id, op, row, version)
  VALUES (
    TG_TABLE_NAME,
    (changed->>'id')::uuid,
    CASE WHEN TG_OP = 'DELETE' THEN 'delete' ELSE 'upsert' END,
    changed,
    COALESCE((changed->>'version')::int, 1)
  );
  RETURN NULL;
END;
$$;
--> statement-breakpoint
CREATE TRIGGER workers_sync AFTER INSERT OR UPDATE OR DELETE ON workers
  FOR EACH ROW EXECUTE FUNCTION ecolinga_sync_record();
--> statement-breakpoint
CREATE TRIGGER teachers_sync AFTER INSERT OR UPDATE OR DELETE ON teachers
  FOR EACH ROW EXECUTE FUNCTION ecolinga_sync_record();
--> statement-breakpoint
CREATE TRIGGER teacher_schools_sync AFTER INSERT OR UPDATE OR DELETE ON teacher_schools
  FOR EACH ROW EXECUTE FUNCTION ecolinga_sync_record();
--> statement-breakpoint
CREATE TRIGGER parents_sync AFTER INSERT OR UPDATE OR DELETE ON parents
  FOR EACH ROW EXECUTE FUNCTION ecolinga_sync_record();
--> statement-breakpoint
CREATE TRIGGER students_sync AFTER INSERT OR UPDATE OR DELETE ON students
  FOR EACH ROW EXECUTE FUNCTION ecolinga_sync_record();
--> statement-breakpoint
CREATE TRIGGER parent_students_sync AFTER INSERT OR UPDATE OR DELETE ON parent_students
  FOR EACH ROW EXECUTE FUNCTION ecolinga_sync_record();
--> statement-breakpoint
CREATE TRIGGER users_sync AFTER INSERT OR UPDATE OR DELETE ON users
  FOR EACH ROW EXECUTE FUNCTION ecolinga_sync_record();
--> statement-breakpoint
CREATE TRIGGER user_identifiers_sync AFTER INSERT OR UPDATE OR DELETE ON user_identifiers
  FOR EACH ROW EXECUTE FUNCTION ecolinga_sync_record();
--> statement-breakpoint
CREATE TRIGGER academic_periods_sync AFTER INSERT OR UPDATE OR DELETE ON academic_periods
  FOR EACH ROW EXECUTE FUNCTION ecolinga_sync_record();
--> statement-breakpoint
CREATE TRIGGER courses_sync AFTER INSERT OR UPDATE OR DELETE ON courses
  FOR EACH ROW EXECUTE FUNCTION ecolinga_sync_record();
--> statement-breakpoint
CREATE TRIGGER classes_sync AFTER INSERT OR UPDATE OR DELETE ON classes
  FOR EACH ROW EXECUTE FUNCTION ecolinga_sync_record();
--> statement-breakpoint
CREATE TRIGGER class_courses_sync AFTER INSERT OR UPDATE OR DELETE ON class_courses
  FOR EACH ROW EXECUTE FUNCTION ecolinga_sync_record();
--> statement-breakpoint
CREATE TRIGGER enrollments_sync AFTER INSERT OR UPDATE OR DELETE ON enrollments
  FOR EACH ROW EXECUTE FUNCTION ecolinga_sync_record();
--> statement-breakpoint
CREATE TRIGGER schedules_sync AFTER INSERT OR UPDATE OR DELETE ON schedules
  FOR EACH ROW EXECUTE FUNCTION ecolinga_sync_record();
--> statement-breakpoint
CREATE TRIGGER events_sync AFTER INSERT OR UPDATE OR DELETE ON events
  FOR EACH ROW EXECUTE FUNCTION ecolinga_sync_record();
--> statement-breakpoint
CREATE TRIGGER exams_sync AFTER INSERT OR UPDATE OR DELETE ON exams
  FOR EACH ROW EXECUTE FUNCTION ecolinga_sync_record();
--> statement-breakpoint
CREATE TRIGGER exam_results_sync AFTER INSERT OR UPDATE OR DELETE ON exam_results
  FOR EACH ROW EXECUTE FUNCTION ecolinga_sync_record();
--> statement-breakpoint
CREATE TRIGGER teacher_attendances_sync AFTER INSERT OR UPDATE OR DELETE ON teacher_attendances
  FOR EACH ROW EXECUTE FUNCTION ecolinga_sync_record();
