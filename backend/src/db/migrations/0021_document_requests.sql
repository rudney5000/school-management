CREATE TABLE "document_requestable_templates" (
	"sub_school_id" uuid NOT NULL,
	"template_id" uuid NOT NULL,
	CONSTRAINT "document_requestable_templates_sub_school_id_template_id_pk" PRIMARY KEY("sub_school_id","template_id")
);
--> statement-breakpoint
CREATE TABLE "document_requests" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"sub_school_id" uuid NOT NULL,
	"student_id" uuid NOT NULL,
	"template_id" uuid NOT NULL,
	"academic_period_id" uuid,
	"note" text,
	"status" varchar(16) DEFAULT 'pending' NOT NULL,
	"requested_by" uuid NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"claimed_at" timestamp with time zone,
	"handled_by" uuid,
	"handled_at" timestamp with time zone,
	"rejection_reason" text,
	"issued_document_id" uuid
);
--> statement-breakpoint
ALTER TABLE "document_requestable_templates" ADD CONSTRAINT "document_requestable_templates_sub_school_id_sub_schools_id_fk" FOREIGN KEY ("sub_school_id") REFERENCES "public"."sub_schools"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "document_requestable_templates" ADD CONSTRAINT "document_requestable_templates_template_id_document_templates_id_fk" FOREIGN KEY ("template_id") REFERENCES "public"."document_templates"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "document_requests" ADD CONSTRAINT "document_requests_sub_school_id_sub_schools_id_fk" FOREIGN KEY ("sub_school_id") REFERENCES "public"."sub_schools"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "document_requests" ADD CONSTRAINT "document_requests_student_id_students_id_fk" FOREIGN KEY ("student_id") REFERENCES "public"."students"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "document_requests" ADD CONSTRAINT "document_requests_template_id_document_templates_id_fk" FOREIGN KEY ("template_id") REFERENCES "public"."document_templates"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "document_requests" ADD CONSTRAINT "document_requests_academic_period_id_academic_periods_id_fk" FOREIGN KEY ("academic_period_id") REFERENCES "public"."academic_periods"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "document_requests" ADD CONSTRAINT "document_requests_requested_by_users_id_fk" FOREIGN KEY ("requested_by") REFERENCES "public"."users"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "document_requests" ADD CONSTRAINT "document_requests_handled_by_users_id_fk" FOREIGN KEY ("handled_by") REFERENCES "public"."users"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "document_requests" ADD CONSTRAINT "document_requests_issued_document_id_issued_documents_id_fk" FOREIGN KEY ("issued_document_id") REFERENCES "public"."issued_documents"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "idx_document_requests_school" ON "document_requests" USING btree ("sub_school_id","status","created_at");--> statement-breakpoint
CREATE INDEX "idx_document_requests_student" ON "document_requests" USING btree ("student_id","created_at");--> statement-breakpoint
CREATE UNIQUE INDEX "uq_document_requests_pending" ON "document_requests" USING btree ("student_id","template_id",coalesce("academic_period_id", '00000000-0000-0000-0000-000000000000'::uuid)) WHERE "document_requests"."status" = 'pending';