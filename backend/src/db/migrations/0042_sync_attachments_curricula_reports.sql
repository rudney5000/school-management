-- Attachments, programmes and reports are synchronised (ADR-011, ADR-012).
-- Programmes and attachments are written at the school and go up; a report is made
-- in the cloud or at the school, and handled at the school. The cloud no longer
-- writes what the school owns; the guard learns these tables.

--> statement-breakpoint
CREATE OR REPLACE FUNCTION ecolinga_campuses_of(tbl text, r jsonb) RETURNS uuid[]
LANGUAGE plpgsql STABLE AS $$
DECLARE
  found uuid[];
BEGIN
  CASE tbl
    WHEN 'workers', 'parents', 'students', 'academic_periods', 'courses', 'classes',
         'schedules', 'events', 'exams', 'teacher_schools', 'teacher_attendances',
         'curricula', 'reports' THEN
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
    WHEN 'curriculum_classes' THEN
      SELECT array_agg(sub_school_id) INTO found
      FROM curricula WHERE id = (r->>'curriculum_id')::uuid;
    WHEN 'report_status_history' THEN
      SELECT array_agg(sub_school_id) INTO found
      FROM reports WHERE id = (r->>'report_id')::uuid;
    WHEN 'attachments' THEN
      -- Of a file the school keeps: the campus is in its key. A chat's or a
      -- payment's attachment belongs to no campus's own data.
      IF r->>'attachable_type' IN ('enrollment', 'teacher', 'curriculum', 'report') THEN
        found := ARRAY[(regexp_match(r->>'key', '^schools/([0-9a-f-]{36})/'))[1]::uuid];
      END IF;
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
CREATE OR REPLACE FUNCTION ecolinga_guard_cloud_write() RETURNS trigger LANGUAGE plpgsql AS $$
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

  -- A family or a teacher reports from home, and attaches evidence to it: the
  -- report is made in the cloud, and goes down to the school, which handles it.
  IF TG_OP = 'INSERT' THEN
    IF TG_TABLE_NAME = 'reports' THEN
      RETURN NEW;
    END IF;
    IF TG_TABLE_NAME = 'attachments' THEN
      IF NEW.attachable_type::text = 'report' THEN
        RETURN NEW;
      END IF;
    END IF;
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
CREATE TRIGGER curricula_guard_cloud BEFORE INSERT OR UPDATE OR DELETE ON curricula
  FOR EACH ROW EXECUTE FUNCTION ecolinga_guard_cloud_write();
--> statement-breakpoint
CREATE TRIGGER curriculum_classes_guard_cloud BEFORE INSERT OR UPDATE OR DELETE ON curriculum_classes
  FOR EACH ROW EXECUTE FUNCTION ecolinga_guard_cloud_write();
--> statement-breakpoint
CREATE TRIGGER reports_guard_cloud BEFORE INSERT OR UPDATE OR DELETE ON reports
  FOR EACH ROW EXECUTE FUNCTION ecolinga_guard_cloud_write();
--> statement-breakpoint
CREATE TRIGGER report_status_history_guard_cloud BEFORE INSERT OR UPDATE OR DELETE ON report_status_history
  FOR EACH ROW EXECUTE FUNCTION ecolinga_guard_cloud_write();
--> statement-breakpoint
CREATE TRIGGER attachments_guard_cloud BEFORE INSERT OR UPDATE OR DELETE ON attachments
  FOR EACH ROW EXECUTE FUNCTION ecolinga_guard_cloud_write();
--> statement-breakpoint
-- Up: what the school writes, in the transaction of the change.
--> statement-breakpoint
CREATE TRIGGER curricula_sync AFTER INSERT OR UPDATE OR DELETE ON curricula
  FOR EACH ROW EXECUTE FUNCTION ecolinga_sync_record();
--> statement-breakpoint
CREATE TRIGGER curriculum_classes_sync AFTER INSERT OR UPDATE OR DELETE ON curriculum_classes
  FOR EACH ROW EXECUTE FUNCTION ecolinga_sync_record();
--> statement-breakpoint
CREATE TRIGGER reports_sync AFTER INSERT OR UPDATE OR DELETE ON reports
  FOR EACH ROW EXECUTE FUNCTION ecolinga_sync_record();
--> statement-breakpoint
CREATE TRIGGER report_status_history_sync AFTER INSERT OR UPDATE OR DELETE ON report_status_history
  FOR EACH ROW EXECUTE FUNCTION ecolinga_sync_record();
--> statement-breakpoint
CREATE TRIGGER attachments_sync AFTER INSERT OR UPDATE OR DELETE ON attachments
  FOR EACH ROW EXECUTE FUNCTION ecolinga_sync_record();
--> statement-breakpoint
-- Down: a report made in the cloud goes to the server of its campus, which handles
-- it. Not what the cloud itself writes while taking in the school's decision.
CREATE TRIGGER reports_journal AFTER INSERT ON reports
  FOR EACH ROW WHEN (COALESCE(current_setting('ecolinga.applying_sync', true), '') <> 'on')
  EXECUTE FUNCTION ecolinga_journal_campus_row();
--> statement-breakpoint
-- The evidence attached to it goes with it, to the campus its key names.
CREATE FUNCTION ecolinga_journal_attachment() RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE
  campus uuid;
  school uuid;
BEGIN
  IF NEW.attachable_type::text <> 'report' THEN
    RETURN NULL;
  END IF;
  campus := (regexp_match(NEW.key, '^schools/([0-9a-f-]{36})/'))[1]::uuid;
  SELECT school_id INTO school FROM sub_schools WHERE id = campus;
  IF FOUND THEN
    PERFORM ecolinga_journal_scoped('attachments', 'upsert', school, campus, to_jsonb(NEW));
  END IF;
  RETURN NULL;
END;
$$;
--> statement-breakpoint
CREATE TRIGGER attachments_journal AFTER INSERT ON attachments
  FOR EACH ROW WHEN (COALESCE(current_setting('ecolinga.applying_sync', true), '') <> 'on')
  EXECUTE FUNCTION ecolinga_journal_attachment();
