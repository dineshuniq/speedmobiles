CREATE TYPE "public"."stock_unit_status" AS ENUM('in_stock', 'used', 'written_off');--> statement-breakpoint
ALTER TYPE "public"."ticket_event_type" ADD VALUE 'work_log';--> statement-breakpoint
ALTER TYPE "public"."ticket_event_type" ADD VALUE 'qa_requested';--> statement-breakpoint
ALTER TYPE "public"."ticket_event_type" ADD VALUE 'qa_approved';--> statement-breakpoint
ALTER TYPE "public"."ticket_event_type" ADD VALUE 'qa_rejected';--> statement-breakpoint
ALTER TYPE "public"."ticket_event_type" ADD VALUE 'payment';--> statement-breakpoint
ALTER TYPE "public"."user_role" ADD VALUE 'manager';--> statement-breakpoint
CREATE TABLE "device_models" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"brand" text NOT NULL,
	"device_type" text NOT NULL,
	"model" text NOT NULL,
	"created_by_id" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "inventory_audit_logs" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"action" text NOT NULL,
	"item_id" uuid,
	"branch_id" uuid,
	"ticket_id" uuid,
	"summary" text NOT NULL,
	"details" jsonb,
	"author_id" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "job_id_counters" (
	"branch_id" uuid NOT NULL,
	"period" text NOT NULL,
	"last_seq" integer DEFAULT 0 NOT NULL,
	CONSTRAINT "job_id_counters_branch_id_period_pk" PRIMARY KEY("branch_id","period")
);
--> statement-breakpoint
CREATE TABLE "label_templates" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"branch_id" uuid,
	"name" text NOT NULL,
	"width_mm" double precision NOT NULL,
	"height_mm" double precision NOT NULL,
	"gap_mm" double precision DEFAULT 2 NOT NULL,
	"dpi" integer DEFAULT 203 NOT NULL,
	"fields" jsonb DEFAULT '[]'::jsonb NOT NULL,
	"multi_label" text DEFAULT 'auto' NOT NULL,
	"copies" integer DEFAULT 1 NOT NULL,
	"is_default" boolean DEFAULT false NOT NULL,
	"created_by_id" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "label_templates_size" CHECK ("label_templates"."width_mm" between 10 and 120 and "label_templates"."height_mm" between 10 and 300),
	CONSTRAINT "label_templates_copies" CHECK ("label_templates"."copies" between 1 and 6)
);
--> statement-breakpoint
CREATE TABLE "notifications" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"user_id" text NOT NULL,
	"ticket_id" uuid,
	"kind" text NOT NULL,
	"title" text NOT NULL,
	"body" text,
	"read_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "payments" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"ticket_id" uuid NOT NULL,
	"amount" integer NOT NULL,
	"mode" text NOT NULL,
	"reference" text,
	"denominations" jsonb,
	"coins" integer,
	"tendered" integer,
	"change_given" integer,
	"received_by_id" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "qa_reviews" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"ticket_id" uuid NOT NULL,
	"result" text NOT NULL,
	"checklist" jsonb DEFAULT '[]'::jsonb NOT NULL,
	"reason" text,
	"reviewer_id" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "stock_units" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"item_id" uuid NOT NULL,
	"product_code" text NOT NULL,
	"batch_no" text NOT NULL,
	"supplier" text,
	"purchase_date" timestamp with time zone,
	"warranty_months" integer,
	"cost_price" integer,
	"status" "stock_unit_status" DEFAULT 'in_stock' NOT NULL,
	"ticket_id" uuid,
	"used_at" timestamp with time zone,
	"created_by_id" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "stock_units_product_code_unique" UNIQUE("product_code")
);
--> statement-breakpoint
CREATE TABLE "ticket_work_logs" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"ticket_id" uuid NOT NULL,
	"action" text NOT NULL,
	"proof" text NOT NULL,
	"from_stage" "ticket_stage",
	"to_stage" "ticket_stage",
	"ticket_part_id" uuid,
	"author_id" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "user_branches" (
	"user_id" text NOT NULL,
	"branch_id" uuid NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "user_branches_user_id_branch_id_pk" PRIMARY KEY("user_id","branch_id")
);
--> statement-breakpoint
ALTER TABLE "branches" ADD COLUMN "location_code" text;--> statement-breakpoint
ALTER TABLE "branches" ADD COLUMN "job_id_reset" text DEFAULT 'monthly' NOT NULL;--> statement-breakpoint
ALTER TABLE "inventory_items" ADD COLUMN "device_model_id" uuid;--> statement-breakpoint
ALTER TABLE "ticket_parts" ADD COLUMN "stock_unit_id" uuid;--> statement-breakpoint
ALTER TABLE "ticket_parts" ADD COLUMN "warranty_months" integer;--> statement-breakpoint
ALTER TABLE "ticket_parts" ADD COLUMN "warranty_expires_at" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "tickets" ADD COLUMN "device_model_id" uuid;--> statement-breakpoint
ALTER TABLE "tickets" ADD COLUMN "qa_completed_by_id" text;--> statement-breakpoint
ALTER TABLE "tickets" ADD COLUMN "qa_completed_at" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "tickets" ADD COLUMN "paid_at" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "device_models" ADD CONSTRAINT "device_models_created_by_id_users_id_fk" FOREIGN KEY ("created_by_id") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "inventory_audit_logs" ADD CONSTRAINT "inventory_audit_logs_item_id_inventory_items_id_fk" FOREIGN KEY ("item_id") REFERENCES "public"."inventory_items"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "inventory_audit_logs" ADD CONSTRAINT "inventory_audit_logs_branch_id_branches_id_fk" FOREIGN KEY ("branch_id") REFERENCES "public"."branches"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "inventory_audit_logs" ADD CONSTRAINT "inventory_audit_logs_ticket_id_tickets_id_fk" FOREIGN KEY ("ticket_id") REFERENCES "public"."tickets"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "inventory_audit_logs" ADD CONSTRAINT "inventory_audit_logs_author_id_users_id_fk" FOREIGN KEY ("author_id") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "job_id_counters" ADD CONSTRAINT "job_id_counters_branch_id_branches_id_fk" FOREIGN KEY ("branch_id") REFERENCES "public"."branches"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "label_templates" ADD CONSTRAINT "label_templates_branch_id_branches_id_fk" FOREIGN KEY ("branch_id") REFERENCES "public"."branches"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "label_templates" ADD CONSTRAINT "label_templates_created_by_id_users_id_fk" FOREIGN KEY ("created_by_id") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "notifications" ADD CONSTRAINT "notifications_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "notifications" ADD CONSTRAINT "notifications_ticket_id_tickets_id_fk" FOREIGN KEY ("ticket_id") REFERENCES "public"."tickets"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "payments" ADD CONSTRAINT "payments_ticket_id_tickets_id_fk" FOREIGN KEY ("ticket_id") REFERENCES "public"."tickets"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "payments" ADD CONSTRAINT "payments_received_by_id_users_id_fk" FOREIGN KEY ("received_by_id") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "qa_reviews" ADD CONSTRAINT "qa_reviews_ticket_id_tickets_id_fk" FOREIGN KEY ("ticket_id") REFERENCES "public"."tickets"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "qa_reviews" ADD CONSTRAINT "qa_reviews_reviewer_id_users_id_fk" FOREIGN KEY ("reviewer_id") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "stock_units" ADD CONSTRAINT "stock_units_item_id_inventory_items_id_fk" FOREIGN KEY ("item_id") REFERENCES "public"."inventory_items"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "stock_units" ADD CONSTRAINT "stock_units_ticket_id_tickets_id_fk" FOREIGN KEY ("ticket_id") REFERENCES "public"."tickets"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "stock_units" ADD CONSTRAINT "stock_units_created_by_id_users_id_fk" FOREIGN KEY ("created_by_id") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "ticket_work_logs" ADD CONSTRAINT "ticket_work_logs_ticket_id_tickets_id_fk" FOREIGN KEY ("ticket_id") REFERENCES "public"."tickets"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "ticket_work_logs" ADD CONSTRAINT "ticket_work_logs_ticket_part_id_ticket_parts_id_fk" FOREIGN KEY ("ticket_part_id") REFERENCES "public"."ticket_parts"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "ticket_work_logs" ADD CONSTRAINT "ticket_work_logs_author_id_users_id_fk" FOREIGN KEY ("author_id") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "user_branches" ADD CONSTRAINT "user_branches_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "user_branches" ADD CONSTRAINT "user_branches_branch_id_branches_id_fk" FOREIGN KEY ("branch_id") REFERENCES "public"."branches"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "device_models_uq" ON "device_models" USING btree (lower("brand"),lower("device_type"),lower("model"));--> statement-breakpoint
CREATE INDEX "inventory_audit_item_idx" ON "inventory_audit_logs" USING btree ("item_id","created_at");--> statement-breakpoint
CREATE INDEX "inventory_audit_branch_idx" ON "inventory_audit_logs" USING btree ("branch_id","created_at");--> statement-breakpoint
CREATE INDEX "notifications_inbox_idx" ON "notifications" USING btree ("user_id","read_at","created_at");--> statement-breakpoint
CREATE INDEX "payments_ticket_idx" ON "payments" USING btree ("ticket_id");--> statement-breakpoint
CREATE INDEX "payments_created_idx" ON "payments" USING btree ("created_at");--> statement-breakpoint
CREATE INDEX "qa_reviews_ticket_idx" ON "qa_reviews" USING btree ("ticket_id","created_at");--> statement-breakpoint
CREATE INDEX "stock_units_item_status_idx" ON "stock_units" USING btree ("item_id","status","created_at");--> statement-breakpoint
CREATE INDEX "stock_units_batch_idx" ON "stock_units" USING btree ("batch_no");--> statement-breakpoint
CREATE INDEX "stock_units_ticket_idx" ON "stock_units" USING btree ("ticket_id");--> statement-breakpoint
CREATE INDEX "ticket_work_logs_ticket_idx" ON "ticket_work_logs" USING btree ("ticket_id","created_at");--> statement-breakpoint
CREATE INDEX "user_branches_branch_idx" ON "user_branches" USING btree ("branch_id");--> statement-breakpoint
ALTER TABLE "inventory_items" ADD CONSTRAINT "inventory_items_device_model_id_device_models_id_fk" FOREIGN KEY ("device_model_id") REFERENCES "public"."device_models"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "ticket_parts" ADD CONSTRAINT "ticket_parts_stock_unit_id_stock_units_id_fk" FOREIGN KEY ("stock_unit_id") REFERENCES "public"."stock_units"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "tickets" ADD CONSTRAINT "tickets_device_model_id_device_models_id_fk" FOREIGN KEY ("device_model_id") REFERENCES "public"."device_models"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "tickets" ADD CONSTRAINT "tickets_qa_completed_by_id_users_id_fk" FOREIGN KEY ("qa_completed_by_id") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "branches" ADD CONSTRAINT "branches_location_code_unique" UNIQUE("location_code");--> statement-breakpoint
ALTER TABLE "branches" ADD CONSTRAINT "branches_location_code_format" CHECK ("branches"."location_code" is null or "branches"."location_code" ~ '^[A-Z0-9]{2,10}$');--> statement-breakpoint
-- Hand-written: give every existing branch a Job ID location code (first letters of its name, made unique).
DO $$
DECLARE
  b record;
  base text;
  code text;
  n int;
