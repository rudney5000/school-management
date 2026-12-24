ALTER TABLE "class_courses" ADD COLUMN "teacher_id" uuid;--> statement-breakpoint
ALTER TABLE "class_courses" ADD CONSTRAINT "class_courses_teacher_id_teachers_id_fk" FOREIGN KEY ("teacher_id") REFERENCES "public"."teachers"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "idx_class_courses_teacher" ON "class_courses" USING btree ("teacher_id");