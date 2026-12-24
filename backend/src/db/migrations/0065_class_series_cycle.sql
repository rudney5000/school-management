CREATE TYPE "public"."class_cycle" AS ENUM('preschool', 'primary', 'lower_secondary', 'upper_secondary');--> statement-breakpoint
ALTER TABLE "classes" ADD COLUMN "series" varchar(20);--> statement-breakpoint
ALTER TABLE "classes" ADD COLUMN "cycle" "class_cycle";