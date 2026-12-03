ALTER TABLE "school_servers" ADD COLUMN "pending_changes" integer;--> statement-breakpoint
ALTER TABLE "school_servers" ADD COLUMN "pending_oldest_at" timestamp;--> statement-breakpoint
ALTER TABLE "school_servers" ADD COLUMN "pending_by_table" jsonb;--> statement-breakpoint
ALTER TABLE "school_servers" ADD COLUMN "reported_at" timestamp;