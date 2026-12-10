import "server-only";
import { and, asc, count, desc, eq, ilike, inArray, lte, or, sql, type SQL } from "drizzle-orm";
import { alias } from "drizzle-orm/pg-core";
import { db } from "@/db";
import { branches, customers, deviceModels, inventoryAuditLogs, inventoryItems, inventoryMovements, stockUnits, ticketParts, tickets, users } from "@/db/schema";
import { fitScore } from "@/lib/inventory";

/** Device models a part fits, as JSON (from inventory_item_devices). */
const fitsJson = sql<{ id: string; brand: string; deviceType: string; model: string }[]>`coalesce((
  select json_agg(json_build_object('id', dm.id, 'brand', dm.brand, 'deviceType', dm.device_type, 'model', dm.model) order by dm.brand, dm.device_type, dm.model)
  from inventory_item_devices f join device_models dm on dm.id = f.device_model_id where f.item_id = inventory_items.id), '[]'::json)`;
const fitsDevice = (id: string) => sql`exists (select 1 from inventory_item_devices f where f.item_id = inventory_items.id and f.device_model_id = ${id})`;
import { deviceLabel } from "../services/devices";

export type InventoryFilter = {
  branchId?: string | null;
  /** Viewer's branch scope (null = all). */
  branchIds?: string[] | null;
  q?: string;
  kind?: "component" | "device" | null;
  category?: string | null;
  deviceModelId?: string | null;
  low?: boolean;
  includeInactive?: boolean;
};

const scoped = (ids: string[] | null | undefined): SQL | undefined => (ids == null ? undefined : ids.length ? inArray(inventoryItems.branchId, ids) : sql`false`);

export async function listInventory(f: InventoryFilter = {}) {
  const where: (SQL | undefined)[] = [scoped(f.branchIds)];
  if (f.branchId) where.push(eq(inventoryItems.branchId, f.branchId));
  if (f.kind) where.push(eq(inventoryItems.kind, f.kind));
  if (f.category) where.push(eq(inventoryItems.category, f.category));
  if (f.deviceModelId) where.push(fitsDevice(f.deviceModelId));
  if (!f.includeInactive) where.push(eq(inventoryItems.isActive, true));
  if (f.low) where.push(lte(inventoryItems.quantity, inventoryItems.reorderLevel));
  const q = f.q?.trim();
  if (q) {
    const like = `%${q.replace(/[%_]/g, "\\$&")}%`;
    where.push(
      or(
        ilike(inventoryItems.name, like),
        ilike(inventoryItems.compatibleWith, like),
        ilike(inventoryItems.category, like),
        ilike(inventoryItems.sku, like),
        ilike(inventoryItems.brand, like),
        sql`exists (select 1 from inventory_item_devices f join device_models dm on dm.id = f.device_model_id where f.item_id = inventory_items.id and (dm.brand || ' ' || dm.device_type || ' ' || dm.model) ilike ${like})`,
        sql`exists (select 1 from ${stockUnits} su where su.item_id = ${inventoryItems.id} and (su.product_code ilike ${like} or su.batch_no ilike ${like}))`,
      ),
    );
  }
  const rows = await db
    .select({
      id: inventoryItems.id,
      kind: inventoryItems.kind,
      name: inventoryItems.name,
      category: inventoryItems.category,
      brand: inventoryItems.brand,
      compatibleWith: inventoryItems.compatibleWith,
      grade: inventoryItems.grade,
      sku: inventoryItems.sku,
      location: inventoryItems.location,
      costPrice: inventoryItems.costPrice,
      sellPrice: inventoryItems.sellPrice,
      quantity: inventoryItems.quantity,
      reorderLevel: inventoryItems.reorderLevel,
      isActive: inventoryItems.isActive,
      branchId: inventoryItems.branchId,
      branchName: branches.name,
      updatedAt: inventoryItems.updatedAt,
      deviceModelId: inventoryItems.deviceModelId,
      deviceBrand: deviceModels.brand,
      deviceType: deviceModels.deviceType,
      deviceModel: deviceModels.model,
      fits: fitsJson,
      batches: sql<number>`(select count(distinct su.batch_no)::int from ${stockUnits} su where su.item_id = ${inventoryItems.id} and su.status = 'in_stock')`,
    })
    .from(inventoryItems)
    .innerJoin(branches, eq(branches.id, inventoryItems.branchId))
    .leftJoin(deviceModels, eq(deviceModels.id, inventoryItems.deviceModelId))
    .where(and(...where))
    // Low stock floats to the top, then by category and name.
    .orderBy(sql`(${inventoryItems.quantity} <= ${inventoryItems.reorderLevel}) desc`, asc(inventoryItems.category), asc(inventoryItems.name))
    .limit(800);
  return rows.map((r) => ({
    ...r,
    deviceLabel: r.deviceBrand && r.deviceType && r.deviceModel ? deviceLabel({ brand: r.deviceBrand, deviceType: r.deviceType, model: r.deviceModel }) : null,
    fits: r.fits.map((d) => ({ ...d, label: deviceLabel(d) })),
  }));
}

