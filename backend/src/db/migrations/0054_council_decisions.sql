CREATE TABLE "council_decisions" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"sub_school_id" uuid NOT NULL,
	"student_id" uuid NOT NULL,
	"academic_period_id" uuid NOT NULL,
	"decision" varchar(100) NOT NULL,
	"remark" text,
	"decided_by" uuid,
	"decided_at" timestamp DEFAULT now() NOT NULL,
	CONSTRAINT "uq_council_student_period" UNIQUE("student_id","academic_period_id")
);
--> statement-breakpoint
ALTER TABLE "council_decisions" ADD CONSTRAINT "council_decisions_sub_school_id_sub_schools_id_fk" FOREIGN KEY ("sub_school_id") REFERENCES "public"."sub_schools"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "council_decisions" ADD CONSTRAINT "council_decisions_student_id_students_id_fk" FOREIGN KEY ("student_id") REFERENCES "public"."students"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "council_decisions" ADD CONSTRAINT "council_decisions_academic_period_id_academic_periods_id_fk" FOREIGN KEY ("academic_period_id") REFERENCES "public"."academic_periods"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "council_decisions" ADD CONSTRAINT "council_decisions_decided_by_users_id_fk" FOREIGN KEY ("decided_by") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "idx_council_period" ON "council_decisions" USING btree ("academic_period_id");