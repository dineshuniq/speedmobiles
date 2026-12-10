CREATE TABLE "inventory_item_devices" (
	"item_id" uuid NOT NULL,
	"device_model_id" uuid NOT NULL,
	CONSTRAINT "inventory_item_devices_item_id_device_model_id_pk" PRIMARY KEY("item_id","device_model_id")
);
--> statement-breakpoint
ALTER TABLE "inventory_item_devices" ADD CONSTRAINT "inventory_item_devices_item_id_inventory_items_id_fk" FOREIGN KEY ("item_id") REFERENCES "public"."inventory_items"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "inventory_item_devices" ADD CONSTRAINT "inventory_item_devices_device_model_id_device_models_id_fk" FOREIGN KEY ("device_model_id") REFERENCES "public"."device_models"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "inventory_item_devices_device_idx" ON "inventory_item_devices" USING btree ("device_model_id");--> statement-breakpoint
ALTER TABLE "inventory_item_devices" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
-- Every part already filed under a device fits that device.
INSERT INTO "inventory_item_devices" ("item_id", "device_model_id")
  SELECT "id", "device_model_id" FROM "inventory_items" WHERE "device_model_id" IS NOT NULL
  ON CONFLICT DO NOTHING;--> statement-breakpoint
-- Keep the main device in the list whenever it is set (imports, merges, quick links).
CREATE OR REPLACE FUNCTION "inventory_item_main_device"() RETURNS trigger AS $$
BEGIN
  IF NEW."device_model_id" IS NOT NULL THEN
    INSERT INTO "inventory_item_devices" ("item_id", "device_model_id") VALUES (NEW."id", NEW."device_model_id") ON CONFLICT DO NOTHING;
  END IF;
  RETURN NEW;
END $$ LANGUAGE plpgsql;--> statement-breakpoint
CREATE TRIGGER "inventory_item_main_device_trg" AFTER INSERT OR UPDATE OF "device_model_id" ON "inventory_items"
  FOR EACH ROW EXECUTE FUNCTION "inventory_item_main_device"();