BEGIN
  FOR b IN SELECT id, name FROM branches WHERE location_code IS NULL ORDER BY created_at LOOP
    base := upper(regexp_replace(coalesce(b.name, ''), '[^A-Za-z0-9]', '', 'g'));
    IF length(base) < 2 THEN base := 'BR' || base; END IF;
    base := left(base, 3);
    code := base;
    n := 1;
    WHILE EXISTS (SELECT 1 FROM branches WHERE location_code = code) LOOP
      n := n + 1;
      code := base || n::text;
    END LOOP;
    UPDATE branches SET location_code = code WHERE id = b.id;
  END LOOP;
END $$;--> statement-breakpoint
-- Every staff member's home branch becomes their first assigned branch.
INSERT INTO user_branches (user_id, branch_id)
SELECT id, branch_id FROM users WHERE branch_id IS NOT NULL
ON CONFLICT DO NOTHING;--> statement-breakpoint
-- Audit trails are append-only. Updates may only clear a foreign key (ON DELETE SET NULL);
-- deletes are only allowed as a cascade from a deleted parent row.
CREATE OR REPLACE FUNCTION forbid_audit_rewrite() RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE
  fks text[] := ARRAY['author_id', 'ticket_id', 'item_id', 'branch_id', 'ticket_part_id'];