export type InventoryRow = Awaited<ReturnType<typeof listInventory>>[number];

/** Category → Device → items, for the categorised inventory view. */
export function groupInventory(rows: InventoryRow[]) {
  const byCat = new Map<string, Map<string, { label: string; deviceModelId: string | null; items: InventoryRow[] }>>();
  for (const r of rows) {
    const cat = byCat.get(r.category) ?? new Map();
    byCat.set(r.category, cat);
    const key = r.deviceModelId ?? "_generic";
    const g = cat.get(key) ?? { label: r.deviceLabel ?? "Generic / other devices", deviceModelId: r.deviceModelId, items: [] };
    g.items.push(r);
    cat.set(key, g);
  }
  return [...byCat.entries()].map(([category, devices]) => {
    const groups = [...devices.values()].sort((a, b) => (a.deviceModelId ? 0 : 1) - (b.deviceModelId ? 0 : 1) || a.label.localeCompare(b.label));
    const items = groups.flatMap((g) => g.items);
    return { category, groups, units: items.reduce((a, r) => a + r.quantity, 0), low: items.filter((r) => r.quantity <= r.reorderLevel).length, count: items.length };
  });
}

export async function getInventoryItem(id: string) {
  const item = await db.query.inventoryItems.findFirst({
    where: eq(inventoryItems.id, id),
    with: { branch: { columns: { id: true, name: true } }, deviceModel: true, fits: { with: { deviceModel: true } } },
  });
  if (!item) return null;
  const [movements, units, audit] = await Promise.all([
    db
      .select({
        id: inventoryMovements.id,
        change: inventoryMovements.change,
        quantityAfter: inventoryMovements.quantityAfter,
        reason: inventoryMovements.reason,
        note: inventoryMovements.note,
        createdAt: inventoryMovements.createdAt,
        author: users.name,
        ticketId: tickets.id,
        jobSheetNo: tickets.jobSheetNo,
      })
      .from(inventoryMovements)
      .leftJoin(users, eq(users.id, inventoryMovements.authorId))
      .leftJoin(tickets, eq(tickets.id, inventoryMovements.ticketId))
      .where(eq(inventoryMovements.itemId, id))
      .orderBy(desc(inventoryMovements.createdAt))
      .limit(60),
    db
      .select({
        id: stockUnits.id,
        productCode: stockUnits.productCode,
        batchNo: stockUnits.batchNo,
        supplier: stockUnits.supplier,
        purchaseDate: stockUnits.purchaseDate,
        warrantyMonths: stockUnits.warrantyMonths,
        costPrice: stockUnits.costPrice,
        status: stockUnits.status,
        usedAt: stockUnits.usedAt,
        ticketId: stockUnits.ticketId,
        jobSheetNo: tickets.jobSheetNo,
        createdAt: stockUnits.createdAt,
      })
      .from(stockUnits)
      .leftJoin(tickets, eq(tickets.id, stockUnits.ticketId))
      .where(eq(stockUnits.itemId, id))
      .orderBy(sql`${stockUnits.status} = 'in_stock' desc`, asc(stockUnits.createdAt))
      .limit(300),
    db
      .select({ id: inventoryAuditLogs.id, action: inventoryAuditLogs.action, summary: inventoryAuditLogs.summary, createdAt: inventoryAuditLogs.createdAt, author: users.name })
      .from(inventoryAuditLogs)
      .leftJoin(users, eq(users.id, inventoryAuditLogs.authorId))
      .where(eq(inventoryAuditLogs.itemId, id))
      .orderBy(desc(inventoryAuditLogs.createdAt))
      .limit(60),
  ]);
  const untracked = Math.max(0, item.quantity - units.filter((u) => u.status === "in_stock").length);
  return { ...item, movements, units, audit, untracked };
}

