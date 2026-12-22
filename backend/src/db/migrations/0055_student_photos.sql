CREATE TABLE "student_photos" (
	"student_id" uuid PRIMARY KEY NOT NULL,
	"sub_school_id" uuid NOT NULL,
	"mime" varchar(30) NOT NULL,
	"data" bytea NOT NULL,
	"updated_at" timestamp DEFAULT now() NOT NULL,
	CONSTRAINT "ck_student_photos_jpeg" CHECK ("student_photos"."mime" = 'image/jpeg'),
	CONSTRAINT "ck_student_photos_size" CHECK (octet_length("student_photos"."data") <= 204800)
);
--> statement-breakpoint
ALTER TABLE "student_photos" ADD CONSTRAINT "student_photos_student_id_students_id_fk" FOREIGN KEY ("student_id") REFERENCES "public"."students"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "student_photos" ADD CONSTRAINT "student_photos_sub_school_id_sub_schools_id_fk" FOREIGN KEY ("sub_school_id") REFERENCES "public"."sub_schools"("id") ON DELETE cascade ON UPDATE no action;