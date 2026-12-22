"use server";

import { and, count, eq, ne } from "drizzle-orm";
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { z } from "zod";
import { NO_INFO } from "@/lib/job-sheet";
import { db } from "@/db";
import { deviceModels, inventoryAuditLogs, inventoryItemDevices, inventoryItems, inventoryMovements, stockUnits, ticketParts } from "@/db/schema";
import { deviceLabel } from "@/lib/devices";
import { STOCK_ADMIN_ROLES, STOCK_EDIT_ROLES, STOCK_ROLES } from "@/lib/permissions";
import { amountError, formatINR, isRealDate, rupeesToPaise } from "@/lib/utils";
import { getActor } from "../access";
import { DeviceError, findOrCreateDeviceModel, setItemDevices } from "../services/devices";
import { canEditDetails, canEditStock, canManageStock, fitStockOnTicket, importInventoryCore, moveStockCore, stockInCore, stockInTx, StockError, writeOffCore, type ImportResult } from "../services/inventory";
import type { ActionState } from "./tickets";

const opt = z
  .string()
  .trim()
  .transform((v) => v || null);

const amountText = z.string().superRefine((v, ctx) => {
  const message = amountError(v);
  if (message) ctx.addIssue({ code: "custom", message });
});

const itemSchema = z.object({
  branchId: z.string().uuid("Choose a branch."),
  kind: z.enum(["component", "device"]),
  name: z.string().trim().min(2, "Enter a name."),
  category: z.string().trim().min(1, "Choose a category."),
  brand: opt,
  deviceModelId: opt.refine((v) => !v || /^[0-9a-f-]{36}$/i.test(v), "Pick a device."),
  compatibleWith: opt,
  grade: opt,
  sku: opt.transform((v) => v?.toUpperCase() ?? null),
  location: opt,
  costPrice: amountText,
  sellPrice: amountText,
  reorderLevel: z.coerce.number().int().min(0, "0 or more."),
  initialQuantity: z.coerce.number().int().min(0, "0 or more.").max(500, "500 at most.").optional(),
  batchNo: opt,
  supplier: opt,
  notes: opt,
});

const FIELD_LABEL: Record<string, string> = { costPrice: "cost", sellPrice: "selling price", reorderLevel: "low stock level", compatibleWith: "fits", deviceModelId: "device model", sku: "SKU", branchId: "branch" };
/** "selling price ₹900 → ₹950" for the audit log; ids are named but not printed. */
const describeChange = ([k, v]: [string, { from: unknown; to: unknown }]) => {
  const label = FIELD_LABEL[k] ?? k;
  if (k === "deviceModelId" || k === "branchId") return label;
  const show = (x: unknown) => (x == null || x === "" ? "none" : k === "costPrice" || k === "sellPrice" ? formatINR(Number(x)) : String(x));
  return `${label} ${show(v.from)} → ${show(v.to)}`;
};

const s = (f: FormData, k: string) => String(f.get(k) ?? "");
const refresh = () => revalidatePath("/", "layout");

