-- Where a campus has its own server, the cloud no longer writes its data
-- (ADR-010 D1, D3): the school does, and what the cloud wrote would be
-- overwritten at the school's next send without a word. Grades and attendances
-- are guarded by their services (they have change requests); this guards the
-- rest of the campus's tables, whatever code writes them, as the triggers of the
-- history and of the outbox do.

-- The campuses a row belongs to: one for most tables, several for a teacher
-- (who may work in more than one) and for an account.
CREATE FUNCTION ecolinga_campuses_of(tbl text, r jsonb) RETURNS uuid[]
LANGUAGE plpgsql STABLE AS $$
DECLARE
  found uuid[];
BEGIN
  CASE tbl
    WHEN 'workers', 'parents', 'students', 'academic_periods', 'courses', 'classes',
         'schedules', 'events', 'exams', 'teacher_schools', 'teacher_attendances' THEN
      RETURN ARRAY[(r->>'sub_school_id')::uuid];
    WHEN 'teachers' THEN
      SELECT array_agg(sub_school_id) INTO found
      FROM teacher_schools WHERE teacher_id = (r->>'id')::uuid;
    WHEN 'class_courses' THEN
      SELECT array_agg(sub_school_id) INTO found
      FROM classes WHERE id = (r->>'class_id')::uuid;
    WHEN 'enrollments', 'parent_students' THEN
      SELECT array_agg(sub_school_id) INTO found
      FROM students WHERE id = (r->>'student_id')::uuid;
    WHEN 'exam_results' THEN
      SELECT array_agg(sub_school_id) INTO found
      FROM exams WHERE id = (r->>'exam_id')::uuid;
    WHEN 'users' THEN
      SELECT array_agg(c) INTO found FROM (
        SELECT sub_school_id AS c FROM workers WHERE id = (r->>'worker_id')::uuid
        UNION SELECT sub_school_id FROM students WHERE id = (r->>'student_id')::uuid
        UNION SELECT sub_school_id FROM parents WHERE id = (r->>'parent_id')::uuid
        UNION SELECT sub_school_id FROM teacher_schools WHERE teacher_id = (r->>'teacher_id')::uuid
      ) campuses;
    WHEN 'user_identifiers' THEN
      SELECT array_agg(DISTINCT c) INTO found
      FROM users u, unnest(ecolinga_campuses_of('users', to_jsonb(u))) AS c
      WHERE u.id = (r->>'user_id')::uuid;
    ELSE
      RETURN ARRAY[]::uuid[];
  END CASE;
  RETURN COALESCE(found, ARRAY[]::uuid[]);
END;
$$;
--> statement-breakpoint

CREATE FUNCTION ecolinga_guard_cloud_write() RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE
  campuses uuid[] := ARRAY[]::uuid[];
BEGIN
  -- What a school's server sends is the school's own change; and at the school
  -- itself (its outbox on) everything is allowed.
  IF COALESCE(current_setting('ecolinga.applying_sync', true), '') = 'on'
     OR EXISTS (SELECT 1 FROM sync_settings WHERE key = 'outbox' AND value = 'on') THEN
    RETURN COALESCE(NEW, OLD);
  END IF;

  -- Signing in is the cloud's business: it writes the date of the last login.
  IF TG_TABLE_NAME = 'users' AND TG_OP = 'UPDATE'
     AND (to_jsonb(NEW) - 'last_login_at' - 'updated_at')
       = (to_jsonb(OLD) - 'last_login_at' - 'updated_at') THEN
    RETURN NEW;
  END IF;

  IF TG_OP <> 'INSERT' THEN
    campuses := campuses || ecolinga_campuses_of(TG_TABLE_NAME, to_jsonb(OLD));
  END IF;
  IF TG_OP <> 'DELETE' THEN
    campuses := campuses || ecolinga_campuses_of(TG_TABLE_NAME, to_jsonb(NEW));
  END IF;

  IF EXISTS (SELECT 1 FROM school_servers
             WHERE revoked_at IS NULL AND sub_school_id = ANY(campuses)) THEN
    RAISE EXCEPTION USING ERRCODE = 'EC001',
      MESSAGE = 'Ce campus a son propre serveur : ses données se modifient à l''école, ou, pour une note ou une présence, par une demande dans « Modifications demandées ».';
  END IF;
  RETURN COALESCE(NEW, OLD);
