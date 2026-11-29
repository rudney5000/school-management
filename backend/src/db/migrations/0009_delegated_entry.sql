ALTER TABLE "grades" ADD COLUMN "teacher_id" uuid;--> statement-breakpoint
ALTER TABLE "student_attendances" ADD COLUMN "recorded_by" uuid;--> statement-breakpoint
ALTER TABLE "grades" ADD CONSTRAINT "grades_teacher_id_teachers_id_fk" FOREIGN KEY ("teacher_id") REFERENCES "public"."teachers"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "student_attendances" ADD CONSTRAINT "student_attendances_recorded_by_users_id_fk" FOREIGN KEY ("recorded_by") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;