/** Create (id = null) or edit an item. Quantity is never edited here — use stock in / write off. */
export async function saveInventoryItemCore(id: string | null, form: FormData): Promise<ActionState & { id?: string }> {
  const actor = await getActor(...(id ? STOCK_EDIT_ROLES : STOCK_ROLES));
  const p = itemSchema.safeParse({
    ...Object.fromEntries(Object.keys(itemSchema.shape).map((k) => [k, s(form, k)])),
    initialQuantity: s(form, "initialQuantity") || "0",
    reorderLevel: s(form, "reorderLevel") || "0",
  });
  if (!p.success) return { ok: false, message: "Please fix the highlighted fields.", errors: z.flattenError(p.error).fieldErrors };
  const { initialQuantity, costPrice, sellPrice, batchNo, supplier, ...d } = p.data;
  if (!canManageStock(actor, d.branchId)) return { ok: false, message: "You can't manage stock at that branch." };
  if (initialQuantity && !batchNo) return { ok: false, message: "Opening stock needs a batch number.", errors: { batchNo: ["Required with opening stock."] } };
  // The web form sends the full list of models the part fits (deviceModelIds); older clients send one deviceModelId.
  const multi = form.has("deviceModelsSent");
  const fitIds = multi ? form.getAll("deviceModelIds").map(String).filter((v) => /^[0-9a-f-]{36}$/i.test(v)) : [];
  // Universal stock (cables, tools) may fit everything, so only real parts must name their models.
  if (multi && d.kind === "component" && !["Accessory", "Other"].includes(d.category) && !fitIds.length)
    return { ok: false, message: "Pick at least one device model this part fits.", errors: { deviceModelIds: ["Pick the models it fits, e.g. iPhone 12 and iPhone 12 Pro."] } };
  const { deviceModelId, compatibleWith, ...rest } = d;
  const values = { ...rest, ...(!multi && { deviceModelId, compatibleWith }), costPrice: rupeesToPaise(costPrice), sellPrice: rupeesToPaise(sellPrice) };

  if (id) {
    const cur = await db.query.inventoryItems.findFirst({ where: eq(inventoryItems.id, id) });
    if (!cur || !canEditDetails(actor, cur.branchId)) return { ok: false, message: "Item not found." };
  }
  if (d.sku) {
    const clash = await db.query.inventoryItems.findFirst({
      where: and(eq(inventoryItems.branchId, d.branchId), eq(inventoryItems.sku, d.sku), id ? ne(inventoryItems.id, id) : undefined),
      columns: { name: true },
    });
    if (clash) return { ok: false, message: `SKU already used by “${clash.name}”.`, errors: { sku: ["Already in use at this branch."] } };
  }

  try {
    if (id) {
      await db.transaction(async (tx) => {
        const before = await tx.query.inventoryItems.findFirst({ where: eq(inventoryItems.id, id) });
        await tx.update(inventoryItems).set(values).where(eq(inventoryItems.id, id));
        if (multi) {
          const beforeFits = (await tx.query.inventoryItemDevices.findMany({ where: eq(inventoryItemDevices.itemId, id) })).map((f) => f.deviceModelId).sort();
          const fits = await setItemDevices(tx, id, fitIds);
          if (beforeFits.join() !== [...fitIds].sort().join())
            await tx.insert(inventoryAuditLogs).values({ action: "item_updated", itemId: id, branchId: d.branchId, summary: `${d.name} now fits ${fits.map(deviceLabel).join(", ") || "no device model"}`, details: { fits: fitIds }, authorId: actor.id });
        }
        const changed = Object.fromEntries(
          Object.entries(values).filter(([k, v]) => (before as Record<string, unknown>)[k] !== v).map(([k, v]) => [k, { from: (before as Record<string, unknown>)[k] ?? null, to: v }]),
        );
        if (Object.keys(changed).length) {
          await tx.insert(inventoryAuditLogs).values({ action: "item_updated", itemId: id, branchId: d.branchId, summary: `Edited ${d.name}: ${Object.entries(changed).map(describeChange).join(", ")}`, details: changed, authorId: actor.id });
        }
      });
      refresh();
      return { ok: true, message: "Item saved.", id };
    }
    const created = await db.transaction(async (tx) => {
      const [row] = await tx.insert(inventoryItems).values({ ...values, quantity: 0 }).returning({ id: inventoryItems.id });
      if (multi) await setItemDevices(tx, row.id, fitIds);
      await tx.insert(inventoryAuditLogs).values({ action: "item_created", itemId: row.id, branchId: d.branchId, summary: `Created ${d.name}`, details: values, authorId: actor.id });
      if (initialQuantity) {
        await stockInTx(tx, actor, row.id, { quantity: initialQuantity, batchNo: batchNo!, supplier, note: "Opening stock" });
      }
      return row.id;
    });
    refresh();
    return { ok: true, message: "Item added.", id: created };
  } catch (e) {
    if (e instanceof StockError || e instanceof DeviceError) return { ok: false, message: e.message };
    throw e;
  }
}

