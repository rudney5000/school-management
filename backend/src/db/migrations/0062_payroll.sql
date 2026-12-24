ALTER TABLE "payrolls" ALTER COLUMN "amount" SET DATA TYPE numeric(12, 2);--> statement-breakpoint
ALTER TABLE "workers" ADD COLUMN "salary" numeric(12, 2);--> statement-breakpoint
-- Nothing ever wrote to payrolls before this, so it is empty. The two columns are added open, filled
-- in for any row there might be, and only then made mandatory, so that a database holding a stray
-- row still starts.
ALTER TABLE "payrolls" ADD COLUMN "sub_school_id" uuid;--> statement-breakpoint
ALTER TABLE "payrolls" ADD COLUMN "month" varchar(7);--> statement-breakpoint
UPDATE "payrolls" p SET "sub_school_id" = w."sub_school_id" FROM "workers" w WHERE p."worker_id" = w."id";--> statement-breakpoint
UPDATE "payrolls" p SET "sub_school_id" = (SELECT ts."sub_school_id" FROM "teacher_schools" ts WHERE ts."teacher_id" = p."teacher_id" LIMIT 1) WHERE p."teacher_id" IS NOT NULL AND p."sub_school_id" IS NULL;--> statement-breakpoint
UPDATE "payrolls" SET "month" = to_char("period_start", 'YYYY-MM') WHERE "month" IS NULL;--> statement-breakpoint
DO $$ BEGIN
  IF NOT EXISTS (SELECT 1 FROM "payrolls" WHERE "sub_school_id" IS NULL OR "month" IS NULL) THEN
    ALTER TABLE "payrolls" ALTER COLUMN "sub_school_id" SET NOT NULL;
    ALTER TABLE "payrolls" ALTER COLUMN "month" SET NOT NULL;
  END IF;
END $$;--> statement-breakpoint
ALTER TABLE "payrolls" ADD COLUMN "base_amount" numeric(12, 2) DEFAULT '0' NOT NULL;--> statement-breakpoint
ALTER TABLE "payrolls" ADD COLUMN "bonus" numeric(12, 2) DEFAULT '0' NOT NULL;--> statement-breakpoint
ALTER TABLE "payrolls" ADD COLUMN "deduction" numeric(12, 2) DEFAULT '0' NOT NULL;--> statement-breakpoint
ALTER TABLE "payrolls" ADD COLUMN "note" text;--> statement-breakpoint
ALTER TABLE "payrolls" ADD COLUMN "method" "payment_method";--> statement-breakpoint
ALTER TABLE "payrolls" ADD COLUMN "paid_by" uuid;--> statement-breakpoint
ALTER TABLE "payrolls" ADD COLUMN "expense_id" uuid;--> statement-breakpoint
ALTER TABLE "payrolls" ADD COLUMN "cancel_reason" text;--> statement-breakpoint
ALTER TABLE "payrolls" ADD CONSTRAINT "payrolls_sub_school_id_sub_schools_id_fk" FOREIGN KEY ("sub_school_id") REFERENCES "public"."sub_schools"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "payrolls" ADD CONSTRAINT "payrolls_paid_by_users_id_fk" FOREIGN KEY ("paid_by") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "payrolls" ADD CONSTRAINT "payrolls_expense_id_expenses_id_fk" FOREIGN KEY ("expense_id") REFERENCES "public"."expenses"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "idx_payrolls_school_month" ON "payrolls" USING btree ("sub_school_id","month");--> statement-breakpoint
CREATE UNIQUE INDEX "uq_payrolls_teacher_month" ON "payrolls" USING btree ("sub_school_id","month","teacher_id") WHERE "payrolls"."teacher_id" IS NOT NULL AND "payrolls"."status" <> 'CANCELLED';--> statement-breakpoint
CREATE UNIQUE INDEX "uq_payrolls_worker_month" ON "payrolls" USING btree ("sub_school_id","month","worker_id") WHERE "payrolls"."worker_id" IS NOT NULL AND "payrolls"."status" <> 'CANCELLED';--> statement-breakpoint
ALTER TABLE "payrolls" ADD CONSTRAINT "ck_payrolls_one_person" CHECK (num_nonnulls("payrolls"."teacher_id", "payrolls"."worker_id") = 1);--> statement-breakpoint
ALTER TABLE "payrolls" ADD CONSTRAINT "ck_payrolls_month" CHECK ("payrolls"."month" ~ '^[0-9]{4}-(0[1-9]|1[0-2])$');--> statement-breakpoint
ALTER TABLE "payrolls" ADD CONSTRAINT "ck_payrolls_amounts" CHECK ("payrolls"."base_amount" >= 0 AND "payrolls"."bonus" >= 0 AND "payrolls"."deduction" >= 0 AND "payrolls"."amount" >= 0);