-- Sync outbox (ADR-012), filled by triggers rather than by each write in the
-- code: whatever writes a synced table (a service, a future one, a hand-made
-- fix), the change is recorded in the same transaction, and none is forgotten.

-- Every change raises the row's version: sync compares versions, never a
-- school PC's clock.
CREATE FUNCTION ecolinga_bump_version() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  NEW.version := OLD.version + 1;
  RETURN NEW;
END;
$$;
--> statement-breakpoint

-- Records the change in sync_outbox, only where the outbox is on: a school's
-- server, once its campus is imported. The cloud never fills one.
CREATE FUNCTION ecolinga_sync_record() RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE
  changed record;
BEGIN
  IF NOT EXISTS (SELECT 1 FROM sync_settings WHERE key = 'outbox' AND value = 'on') THEN
    RETURN NULL;
  END IF;

  IF TG_OP = 'DELETE' THEN
    changed := OLD;
  ELSE
    changed := NEW;
  END IF;

  INSERT INTO sync_outbox (table_name, row_id, op, row, version)
  VALUES (
    TG_TABLE_NAME,
    changed.id,
    CASE WHEN TG_OP = 'DELETE' THEN 'delete' ELSE 'upsert' END,
    to_jsonb(changed),
    changed.version
  );
  RETURN NULL;
END;
$$;
--> statement-breakpoint

-- Attendance and grades first (ADR-011).
CREATE TRIGGER grades_bump_version BEFORE UPDATE ON grades
  FOR EACH ROW EXECUTE FUNCTION ecolinga_bump_version();
--> statement-breakpoint
CREATE TRIGGER grades_sync AFTER INSERT OR UPDATE OR DELETE ON grades
  FOR EACH ROW EXECUTE FUNCTION ecolinga_sync_record();
--> statement-breakpoint
CREATE TRIGGER student_attendances_bump_version BEFORE UPDATE ON student_attendances
  FOR EACH ROW EXECUTE FUNCTION ecolinga_bump_version();
--> statement-breakpoint
CREATE TRIGGER student_attendances_sync AFTER INSERT OR UPDATE OR DELETE ON student_attendances
  FOR EACH ROW EXECUTE FUNCTION ecolinga_sync_record();
