CREATE TABLE "sub_school_logos" (
	"sub_school_id" uuid PRIMARY KEY NOT NULL,
	"mime" varchar(30) NOT NULL,
	"data" bytea NOT NULL,
	"updated_at" timestamp DEFAULT now() NOT NULL,
	CONSTRAINT "ck_sub_school_logos_png" CHECK ("sub_school_logos"."mime" = 'image/png'),
	CONSTRAINT "ck_sub_school_logos_size" CHECK (octet_length("sub_school_logos"."data") <= 262144)
);
--> statement-breakpoint
ALTER TABLE "sub_school_logos" ADD CONSTRAINT "sub_school_logos_sub_school_id_sub_schools_id_fk" FOREIGN KEY ("sub_school_id") REFERENCES "public"."sub_schools"("id") ON DELETE cascade ON UPDATE no action;
--> statement-breakpoint

-- The logo of a campus goes down to the campus's own server, like what its families may ask
-- for (migration 0033): written in the cloud, received at the school.
CREATE TRIGGER sub_school_logos_journal
  AFTER INSERT OR UPDATE OR DELETE ON sub_school_logos
  FOR EACH ROW EXECUTE FUNCTION ecolinga_journal_campus_row();
