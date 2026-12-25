ALTER TABLE "countries" ADD COLUMN "currency_id" uuid;--> statement-breakpoint
ALTER TABLE "countries" ADD CONSTRAINT "countries_currency_id_currencies_id_fk" FOREIGN KEY ("currency_id") REFERENCES "public"."currencies"("id") ON DELETE restrict ON UPDATE no action;
--> statement-breakpoint
-- Where the code held the currency of three countries (0069, 0070), the platform now does.
UPDATE "countries" co SET "currency_id" = cu."id"
FROM "currencies" cu
WHERE cu."code" = CASE co."code" WHEN 'COD' THEN 'CDF' WHEN 'COG' THEN 'XAF' WHEN 'GIN' THEN 'GNF' END;
