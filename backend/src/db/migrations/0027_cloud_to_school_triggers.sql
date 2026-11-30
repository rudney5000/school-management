-- What goes from the cloud to a school's server (ADR-012 point 2), queued by
-- triggers like the school's outbox, so no write can forget it. Only a campus
-- with an active server gets entries: a school's own database has none, so these
-- queue nothing there.

-- Queues a reference row for a server, after the rows it points to: the school's
-- server may not have them yet (a school moved to another district, say). The
-- parents are read FOR SHARE: a change of one of them in progress is waited for,
-- so an older state never gets queued after a newer one. Locks only go up the
-- chain, so two such changes cannot block each other.
CREATE FUNCTION ecolinga_journal_reference_row(server uuid, source text, source_row jsonb)
RETURNS void LANGUAGE plpgsql AS $$
DECLARE
  parent_table text;
  parent_column text;
  parent_row jsonb;
BEGIN
  SELECT p.parent, p.link INTO parent_table, parent_column
  FROM (VALUES
    ('sub_schools', 'schools', 'school_id'),
    ('schools', 'districts', 'district_id'),
    ('districts', 'cities', 'city_id'),
    ('cities', 'departments', 'department_id'),
    ('departments', 'countries', 'country_id')
  ) AS p(child, parent, link)
  WHERE p.child = source;

  IF parent_table IS NOT NULL THEN
    EXECUTE format('SELECT to_jsonb(t) FROM %I t WHERE t.id = $1 FOR SHARE', parent_table)
      INTO parent_row USING (source_row->>parent_column)::uuid;
    PERFORM ecolinga_journal_reference_row(server, parent_table, parent_row);
  END IF;

  INSERT INTO sync_journal (server_id, table_name, row) VALUES (server, source, source_row);
END;
$$;
--> statement-breakpoint

-- A changed campus, school or place goes to every active server it concerns.
CREATE FUNCTION ecolinga_journal_reference() RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE
  server record;
BEGIN
  FOR server IN
    SELECT s.id
    FROM school_servers s
    JOIN sub_schools campus ON campus.id = s.sub_school_id
    JOIN schools school ON school.id = campus.school_id
    JOIN districts district ON district.id = school.district_id
    JOIN cities city ON city.id = district.city_id
    JOIN departments department ON department.id = city.department_id
    WHERE s.revoked_at IS NULL
      AND NEW.id IN (campus.id, school.id, district.id, city.id, department.id,
                     department.country_id)
  LOOP
    PERFORM ecolinga_journal_reference_row(server.id, TG_TABLE_NAME, to_jsonb(NEW));
  END LOOP;
  RETURN NULL;
END;
$$;
--> statement-breakpoint
CREATE TRIGGER countries_journal AFTER UPDATE ON countries
  FOR EACH ROW WHEN (OLD IS DISTINCT FROM NEW) EXECUTE FUNCTION ecolinga_journal_reference();
--> statement-breakpoint
CREATE TRIGGER departments_journal AFTER UPDATE ON departments
  FOR EACH ROW WHEN (OLD IS DISTINCT FROM NEW) EXECUTE FUNCTION ecolinga_journal_reference();
--> statement-breakpoint
CREATE TRIGGER cities_journal AFTER UPDATE ON cities
  FOR EACH ROW WHEN (OLD IS DISTINCT FROM NEW) EXECUTE FUNCTION ecolinga_journal_reference();
--> statement-breakpoint
CREATE TRIGGER districts_journal AFTER UPDATE ON districts
  FOR EACH ROW WHEN (OLD IS DISTINCT FROM NEW) EXECUTE FUNCTION ecolinga_journal_reference();
--> statement-breakpoint
CREATE TRIGGER schools_journal AFTER UPDATE ON schools
  FOR EACH ROW WHEN (OLD IS DISTINCT FROM NEW) EXECUTE FUNCTION ecolinga_journal_reference();
--> statement-breakpoint
CREATE TRIGGER sub_schools_journal AFTER UPDATE ON sub_schools
  FOR EACH ROW WHEN (OLD IS DISTINCT FROM NEW) EXECUTE FUNCTION ecolinga_journal_reference();
--> statement-breakpoint

-- A new change request goes to the campus's server.
CREATE FUNCTION ecolinga_journal_change_request() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  INSERT INTO sync_journal (server_id, table_name, row)
  SELECT s.id, TG_TABLE_NAME, to_jsonb(NEW)
  FROM school_servers s
  WHERE s.sub_school_id = NEW.sub_school_id AND s.revoked_at IS NULL;
  RETURN NULL;
END;
$$;
--> statement-breakpoint
CREATE TRIGGER change_requests_journal AFTER INSERT ON change_requests
  FOR EACH ROW EXECUTE FUNCTION ecolinga_journal_change_request();
--> statement-breakpoint

-- The school's decision goes back up through its outbox. On update only: a
-- request just received is not news for the cloud, its outcome is.
CREATE TRIGGER change_requests_sync AFTER UPDATE ON change_requests
  FOR EACH ROW EXECUTE FUNCTION ecolinga_sync_record();
