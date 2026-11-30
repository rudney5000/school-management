ALTER TABLE "document_policies" DROP CONSTRAINT "document_policies_created_by_users_id_fk";
--> statement-breakpoint
ALTER TABLE "document_policy_versions" DROP CONSTRAINT "document_policy_versions_published_by_users_id_fk";
--> statement-breakpoint
ALTER TABLE "document_template_versions" DROP CONSTRAINT "document_template_versions_published_by_users_id_fk";
--> statement-breakpoint
ALTER TABLE "document_templates" DROP CONSTRAINT "document_templates_created_by_users_id_fk";
--> statement-breakpoint
ALTER TABLE "template_assets" DROP CONSTRAINT "template_assets_created_by_users_id_fk";
--> statement-breakpoint
ALTER TABLE "grading_scales" DROP CONSTRAINT "grading_scales_created_by_users_id_fk";
--> statement-breakpoint
ALTER TABLE "sync_journal" ADD COLUMN "op" varchar(10) DEFAULT 'upsert' NOT NULL;