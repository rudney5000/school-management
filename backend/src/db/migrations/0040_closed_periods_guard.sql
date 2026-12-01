-- A period of grades is closed (ADR-010 D5): its grades are the base of the
-- official report cards, and a correction needs a written reason, kept in the
-- history. The services say who may correct and ask for the reason; this guard
-- is what holds whatever code writes, as the other guards do.

-- Whether a grade, or an exam result, belongs to a closed period.
CREATE FUNCTION ecolinga_in_closed_period(tbl text, r jsonb) RETURNS boolean
LANGUAGE sql STABLE AS $$
  SELECT EXISTS (
    SELECT 1 FROM academic_periods p
    WHERE p.closed_at IS NOT NULL AND p.id = CASE tbl
      WHEN 'grades' THEN (r->>'academic_period_id')::uuid
      ELSE (SELECT e.academic_period_id FROM exams e WHERE e.id = (r->>'exam_id')::uuid)
    END
  );
$$;
--> statement-breakpoint

CREATE FUNCTION ecolinga_guard_closed_period() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  -- What a school's server sends was written, and judged, at the school.
  IF COALESCE(current_setting('ecolinga.applying_sync', true), '') = 'on'
     OR COALESCE(current_setting('ecolinga.correction_reason', true), '') <> '' THEN
    RETURN COALESCE(NEW, OLD);
  END IF;

  IF (TG_OP <> 'INSERT' AND ecolinga_in_closed_period(TG_TABLE_NAME, to_jsonb(OLD)))
     OR (TG_OP <> 'DELETE' AND ecolinga_in_closed_period(TG_TABLE_NAME, to_jsonb(NEW))) THEN
    RAISE EXCEPTION USING ERRCODE = 'EC002',
      MESSAGE = 'Cette période de notes est clôturée : une correction demande un motif écrit, donné par le directeur ou l''administration.';
  END IF;
  RETURN COALESCE(NEW, OLD);
END;
$$;
--> statement-breakpoint
CREATE TRIGGER grades_guard_closed_period BEFORE INSERT OR UPDATE OR DELETE ON grades
  FOR EACH ROW EXECUTE FUNCTION ecolinga_guard_closed_period();
--> statement-breakpoint
CREATE TRIGGER exam_results_guard_closed_period BEFORE INSERT OR UPDATE OR DELETE ON exam_results
  FOR EACH ROW EXECUTE FUNCTION ecolinga_guard_closed_period();
--> statement-breakpoint

-- The reason of a correction goes into the history with the change itself.
CREATE OR REPLACE FUNCTION ecolinga_record_history() RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE
  changed jsonb;
  old_values jsonb;
  new_values jsonb;
  words jsonb;
  request_id uuid;
  author uuid;
  author_name text;
  author_role text;
BEGIN
  IF current_setting('ecolinga.applying_sync', true) = 'on' THEN
    RETURN NULL;
  END IF;

  IF TG_OP <> 'INSERT' THEN
    old_values := ecolinga_tracked_values(TG_TABLE_NAME, to_jsonb(OLD));
    changed := to_jsonb(OLD);
  END IF;
  IF TG_OP <> 'DELETE' THEN
    new_values := ecolinga_tracked_values(TG_TABLE_NAME, to_jsonb(NEW));
    changed := to_jsonb(NEW);
  END IF;

  -- A change keeps only the fields that differ; none means nothing to tell.
  IF TG_OP = 'UPDATE' THEN
    SELECT jsonb_object_agg(o.key, o.value), jsonb_object_agg(o.key, new_values->o.key)
      INTO old_values, new_values
    FROM jsonb_each(old_values) o
    WHERE o.value IS DISTINCT FROM new_values->o.key;
    IF old_values IS NULL THEN
      RETURN NULL;
    END IF;
  END IF;

  request_id := NULLIF(current_setting('ecolinga.change_request', true), '')::uuid;
  IF request_id IS NOT NULL THEN
    SELECT requested_by, requested_by_name INTO author, author_name
    FROM change_requests WHERE id = request_id;
  ELSIF TG_OP = 'DELETE' THEN
    author := NULLIF(current_setting('ecolinga.actor', true), '')::uuid;
  ELSE
    author := COALESCE(changed->>'graded_by', changed->>'recorded_by')::uuid;
  END IF;

  SELECT u.role::text,
         COALESCE(author_name, w.first_name || ' ' || w.last_name,
                  t.first_name || ' ' || t.last_name, u.email, u.username, u.phone)
    INTO author_role, author_name
  FROM users u
  LEFT JOIN workers w ON w.id = u.worker_id
  LEFT JOIN teachers t ON t.id = u.teacher_id
  WHERE u.id = author;

  -- The record in words, kept so it stays readable once the row is gone.
  SELECT jsonb_strip_nulls(jsonb_build_object(
           'periodName', (SELECT name FROM academic_periods
                          WHERE id = (changed->>'academic_period_id')::uuid),
           'gradeType', changed->>'grade_type',
           'date', changed->>'date'))
         || jsonb_build_object(
           'studentName', COALESCE((SELECT first_name || ' ' || last_name FROM students
                                    WHERE id = (changed->>'student_id')::uuid), '—'),
           'courseName', (SELECT name FROM courses WHERE id = (changed->>'course_id')::uuid))
    INTO words;

  INSERT INTO data_history (sub_school_id, table_name, row_id, action, subject, before, after,
                            actor_id, actor_name, actor_role, change_request_id, approved_by_name,
                            reason)
  VALUES ((changed->>'sub_school_id')::uuid, TG_TABLE_NAME, (changed->>'id')::uuid,
          CASE TG_OP WHEN 'INSERT' THEN 'create' WHEN 'UPDATE' THEN 'update' ELSE 'delete' END,
          words, old_values, new_values, author, author_name, author_role, request_id,
          NULLIF(current_setting('ecolinga.approver', true), ''),
          NULLIF(current_setting('ecolinga.correction_reason', true), ''));
  RETURN NULL;
END;
$$;
--> statement-breakpoint

-- The closings and reopenings: never rewritten nor removed, and sent to the cloud.
CREATE TRIGGER academic_period_events_append_only BEFORE UPDATE OR DELETE ON academic_period_events
  FOR EACH ROW EXECUTE FUNCTION ecolinga_history_is_kept();
--> statement-breakpoint
CREATE TRIGGER academic_period_events_sync AFTER INSERT ON academic_period_events
  FOR EACH ROW EXECUTE FUNCTION ecolinga_sync_record();
