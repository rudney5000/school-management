CREATE TABLE "school_servers" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"sub_school_id" uuid NOT NULL,
	"token_hash" varchar(64) NOT NULL,
	"machine_name" varchar(120),
	"version" varchar(40),
	"activated_at" timestamp DEFAULT now() NOT NULL,
	"last_seen_at" timestamp,
	"revoked_at" timestamp,
	"revoked_by" uuid
);
--> statement-breakpoint
CREATE TABLE "server_activation_codes" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"sub_school_id" uuid NOT NULL,
	"code_hash" varchar(64) NOT NULL,
	"created_by" uuid,
	"created_at" timestamp DEFAULT now() NOT NULL,
	"expires_at" timestamp NOT NULL,
	"used_at" timestamp,
	"cancelled_at" timestamp,
	"server_id" uuid
);
--> statement-breakpoint
ALTER TABLE "school_servers" ADD CONSTRAINT "school_servers_sub_school_id_sub_schools_id_fk" FOREIGN KEY ("sub_school_id") REFERENCES "public"."sub_schools"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "school_servers" ADD CONSTRAINT "school_servers_revoked_by_users_id_fk" FOREIGN KEY ("revoked_by") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "server_activation_codes" ADD CONSTRAINT "server_activation_codes_sub_school_id_sub_schools_id_fk" FOREIGN KEY ("sub_school_id") REFERENCES "public"."sub_schools"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "server_activation_codes" ADD CONSTRAINT "server_activation_codes_created_by_users_id_fk" FOREIGN KEY ("created_by") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "server_activation_codes" ADD CONSTRAINT "server_activation_codes_server_id_school_servers_id_fk" FOREIGN KEY ("server_id") REFERENCES "public"."school_servers"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "idx_school_servers_token_hash" ON "school_servers" USING btree ("token_hash");--> statement-breakpoint
CREATE UNIQUE INDEX "idx_school_servers_one_active" ON "school_servers" USING btree ("sub_school_id") WHERE "school_servers"."revoked_at" IS NULL;--> statement-breakpoint
CREATE UNIQUE INDEX "idx_server_activation_codes_hash" ON "server_activation_codes" USING btree ("code_hash");--> statement-breakpoint
CREATE INDEX "idx_server_activation_codes_sub_school" ON "server_activation_codes" USING btree ("sub_school_id");