-- Requests made before this column have no recorded role: they count as not a
-- director's, so none of them is ever applied without anyone's permission.
ALTER TABLE "change_requests" ADD COLUMN "requested_by_role" varchar(20);--> statement-breakpoint
UPDATE "change_requests" SET "requested_by_role" = 'admin';--> statement-breakpoint
ALTER TABLE "change_requests" ALTER COLUMN "requested_by_role" SET NOT NULL;
