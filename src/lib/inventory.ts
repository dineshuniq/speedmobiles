/** Inventory constants shared by web forms, server and API (pure module). */

export const INVENTORY_CATEGORIES = [
  "Display",
  "Battery",
  "Charging port",
  "Camera",
  "Speaker / mic",
  "Back glass",
  "Housing / frame",
  "Board / IC",
  "Keyboard / trackpad",
  "Accessory",
  "Device",
  "Other",
] as const;

export const PART_GRADES = ["Original", "OEM", "High copy", "Refurbished"] as const;

export const MOVEMENT_LABEL = {
  stock_in: "Stock in",
  used: "Used on job",
  returned: "Returned from job",
  adjustment: "Adjustment",
  transferred: "Moved between branches",
} as const;

/**
 * How well a stock item fits a job's device. 3 = names the exact model
 * ("iPhone 13"), 2 = mentions the model token, 1 = same brand, 0 = no signal.
 * Generic items (cables, adhesive) with no compatibility text score 0 and sort last.
 */
export function fitScore(
  item: { name: string; compatibleWith: string | null; brand: string | null },
  device: { brand: string; deviceType: string; model: string },
) {
  const hay = `${item.name} ${item.compatibleWith ?? ""}`.toLowerCase();
  const model = device.model.trim().toLowerCase();
  const full = `${device.deviceType} ${device.model}`.trim().toLowerCase();
  const generic = ["phone", "tablet", "laptop", "watch"].includes(device.deviceType.toLowerCase());
  const branded = `${device.brand} ${device.model}`.toLowerCase();
  if (model && (hay.includes(full) || (generic && hay.includes(branded)))) return 3;
  if (model && new RegExp(`(^|[^a-z0-9])${model.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}([^a-z0-9]|$)`).test(hay)) return 2;
  if (item.brand && item.brand.toLowerCase() === device.brand.toLowerCase()) return 1;
  return 0;
}
export const IMPORT_COLUMNS = [
  "category",
  "brand",
  "device",
  "model",
  "name",
  "grade",
  "sku",
  "location",
  "cost_price",
  "sell_price",
  "reorder_level",
  "quantity",
  "batch_no",
  "product_codes",
  "supplier",
  "purchase_date",
  "warranty_months",
  "branch",
] as const;