export type InventoryDetail = NonNullable<Awaited<ReturnType<typeof getInventoryItem>>>;

/** Components in the job's branch, best fits for the device first (parts picker). */
export async function inventoryForTicket(t: { branchId: string; brand: string; deviceType: string; model: string; deviceModelId?: string | null }) {
  const rows = await db
    .select({
      id: inventoryItems.id,
      name: inventoryItems.name,
      category: inventoryItems.category,
      brand: inventoryItems.brand,
      compatibleWith: inventoryItems.compatibleWith,
      grade: inventoryItems.grade,
      location: inventoryItems.location,
      sellPrice: inventoryItems.sellPrice,
      quantity: inventoryItems.quantity,
      fitsJob: t.deviceModelId ? sql<boolean>`${fitsDevice(t.deviceModelId)}` : sql<boolean>`false`,
    })
    .from(inventoryItems)
    .where(and(eq(inventoryItems.branchId, t.branchId), eq(inventoryItems.isActive, true), eq(inventoryItems.kind, "component")))
    .limit(400);
  return rows
    // Linked to the job's device model = exact fit; otherwise fall back to matching the text.
    .map(({ fitsJob, ...r }) => ({ ...r, fit: fitsJob ? 3 : fitScore(r, t) }))
    .sort((a, b) => b.fit - a.fit || Number(b.quantity > 0) - Number(a.quantity > 0) || a.category.localeCompare(b.category) || a.name.localeCompare(b.name));
}

export type PickerItem = Awaited<ReturnType<typeof inventoryForTicket>>[number];

/** Items at or below their reorder level (badges / Pulse). */
export async function lowStockCount(scope: string[] | null = null) {
  const [{ n }] = await db
    .select({ n: count() })
    .from(inventoryItems)
    .where(and(eq(inventoryItems.isActive, true), lte(inventoryItems.quantity, inventoryItems.reorderLevel), scoped(scope)));
  return n;
}

/**
 * Product code (or batch number) trace: purchase, supplier, batch, warranty and the
 * customer job that consumed it.
 */
export async function traceProductCode(code: string, scope: string[] | null) {
  const c = code.trim().toUpperCase();
  if (c.length < 3) return [];
  const creator = alias(users, "creator");
  const fitter = alias(users, "fitter");
  const rows = await db
    .select({
      id: stockUnits.id,
      productCode: stockUnits.productCode,
      batchNo: stockUnits.batchNo,
      supplier: stockUnits.supplier,
      purchaseDate: stockUnits.purchaseDate,
      warrantyMonths: stockUnits.warrantyMonths,
      costPrice: stockUnits.costPrice,
      status: stockUnits.status,
      usedAt: stockUnits.usedAt,
      receivedAt: stockUnits.createdAt,
      receivedBy: creator.name,
      itemId: inventoryItems.id,
      itemName: inventoryItems.name,
      category: inventoryItems.category,
      branchName: branches.name,
      ticketId: tickets.id,
      jobSheetNo: tickets.jobSheetNo,
      jobStage: tickets.stage,
      deliveredAt: tickets.deliveredAt,
      customerName: customers.name,
      customerMobile: customers.mobile,
      partWarrantyMonths: ticketParts.warrantyMonths,
      partWarrantyExpiresAt: ticketParts.warrantyExpiresAt,
      fittedBy: fitter.name,
    })
    .from(stockUnits)
    .innerJoin(inventoryItems, eq(inventoryItems.id, stockUnits.itemId))
    .innerJoin(branches, eq(branches.id, inventoryItems.branchId))
    .leftJoin(creator, eq(creator.id, stockUnits.createdById))
    .leftJoin(tickets, eq(tickets.id, stockUnits.ticketId))
    .leftJoin(customers, eq(customers.id, tickets.customerId))
    .leftJoin(ticketParts, eq(ticketParts.stockUnitId, stockUnits.id))
    .leftJoin(fitter, eq(fitter.id, ticketParts.addedById))
    .where(and(or(eq(stockUnits.productCode, c), eq(stockUnits.batchNo, c)), scoped(scope)))
    .orderBy(asc(stockUnits.createdAt))
    .limit(200);
  return rows.map((r) => ({
    ...r,
    supplierWarrantyUntil: r.purchaseDate && r.warrantyMonths ? new Date(new Date(r.purchaseDate).setMonth(r.purchaseDate.getMonth() + r.warrantyMonths)) : null,
  }));
}

