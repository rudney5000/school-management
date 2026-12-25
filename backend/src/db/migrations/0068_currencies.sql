CREATE TABLE "currencies" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"code" varchar(3) NOT NULL,
	"name" varchar(80) NOT NULL,
	"symbol" varchar(8) NOT NULL,
	"is_active" boolean DEFAULT true NOT NULL,
	"created_at" timestamp DEFAULT now() NOT NULL,
	"updated_at" timestamp DEFAULT now() NOT NULL,
	CONSTRAINT "currencies_code_unique" UNIQUE("code")
);

--> statement-breakpoint
INSERT INTO "currencies" ("code", "name", "symbol") VALUES
  ('CDF', 'Franc congolais', 'FC'),
  ('USD', 'Dollar américain', '$'),
  ('XAF', 'Franc CFA (CEMAC)', 'FCFA'),
  ('XOF', 'Franc CFA (UEMOA)', 'FCFA'),
  ('GNF', 'Franc guinéen', 'FG'),
  ('EUR', 'Euro', '€')
ON CONFLICT ("code") DO NOTHING;
