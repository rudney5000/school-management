ALTER TABLE "payrolls" ADD COLUMN "currency_id" uuid;--> statement-breakpoint
ALTER TABLE "expenses" ADD COLUMN "currency_id" uuid;--> statement-breakpoint
ALTER TABLE "payrolls" ADD CONSTRAINT "payrolls_currency_id_currencies_id_fk" FOREIGN KEY ("currency_id") REFERENCES "public"."currencies"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "expenses" ADD CONSTRAINT "expenses_currency_id_currencies_id_fk" FOREIGN KEY ("currency_id") REFERENCES "public"."currencies"("id") ON DELETE restrict ON UPDATE no action;
--> statement-breakpoint
-- What was spent and paid so far was in the currency of the country of the school (see 0069).
CREATE TEMPORARY TABLE "_campus_currency" AS
SELECT s."id" AS "sub_school_id", c."id" AS "currency_id"
FROM "sub_schools" s
JOIN "schools" sc ON sc."id" = s."school_id"
JOIN "districts" d ON d."id" = sc."district_id"
JOIN "cities" ci ON ci."id" = d."city_id"
JOIN "departments" de ON de."id" = ci."department_id"
JOIN "countries" co ON co."id" = de."country_id"
JOIN "currencies" c ON c."code" = CASE co."code" WHEN 'COD' THEN 'CDF' WHEN 'COG' THEN 'XAF' WHEN 'GIN' THEN 'GNF' END;
--> statement-breakpoint
UPDATE "expenses" e SET "currency_id" = k."currency_id"
FROM "_campus_currency" k WHERE k."sub_school_id" = e."sub_school_id";
--> statement-breakpoint
UPDATE "payrolls" p SET "currency_id" = k."currency_id"
FROM "_campus_currency" k WHERE k."sub_school_id" = p."sub_school_id";
--> statement-breakpoint
DROP TABLE "_campus_currency";