export async function saveInventoryItem(id: string | null, _prev: ActionState, form: FormData): Promise<ActionState> {
  const r = await saveInventoryItemCore(id, form);
  if (r?.ok && !id && r.id) redirect(`/manage/inventory/${r.id}`);
  return r;
}

/** Receive stock: quantity + batch number (+ optional product codes, one per line). */
export async function receiveStock(itemId: string, _prev: ActionState, form: FormData): Promise<ActionState> {
  const actor = await getActor(...STOCK_ROLES);
  const qty = Number(s(form, "quantity"));
  const codes = s(form, "productCodes")
    .split(/[\n,;]+/)
    .map((c) => c.trim())
    .filter(Boolean);
  const date = s(form, "purchaseDate").trim();
  if (date && !isRealDate(date)) return { ok: false, message: "That purchase date isn’t on the calendar.", errors: { purchaseDate: ["Check the date."] } };
  const badCost = amountError(form.get("costPrice"));
  if (badCost) return { ok: false, message: badCost, errors: { costPrice: [badCost] } };
  try {
    const r = await stockInCore(actor, itemId, {
      quantity: qty,
      batchNo: s(form, "batchNo"),
      supplier: s(form, "supplier").trim() || null,
      purchaseDate: /^\d{4}-\d{2}-\d{2}$/.test(date) ? new Date(`${date}T12:00:00+05:30`) : null,
      warrantyMonths: s(form, "warrantyMonths") ? Number(s(form, "warrantyMonths")) : null,
      costPrice: rupeesToPaise(form.get("costPrice")),
      productCodes: codes,
      note: s(form, "note").trim() || null,
    });
    refresh();
    return { ok: true, message: `+${qty} received · now ${r.quantity} in stock. Codes: ${r.codes.slice(0, 3).join(", ")}${r.codes.length > 3 ? "…" : ""}` };
  } catch (e) {
    if (e instanceof StockError) return { ok: false, message: e.message };
    throw e;
  }
}

/** Correct the count downwards (damage, loss); oldest traced units are written off. */
export async function writeOffStock(itemId: string, _prev: ActionState, form: FormData): Promise<ActionState> {
  const actor = await getActor(...STOCK_ADMIN_ROLES);
  const qty = Math.abs(Number(s(form, "quantity")));
  const note = s(form, "note").trim() || NO_INFO;
  try {
    const after = await writeOffCore(actor, itemId, qty, note);
    refresh();
    return { ok: true, message: `−${qty} · now ${after} in stock.` };
  } catch (e) {
    if (e instanceof StockError) return { ok: false, message: e.message };
    throw e;
  }
}

export async function setInventoryActive(itemId: string, active: boolean): Promise<ActionState> {
  const actor = await getActor(...STOCK_ADMIN_ROLES);
  const item = await db.query.inventoryItems.findFirst({ where: eq(inventoryItems.id, itemId), columns: { branchId: true, name: true } });
  if (!item || !canEditStock(actor, item.branchId)) return { ok: false, message: "Item not found." };
  await db.transaction(async (tx) => {
    await tx.update(inventoryItems).set({ isActive: active }).where(eq(inventoryItems.id, itemId));
    await tx.insert(inventoryAuditLogs).values({ action: active ? "item_activated" : "item_deactivated", itemId, branchId: item.branchId, summary: `${active ? "Reactivated" : "Deactivated"} ${item.name}`, authorId: actor.id });
  });
  refresh();
  return { ok: true, message: active ? "Item reactivated." : "Item hidden from the parts picker." };
}

