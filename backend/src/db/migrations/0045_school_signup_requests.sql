CREATE TABLE "school_signup_requests" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"reference" varchar(12) NOT NULL,
	"status" varchar(10) DEFAULT 'pending' NOT NULL,
	"establishment_type" varchar(10) NOT NULL,
	"school_name" varchar(255) NOT NULL,
	"country_code" varchar(5) NOT NULL,
	"city" varchar(100) NOT NULL,
	"district" varchar(100) NOT NULL,
	"address" text,
	"phone" varchar(20) NOT NULL,
	"email" varchar(255),
	"student_count" integer,
	"levels" jsonb NOT NULL,
	"grading_choice" varchar(10),
	"grading_other" varchar(255),
	"requester_first_name" varchar(100) NOT NULL,
	"requester_last_name" varchar(100) NOT NULL,
	"requester_role" varchar(10) NOT NULL,
	"requester_phone" varchar(20) NOT NULL,
	"requester_email" varchar(255) NOT NULL,
	"locale" varchar(2) NOT NULL,
	"consent_at" timestamp NOT NULL,
	"created_at" timestamp DEFAULT now() NOT NULL,
	"decided_at" timestamp,
	"decided_by" uuid,
	"rejection_reason" text,
	"school_id" uuid,
	"sub_school_id" uuid,
	"director_user_id" uuid,
	CONSTRAINT "school_signup_requests_reference_unique" UNIQUE("reference")
);
--> statement-breakpoint
ALTER TABLE "school_signup_requests" ADD CONSTRAINT "school_signup_requests_decided_by_users_id_fk" FOREIGN KEY ("decided_by") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "school_signup_requests" ADD CONSTRAINT "school_signup_requests_school_id_schools_id_fk" FOREIGN KEY ("school_id") REFERENCES "public"."schools"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "school_signup_requests" ADD CONSTRAINT "school_signup_requests_sub_school_id_sub_schools_id_fk" FOREIGN KEY ("sub_school_id") REFERENCES "public"."sub_schools"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "school_signup_requests" ADD CONSTRAINT "school_signup_requests_director_user_id_users_id_fk" FOREIGN KEY ("director_user_id") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "idx_school_signups_status" ON "school_signup_requests" USING btree ("status","created_at");--> statement-breakpoint
CREATE UNIQUE INDEX "idx_school_signups_pending_phone" ON "school_signup_requests" USING btree ("requester_phone") WHERE status = 'pending';--> statement-breakpoint
CREATE UNIQUE INDEX "idx_school_signups_pending_email" ON "school_signup_requests" USING btree ("requester_email") WHERE status = 'pending';