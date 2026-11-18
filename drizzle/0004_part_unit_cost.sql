ALTER TABLE "ticket_parts" ADD COLUMN "unit_cost" integer;--> statement-breakpoint
-- Backfill cost for parts already fitted from stock (best available: current cost price).
UPDATE "ticket_parts" tp SET "unit_cost" = ii."cost_price" FROM "inventory_items" ii WHERE tp."inventory_item_id" = ii."id" AND tp."unit_cost" IS NULL;