END;
$$;
--> statement-breakpoint
CREATE TRIGGER workers_guard_cloud BEFORE INSERT OR UPDATE OR DELETE ON workers
  FOR EACH ROW EXECUTE FUNCTION ecolinga_guard_cloud_write();
--> statement-breakpoint
CREATE TRIGGER teachers_guard_cloud BEFORE INSERT OR UPDATE OR DELETE ON teachers
  FOR EACH ROW EXECUTE FUNCTION ecolinga_guard_cloud_write();
--> statement-breakpoint
CREATE TRIGGER teacher_schools_guard_cloud BEFORE INSERT OR UPDATE OR DELETE ON teacher_schools
  FOR EACH ROW EXECUTE FUNCTION ecolinga_guard_cloud_write();
--> statement-breakpoint
CREATE TRIGGER parents_guard_cloud BEFORE INSERT OR UPDATE OR DELETE ON parents
  FOR EACH ROW EXECUTE FUNCTION ecolinga_guard_cloud_write();
--> statement-breakpoint
CREATE TRIGGER students_guard_cloud BEFORE INSERT OR UPDATE OR DELETE ON students
  FOR EACH ROW EXECUTE FUNCTION ecolinga_guard_cloud_write();
--> statement-breakpoint
CREATE TRIGGER parent_students_guard_cloud BEFORE INSERT OR UPDATE OR DELETE ON parent_students
  FOR EACH ROW EXECUTE FUNCTION ecolinga_guard_cloud_write();
--> statement-breakpoint
CREATE TRIGGER users_guard_cloud BEFORE INSERT OR UPDATE OR DELETE ON users
  FOR EACH ROW EXECUTE FUNCTION ecolinga_guard_cloud_write();
--> statement-breakpoint
CREATE TRIGGER user_identifiers_guard_cloud BEFORE INSERT OR UPDATE OR DELETE ON user_identifiers
  FOR EACH ROW EXECUTE FUNCTION ecolinga_guard_cloud_write();
--> statement-breakpoint
CREATE TRIGGER academic_periods_guard_cloud BEFORE INSERT OR UPDATE OR DELETE ON academic_periods
  FOR EACH ROW EXECUTE FUNCTION ecolinga_guard_cloud_write();
--> statement-breakpoint
CREATE TRIGGER courses_guard_cloud BEFORE INSERT OR UPDATE OR DELETE ON courses
  FOR EACH ROW EXECUTE FUNCTION ecolinga_guard_cloud_write();
--> statement-breakpoint
CREATE TRIGGER classes_guard_cloud BEFORE INSERT OR UPDATE OR DELETE ON classes
  FOR EACH ROW EXECUTE FUNCTION ecolinga_guard_cloud_write();
--> statement-breakpoint
CREATE TRIGGER class_courses_guard_cloud BEFORE INSERT OR UPDATE OR DELETE ON class_courses
  FOR EACH ROW EXECUTE FUNCTION ecolinga_guard_cloud_write();
--> statement-breakpoint
CREATE TRIGGER enrollments_guard_cloud BEFORE INSERT OR UPDATE OR DELETE ON enrollments
  FOR EACH ROW EXECUTE FUNCTION ecolinga_guard_cloud_write();
--> statement-breakpoint
CREATE TRIGGER schedules_guard_cloud BEFORE INSERT OR UPDATE OR DELETE ON schedules
  FOR EACH ROW EXECUTE FUNCTION ecolinga_guard_cloud_write();
--> statement-breakpoint
CREATE TRIGGER events_guard_cloud BEFORE INSERT OR UPDATE OR DELETE ON events
  FOR EACH ROW EXECUTE FUNCTION ecolinga_guard_cloud_write();
--> statement-breakpoint
CREATE TRIGGER exams_guard_cloud BEFORE INSERT OR UPDATE OR DELETE ON exams
  FOR EACH ROW EXECUTE FUNCTION ecolinga_guard_cloud_write();
--> statement-breakpoint
CREATE TRIGGER exam_results_guard_cloud BEFORE INSERT OR UPDATE OR DELETE ON exam_results
  FOR EACH ROW EXECUTE FUNCTION ecolinga_guard_cloud_write();
--> statement-breakpoint
CREATE TRIGGER teacher_attendances_guard_cloud BEFORE INSERT OR UPDATE OR DELETE ON teacher_attendances
  FOR EACH ROW EXECUTE FUNCTION ecolinga_guard_cloud_write();
