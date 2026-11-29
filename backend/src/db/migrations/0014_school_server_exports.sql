CREATE TABLE "school_server_exports" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"server_id" uuid NOT NULL,
	"sub_school_id" uuid NOT NULL,
	"exported_at" timestamp DEFAULT now() NOT NULL,
	"row_counts" jsonb NOT NULL
);
--> statement-breakpoint
ALTER TABLE "school_server_exports" ADD CONSTRAINT "school_server_exports_server_id_school_servers_id_fk" FOREIGN KEY ("server_id") REFERENCES "public"."school_servers"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "school_server_exports" ADD CONSTRAINT "school_server_exports_sub_school_id_sub_schools_id_fk" FOREIGN KEY ("sub_school_id") REFERENCES "public"."sub_schools"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "idx_school_server_exports_server" ON "school_server_exports" USING btree ("server_id");