export type TraceRow = Awaited<ReturnType<typeof traceProductCode>>[number];

/** Inventory-wide audit trail for the viewer's branches. */
export async function listInventoryAudit(scope: string[] | null, limit = 200) {
  return db
    .select({
      id: inventoryAuditLogs.id,
      action: inventoryAuditLogs.action,
      summary: inventoryAuditLogs.summary,
      createdAt: inventoryAuditLogs.createdAt,
      author: users.name,
      itemId: inventoryAuditLogs.itemId,
      ticketId: inventoryAuditLogs.ticketId,
      branchName: branches.name,
    })
    .from(inventoryAuditLogs)
    .leftJoin(users, eq(users.id, inventoryAuditLogs.authorId))
    .leftJoin(branches, eq(branches.id, inventoryAuditLogs.branchId))
    .where(scope === null ? undefined : scope.length ? inArray(inventoryAuditLogs.branchId, scope) : sql`false`)
    .orderBy(desc(inventoryAuditLogs.createdAt))
    .limit(limit);
}

export type DeviceStockGroup = {
  deviceModelId: string | null;
  label: string;
  brand: string;
  count: number;
  units: number;
  low: number;
  categories: { category: string; items: InventoryRow[] }[];
};

/** Device model → component category → items: the device-first inventory view. Unlinked parts come last. */
export function groupByDevice(rows: InventoryRow[]): DeviceStockGroup[] {
  const byDevice = new Map<string, InventoryRow[]>();
  const labels = new Map<string, { label: string; brand: string }>();
  // A part that fits several models shows under each of them.
  for (const r of rows) {
    for (const d of r.fits.length ? r.fits : [null]) {
      const key = d?.id ?? "_none";
      if (d) labels.set(d.id, { label: d.label, brand: d.brand });
      byDevice.set(key, [...(byDevice.get(key) ?? []), r]);
    }
  }
  const groups = [...byDevice.entries()].map(([key, items]) => {
    const cats = new Map<string, InventoryRow[]>();
    for (const r of items) cats.set(r.category, [...(cats.get(r.category) ?? []), r]);
    return {
      deviceModelId: key === "_none" ? null : key,
      label: key === "_none" ? "Not linked to a device model" : (labels.get(key)?.label ?? "Device"),
      brand: key === "_none" ? "" : (labels.get(key)?.brand ?? ""),
      count: items.length,
      units: items.reduce((a, r) => a + r.quantity, 0),
      low: items.filter((r) => r.quantity <= r.reorderLevel).length,
      categories: [...cats.entries()].sort(([a], [b]) => a.localeCompare(b)).map(([category, items]) => ({ category, items })),
    };
  });
  return groups.sort((a, b) => (a.deviceModelId ? 0 : 1) - (b.deviceModelId ? 0 : 1) || a.brand.localeCompare(b.brand) || a.label.localeCompare(b.label, undefined, { numeric: true }));
}
