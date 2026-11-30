-- What the cloud writes about documents goes down to the school's server
-- (ADR-011, family 2; ADR-012 point 2): templates and their versions, folders,
-- rules, grading scales, and the templates a campus lets families ask for. Queued
-- by triggers, like the places of migration 0027, for every active server of the
-- school group the row belongs to: a row of the group (no sub-school) goes to all
-- of its campuses, one of a sub-school only to that campus. A school's own
-- database has no server rows, so these queue nothing there.

CREATE FUNCTION ecolinga_journal_scoped(
  tbl text, operation text, school uuid, campus uuid, changed jsonb
) RETURNS void LANGUAGE plpgsql AS $$
BEGIN
  INSERT INTO sync_journal (server_id, table_name, op, row)
  SELECT s.id, tbl, operation, changed
  FROM school_servers s
  JOIN sub_schools c ON c.id = s.sub_school_id
  WHERE s.revoked_at IS NULL AND c.school_id = school
    AND (campus IS NULL OR c.id = campus);
END;
$$;
--> statement-breakpoint

-- Tables that carry their own school_id (and, mostly, a sub_school_id).
CREATE FUNCTION ecolinga_journal_school_row() RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE
  changed jsonb;
BEGIN
  changed := CASE WHEN TG_OP = 'DELETE' THEN to_jsonb(OLD) ELSE to_jsonb(NEW) END;
  PERFORM ecolinga_journal_scoped(
    TG_TABLE_NAME, CASE WHEN TG_OP = 'DELETE' THEN 'delete' ELSE 'upsert' END,
    (changed->>'school_id')::uuid, (changed->>'sub_school_id')::uuid, changed);
  RETURN NULL;
END;
$$;
--> statement-breakpoint

-- A version belongs to the template (or the rule) it is a version of.
CREATE FUNCTION ecolinga_journal_version_row() RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE
  changed jsonb;
  owner record;
BEGIN
  changed := CASE WHEN TG_OP = 'DELETE' THEN to_jsonb(OLD) ELSE to_jsonb(NEW) END;
  IF TG_TABLE_NAME = 'document_template_versions' THEN
    SELECT school_id, sub_school_id INTO owner
    FROM document_templates WHERE id = (changed->>'template_id')::uuid;
  ELSE
    SELECT school_id, sub_school_id INTO owner
    FROM document_policies WHERE id = (changed->>'policy_id')::uuid;
  END IF;
  IF FOUND THEN
    PERFORM ecolinga_journal_scoped(
      TG_TABLE_NAME, CASE WHEN TG_OP = 'DELETE' THEN 'delete' ELSE 'upsert' END,
      owner.school_id, owner.sub_school_id, changed);
  END IF;
  RETURN NULL;
END;
$$;
--> statement-breakpoint

-- What a campus lets families ask for concerns that campus only.
CREATE FUNCTION ecolinga_journal_campus_row() RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE
  changed jsonb;
  school uuid;
BEGIN
  changed := CASE WHEN TG_OP = 'DELETE' THEN to_jsonb(OLD) ELSE to_jsonb(NEW) END;
  SELECT school_id INTO school FROM sub_schools WHERE id = (changed->>'sub_school_id')::uuid;
  IF FOUND THEN
    PERFORM ecolinga_journal_scoped(
      TG_TABLE_NAME, CASE WHEN TG_OP = 'DELETE' THEN 'delete' ELSE 'upsert' END,
      school, (changed->>'sub_school_id')::uuid, changed);
  END IF;
  RETURN NULL;
END;
$$;
--> statement-breakpoint

CREATE TRIGGER document_folders_journal AFTER INSERT OR UPDATE OR DELETE ON document_folders
  FOR EACH ROW EXECUTE FUNCTION ecolinga_journal_school_row();
--> statement-breakpoint
CREATE TRIGGER document_templates_journal AFTER INSERT OR UPDATE OR DELETE ON document_templates
  FOR EACH ROW EXECUTE FUNCTION ecolinga_journal_school_row();
--> statement-breakpoint
CREATE TRIGGER template_assets_journal AFTER INSERT OR UPDATE OR DELETE ON template_assets
  FOR EACH ROW EXECUTE FUNCTION ecolinga_journal_school_row();
--> statement-breakpoint
CREATE TRIGGER document_policies_journal AFTER INSERT OR UPDATE OR DELETE ON document_policies
  FOR EACH ROW EXECUTE FUNCTION ecolinga_journal_school_row();
--> statement-breakpoint
CREATE TRIGGER grading_scales_journal AFTER INSERT OR UPDATE OR DELETE ON grading_scales
  FOR EACH ROW EXECUTE FUNCTION ecolinga_journal_school_row();
--> statement-breakpoint
CREATE TRIGGER document_template_versions_journal
  AFTER INSERT OR UPDATE OR DELETE ON document_template_versions
  FOR EACH ROW EXECUTE FUNCTION ecolinga_journal_version_row();
--> statement-breakpoint
CREATE TRIGGER document_policy_versions_journal
  AFTER INSERT OR UPDATE OR DELETE ON document_policy_versions
  FOR EACH ROW EXECUTE FUNCTION ecolinga_journal_version_row();
--> statement-breakpoint
CREATE TRIGGER document_requestable_templates_journal
  AFTER INSERT OR UPDATE OR DELETE ON document_requestable_templates
  FOR EACH ROW EXECUTE FUNCTION ecolinga_journal_campus_row();
