-- The history of grades and student attendances (ADR-014), written by triggers so
-- that no write can leave it out.

-- The fields followed, under the names the application uses, as text.
CREATE FUNCTION ecolinga_tracked_values(source text, r jsonb) RETURNS jsonb
LANGUAGE sql IMMUTABLE AS $$
  SELECT CASE source
    WHEN 'grades' THEN jsonb_build_object(
      'score', r->>'score', 'maxScore', r->>'max_score',
      'coefficient', r->>'coefficient', 'comment', r->>'comment')
    ELSE jsonb_build_object(
      'status', r->>'status', 'reason', r->>'reason', 'note', r->>'note')
  END;
$$;
--> statement-breakpoint

-- Who is answerable: the author written on the row; for a removal, the account
-- the transaction names (ecolinga.actor); for a change asked from outside, whoever
-- asked (ecolinga.change_request) and the director who allowed it
-- (ecolinga.approver). A change received through sync records nothing: its entry
-- was written where it was made, and comes with it.
CREATE FUNCTION ecolinga_record_history() RETURNS trigger LANGUAGE plpgsql AS $$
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
                            actor_id, actor_name, actor_role, change_request_id, approved_by_name)
  VALUES ((changed->>'sub_school_id')::uuid, TG_TABLE_NAME, (changed->>'id')::uuid,
          CASE TG_OP WHEN 'INSERT' THEN 'create' WHEN 'UPDATE' THEN 'update' ELSE 'delete' END,
          words, old_values, new_values, author, author_name, author_role, request_id,
          NULLIF(current_setting('ecolinga.approver', true), ''));
  RETURN NULL;
END;
$$;
--> statement-breakpoint
CREATE TRIGGER grades_history AFTER INSERT OR UPDATE OR DELETE ON grades
  FOR EACH ROW EXECUTE FUNCTION ecolinga_record_history();
--> statement-breakpoint
CREATE TRIGGER student_attendances_history AFTER INSERT OR UPDATE OR DELETE ON student_attendances
  FOR EACH ROW EXECUTE FUNCTION ecolinga_record_history();
--> statement-breakpoint

-- An entry is never rewritten nor removed.
CREATE FUNCTION ecolinga_history_is_kept() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  RAISE EXCEPTION 'data_history is append-only';
END;
$$;
--> statement-breakpoint
CREATE TRIGGER data_history_append_only BEFORE UPDATE OR DELETE ON data_history
  FOR EACH ROW EXECUTE FUNCTION ecolinga_history_is_kept();
--> statement-breakpoint
CREATE TRIGGER data_history_sync AFTER INSERT ON data_history
  FOR EACH ROW EXECUTE FUNCTION ecolinga_sync_record();
--> statement-breakpoint

-- Warns a director who changed or removed a record, where they did it: they see
-- the consequences of their act and that it is kept. The administrators of the
-- school group and the platform are told in the cloud, directly or when the
-- school's entry arrives. Nothing else follows: it is information, not a sanction.
-- One unread notification per account, director and campus, counting the changes
-- rather than one per line of a roll call. A failure here never undoes what it
-- reports.
CREATE FUNCTION ecolinga_notify_director_change() RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE
  recipient record;
  at_school boolean;
  arriving boolean;
BEGIN
  IF NEW.actor_role IS DISTINCT FROM 'director' OR NEW.action = 'create' THEN
    RETURN NULL;
  END IF;
  at_school := EXISTS (SELECT 1 FROM sync_settings WHERE key = 'outbox' AND value = 'on');
  arriving := COALESCE(current_setting('ecolinga.applying_sync', true), '') = 'on';

  BEGIN
    FOR recipient IN
      SELECT u.id, (u.id = NEW.actor_id) AS is_actor
      FROM users u
      LEFT JOIN workers w ON w.id = u.worker_id
      LEFT JOIN sub_schools theirs ON theirs.id = w.sub_school_id
      WHERE u.is_active <> 'false'
        AND ((u.id = NEW.actor_id AND NOT arriving)
             OR (NOT at_school AND u.id IS DISTINCT FROM NEW.actor_id
                 AND (u.role = 'super_admin'
                      OR (u.role = 'admin' AND theirs.school_id =
                          (SELECT school_id FROM sub_schools WHERE id = NEW.sub_school_id)))))
    LOOP
      UPDATE notifications
      SET params = jsonb_set(params, '{total}', to_jsonb(((params->>'total')::int + 1)::text)),
          created_at = now()
      WHERE user_id = recipient.id AND read_at IS NULL
        AND type = CASE WHEN recipient.is_actor THEN 'director_warning' ELSE 'director_change' END
        AND sub_school_id = NEW.sub_school_id AND params->>'actorId' = NEW.actor_id::text;
      IF NOT FOUND THEN
        INSERT INTO notifications (user_id, sub_school_id, type, params)
        VALUES (recipient.id, NEW.sub_school_id,
                CASE WHEN recipient.is_actor THEN 'director_warning' ELSE 'director_change' END,
                jsonb_build_object(
                  'actorId', NEW.actor_id, 'actor', NEW.actor_name, 'total', '1',
                  'campus', (SELECT name FROM sub_schools WHERE id = NEW.sub_school_id)));
      END IF;
    END LOOP;
  EXCEPTION WHEN OTHERS THEN
    RAISE WARNING 'Director change not notified: %', SQLERRM;
  END;
  RETURN NULL;
END;
$$;
--> statement-breakpoint
CREATE TRIGGER data_history_notify AFTER INSERT ON data_history
  FOR EACH ROW EXECUTE FUNCTION ecolinga_notify_director_change();
