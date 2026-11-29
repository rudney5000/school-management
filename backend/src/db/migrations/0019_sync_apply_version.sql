-- When the cloud applies a school server's change (ADR-012), the row keeps the
-- version the school gave it: bumping it again here would make the two sides
-- disagree on every row, and conflicts could no longer be told apart. The
-- receiving transaction says so with SET LOCAL ecolinga.applying_sync = 'on'.
CREATE OR REPLACE FUNCTION ecolinga_bump_version() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  IF current_setting('ecolinga.applying_sync', true) = 'on' THEN
    RETURN NEW;
  END IF;
  NEW.version := OLD.version + 1;
  RETURN NEW;
END;
$$;
