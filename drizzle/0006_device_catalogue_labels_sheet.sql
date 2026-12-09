DROP INDEX "device_models_uq";--> statement-breakpoint
ALTER TABLE "device_models" ADD COLUMN "norm_key" text GENERATED ALWAYS AS (upper(regexp_replace(brand || device_type || model, '\s+', '', 'g'))) STORED NOT NULL;--> statement-breakpoint
ALTER TABLE "device_models" ADD COLUMN "updated_at" timestamp with time zone DEFAULT now() NOT NULL;--> statement-breakpoint
ALTER TABLE "label_templates" ADD COLUMN "labels_across" integer DEFAULT 1 NOT NULL;--> statement-breakpoint
ALTER TABLE "label_templates" ADD COLUMN "labels_down" integer DEFAULT 1 NOT NULL;--> statement-breakpoint
ALTER TABLE "label_templates" ADD COLUMN "col_gap_mm" double precision DEFAULT 2 NOT NULL;--> statement-breakpoint
ALTER TABLE "label_templates" ADD COLUMN "row_gap_mm" double precision DEFAULT 2 NOT NULL;--> statement-breakpoint
ALTER TABLE "tickets" ADD COLUMN "device_account_enc" text;--> statement-breakpoint
-- Tidy spacing, then fold duplicates (same device once case and spaces are ignored) into the oldest entry.
UPDATE "device_models" SET "brand" = regexp_replace(btrim("brand"), '\s+', ' ', 'g'), "device_type" = regexp_replace(btrim("device_type"), '\s+', ' ', 'g'), "model" = regexp_replace(btrim("model"), '\s+', ' ', 'g');--> statement-breakpoint
CREATE TEMP TABLE "_device_dupes" AS
  SELECT "id" AS "dupe_id", first_value("id") OVER (PARTITION BY "norm_key" ORDER BY "created_at", "id") AS "keep_id"
  FROM "device_models";--> statement-breakpoint
DELETE FROM "_device_dupes" WHERE "dupe_id" = "keep_id";--> statement-breakpoint
UPDATE "tickets" t SET "device_model_id" = d."keep_id" FROM "_device_dupes" d WHERE t."device_model_id" = d."dupe_id";--> statement-breakpoint
UPDATE "inventory_items" i SET "device_model_id" = d."keep_id" FROM "_device_dupes" d WHERE i."device_model_id" = d."dupe_id";--> statement-breakpoint
DELETE FROM "device_models" WHERE "id" IN (SELECT "dupe_id" FROM "_device_dupes");--> statement-breakpoint
DROP TABLE "_device_dupes";--> statement-breakpoint
CREATE UNIQUE INDEX "device_models_norm_key_uq" ON "device_models" USING btree ("norm_key");--> statement-breakpoint
ALTER TABLE "label_templates" ADD CONSTRAINT "label_templates_grid" CHECK ("label_templates"."labels_across" between 1 and 4 and "label_templates"."labels_down" between 1 and 6);