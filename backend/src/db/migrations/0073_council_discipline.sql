ALTER TABLE "council_decisions" ADD COLUMN "distinction" varchar(100);--> statement-breakpoint
ALTER TABLE "council_decisions" ADD COLUMN "warnings" integer DEFAULT 0 NOT NULL;--> statement-breakpoint
ALTER TABLE "council_decisions" ADD COLUMN "reprimands" integer DEFAULT 0 NOT NULL;--> statement-breakpoint
ALTER TABLE "council_decisions" ADD COLUMN "exclusion_days" integer DEFAULT 0 NOT NULL;