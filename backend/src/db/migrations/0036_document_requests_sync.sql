-- Requests for documents travel both ways (ADR-012): a family asks in the cloud,
-- the school answers on its server. Created there, a request goes down to the
-- campus's server; the school's decision comes back up through its outbox.

-- A row the school takes in from the cloud is not a change of the school's own:
-- it must not go back up. The applying transaction says so with
-- SET LOCAL ecolinga.applying_sync = 'on' (the cloud's receiving does too, where
-- no outbox is on anyway).
CREATE OR REPLACE FUNCTION ecolinga_sync_record() RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE
  changed jsonb;
BEGIN
  IF NOT EXISTS (SELECT 1 FROM sync_settings WHERE key = 'outbox' AND value = 'on') THEN
    RETURN NULL;
  END IF;
  IF COALESCE(current_setting('ecolinga.applying_sync', true), '') = 'on' THEN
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

-- Down: a new request, or its cancellation by the family, goes to the campus's
-- server. Not what the cloud itself writes while taking in the school's decision.
CREATE TRIGGER document_requests_journal
  AFTER INSERT OR UPDATE ON document_requests
  FOR EACH ROW WHEN (COALESCE(current_setting('ecolinga.applying_sync', true), '') <> 'on')
  EXECUTE FUNCTION ecolinga_journal_campus_row();
--> statement-breakpoint

-- Up: the school's decision, from its own database.
CREATE TRIGGER document_requests_sync AFTER INSERT OR UPDATE OR DELETE ON document_requests
  FOR EACH ROW EXECUTE FUNCTION ecolinga_sync_record();