/** Hard delete only if the item never had stock or was never fitted; otherwise deactivate to keep the audit trail. */
export async function deleteInventoryItem(itemId: string): Promise<ActionState> {
  const actor = await getActor(...STOCK_ADMIN_ROLES);
  const item = await db.query.inventoryItems.findFirst({ where: eq(inventoryItems.id, itemId), columns: { branchId: true } });
  if (!item || !canEditStock(actor, item.branchId)) return { ok: false, message: "Item not found." };
  const [[{ n }], [{ m }], [{ u }]] = await Promise.all([
    db.select({ n: count() }).from(ticketParts).where(eq(ticketParts.inventoryItemId, itemId)),
    db.select({ m: count() }).from(inventoryMovements).where(eq(inventoryMovements.itemId, itemId)),
    db.select({ u: count() }).from(stockUnits).where(eq(stockUnits.itemId, itemId)),
  ]);
  if (n || m || u) return { ok: false, message: "This item has stock history — deactivate it instead so the audit trail stays intact." };
  await db.delete(inventoryItems).where(eq(inventoryItems.id, itemId));
  refresh();
  redirect("/manage/inventory");
}

/** Move units to another branch: a count (oldest first) or scanned product codes, one per line. */
export async function moveStock(itemId: string, _prev: ActionState, form: FormData): Promise<ActionState> {
  const actor = await getActor(...STOCK_ROLES);
  const codes = s(form, "productCodes").split(/[\n,;]+/).map((c) => c.trim()).filter(Boolean);
  try {
    const r = await moveStockCore(actor, itemId, { toBranchId: s(form, "toBranchId"), quantity: Number(s(form, "quantity") || 0), productCodes: codes, note: s(form, "note") || null });
    refresh();
    return { ok: true, message: `Moved ${r.moved} to ${r.toBranch} · ${r.left} left here.` };
  } catch (e) {
    if (e instanceof StockError) return { ok: false, message: e.message };
    throw e;
  }
}

/** Technician / front desk: fit a stocked part on a job sheet (optionally a scanned product code). */
export async function fitInventoryPart(ticketId: string, _prev: ActionState, form: FormData): Promise<ActionState> {
  const actor = await getActor();
  try {
    const r = await fitStockOnTicket(actor, ticketId, s(form, "itemId"), Number(s(form, "quantity") || 1), s(form, "productCode") || null);
    refresh();
    return { ok: true, message: `${r.name} added${r.codes.length ? ` (${r.codes.join(", ")})` : ""} · ${r.left} left in stock.` };
  } catch (e) {
    if (e instanceof StockError) return { ok: false, message: e.message };
    if (e instanceof Error && !("digest" in e)) return { ok: false, message: e.message };
    throw e;
  }
}

/** Bulk import rows parsed from .xlsx / .csv in the browser. */
export async function importInventory(rows: Record<string, unknown>[], branchId: string | null): Promise<ImportResult> {
  const actor = await getActor(...STOCK_ROLES);
  const r = await importInventoryCore(actor, rows, branchId);
  if (r.ok) refresh();
  return r;
}


/** Put an existing part under a device model (device-first inventory). Audited. */
export async function linkItemToDevice(itemId: string, deviceModelId: string): Promise<{ ok: boolean; message: string }> {
  const actor = await getActor(...STOCK_EDIT_ROLES);
  if (!/^[0-9a-f-]{36}$/i.test(itemId) || !/^[0-9a-f-]{36}$/i.test(deviceModelId)) return { ok: false, message: "Item not found." };
  const item = await db.query.inventoryItems.findFirst({ where: eq(inventoryItems.id, itemId), columns: { id: true, branchId: true, name: true } });
  if (!item || !canEditDetails(actor, item.branchId)) return { ok: false, message: "Item not found." };
  const device = await db.query.deviceModels.findFirst({ where: eq(deviceModels.id, deviceModelId) });
  if (!device) return { ok: false, message: "Device not found." };
  await db.transaction(async (tx) => {
    await setItemDevices(tx, itemId, [deviceModelId]);
    await tx.insert(inventoryAuditLogs).values({
      action: "item_updated",
      itemId,
      branchId: item.branchId,
      summary: `${item.name} filed under ${deviceLabel(device)}`,
      details: { deviceModelId },
      authorId: actor.id,
    });
  });
  refresh();
  return { ok: true, message: `Filed under ${deviceLabel(device)}.` };
}
