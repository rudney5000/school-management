ALTER TABLE "payments" ADD COLUMN "fee_year" varchar(9);--> statement-breakpoint
ALTER TABLE "payments" ADD CONSTRAINT "ck_payments_fee_year" CHECK ("payments"."fee_year" IS NULL OR "payments"."fee_year" ~ '^[0-9]{4}-[0-9]{4}$');--> statement-breakpoint
-- A payment of the fees of the whole year taken until now is for the school year of its date
-- (a year starts in August, as everywhere in the application).
UPDATE "payments"
SET "fee_year" = CASE
  WHEN extract(month FROM "payment_date") >= 8
    THEN extract(year FROM "payment_date")::int || '-' || (extract(year FROM "payment_date")::int + 1)
  ELSE (extract(year FROM "payment_date")::int - 1) || '-' || extract(year FROM "payment_date")::int
END
WHERE "fee_month" IS NULL AND "payment_type" = 'TUITION';