BEGIN
  IF TG_OP = 'DELETE' THEN
    IF pg_trigger_depth() > 1 THEN RETURN OLD; END IF;
    RAISE EXCEPTION '% is append-only: rows cannot be deleted', TG_TABLE_NAME;
  END IF;
  IF (to_jsonb(NEW) - fks) IS DISTINCT FROM (to_jsonb(OLD) - fks) THEN
    RAISE EXCEPTION '% is append-only: rows cannot be edited', TG_TABLE_NAME;
  END IF;
  RETURN NEW;
END $$;--> statement-breakpoint
CREATE TRIGGER inventory_audit_logs_append_only BEFORE UPDATE OR DELETE ON inventory_audit_logs
  FOR EACH ROW EXECUTE FUNCTION forbid_audit_rewrite();--> statement-breakpoint
CREATE TRIGGER inventory_movements_append_only BEFORE UPDATE OR DELETE ON inventory_movements
  FOR EACH ROW EXECUTE FUNCTION forbid_audit_rewrite();--> statement-breakpoint
CREATE TRIGGER ticket_work_logs_append_only BEFORE UPDATE OR DELETE ON ticket_work_logs
  FOR EACH ROW EXECUTE FUNCTION forbid_audit_rewrite();--> statement-breakpoint
CREATE TRIGGER qa_reviews_append_only BEFORE UPDATE OR DELETE ON qa_reviews
  FOR EACH ROW EXECUTE FUNCTION forbid_audit_rewrite();--> statement-breakpoint
CREATE TRIGGER payments_append_only BEFORE UPDATE OR DELETE ON payments
  FOR EACH ROW EXECUTE FUNCTION forbid_audit_rewrite();--> statement-breakpoint
-- Same as 0002: the app connects as the owner; RLS with no policies shuts out the public API roles.
ALTER TABLE "device_models" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "inventory_audit_logs" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "job_id_counters" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "label_templates" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "notifications" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "payments" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "qa_reviews" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "stock_units" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "ticket_work_logs" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "user_branches" ENABLE ROW LEVEL SECURITY;
--> statement-breakpoint
-- Component categories: "Screen" is now "Display".
UPDATE "inventory_items" SET "category" = 'Display' WHERE "category" = 'Screen';
