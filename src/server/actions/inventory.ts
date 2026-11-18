"use server";

import { and, count, eq, ne } from "drizzle-orm";
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { z } from "zod";
import { db } from "@/db";
import { inventoryItems, inventoryMovements, ticketParts } from "@/db/schema";
import { rupeesToPaise } from "@/lib/utils";
import { getActor } from "../access";
import { adjustStockCore, StockError, fitStockOnTicket } from "../services/inventory";
import type { ActionState } from "./tickets";

const opt = z
  .string()
  .trim()
  .transform((v) => v || null);

const itemSchema = z.object({
  branchId: z.string().uuid("Choose a branch."),
  kind: z.enum(["component", "device"]),
  name: z.string().trim().min(2, "Enter a name."),
  category: z.string().trim().min(1, "Choose a category."),
  brand: opt,
  compatibleWith: opt,
  grade: opt,
  sku: opt.transform((v) => v?.toUpperCase() ?? null),
  location: opt,
  costPrice: z.string(),
  sellPrice: z.string(),
  reorderLevel: z.coerce.number().int().min(0, "0 or more."),
  initialQuantity: z.coerce.number().int().min(0, "0 or more.").optional(),
  notes: opt,
});

const s = (f: FormData, k: string) => String(f.get(k) ?? "");
const refresh = () => revalidatePath("/", "layout");

/** Create (id = null) or edit an item. Quantity is never edited here — use adjustStock. */
export async function saveInventoryItemCore(id: string | null, form: FormData): Promise<ActionState & { id?: string }> {
  const actor = await getActor("admin");
  const p = itemSchema.safeParse({
    ...Object.fromEntries(Object.keys(itemSchema.shape).map((k) => [k, s(form, k)])),
    initialQuantity: s(form, "initialQuantity") || "0",
    reorderLevel: s(form, "reorderLevel") || "0",
  });
  if (!p.success) return { ok: false, message: "Please fix the highlighted fields.", errors: z.flattenError(p.error).fieldErrors };
  const { initialQuantity, costPrice, sellPrice, ...d } = p.data;
  const values = { ...d, costPrice: rupeesToPaise(costPrice), sellPrice: rupeesToPaise(sellPrice) };

  if (d.sku) {
    const clash = await db.query.inventoryItems.findFirst({
      where: and(eq(inventoryItems.branchId, d.branchId), eq(inventoryItems.sku, d.sku), id ? ne(inventoryItems.id, id) : undefined),
      columns: { name: true },
    });
    if (clash) return { ok: false, message: `SKU already used by “${clash.name}”.`, errors: { sku: ["Already in use at this branch."] } };
  }

  if (id) {
    await db.update(inventoryItems).set(values).where(eq(inventoryItems.id, id));
    refresh();
    return { ok: true, message: "Item saved.", id };
  }
  const created = await db.transaction(async (tx) => {
    const [row] = await tx.insert(inventoryItems).values({ ...values, quantity: initialQuantity ?? 0 }).returning({ id: inventoryItems.id });
    if (initialQuantity) {
      await tx.insert(inventoryMovements).values({ itemId: row.id, change: initialQuantity, quantityAfter: initialQuantity, reason: "stock_in", note: "Opening stock", authorId: actor.id });
    }
    return row.id;
  });
  refresh();
  return { ok: true, message: "Item added.", id: created };
}

export async function saveInventoryItem(id: string | null, _prev: ActionState, form: FormData): Promise<ActionState> {
  const r = await saveInventoryItemCore(id, form);
  if (r?.ok && !id && r.id) redirect(`/admin/inventory/${r.id}`);
  return r;
}

export async function adjustStock(itemId: string, _prev: ActionState, form: FormData): Promise<ActionState> {
  const actor = await getActor("admin");
  const reason = s(form, "reason") === "adjustment" ? "adjustment" : "stock_in";
  const raw = Number(s(form, "change"));
  const change = reason === "stock_in" ? Math.abs(raw) : raw;
  try {
    const after = await adjustStockCore(actor, itemId, change, reason, s(form, "note").trim() || null);
    refresh();
    return { ok: true, message: `${change > 0 ? "+" : ""}${change} · now ${after} in stock.` };
  } catch (e) {
    if (e instanceof StockError) return { ok: false, message: e.message };
    throw e;
  }
}

export async function setInventoryActive(itemId: string, active: boolean): Promise<ActionState> {
  await getActor("admin");
  await db.update(inventoryItems).set({ isActive: active }).where(eq(inventoryItems.id, itemId));
  refresh();
  return { ok: true, message: active ? "Item reactivated." : "Item hidden from the parts picker." };
}

/** Hard delete only if the item was never fitted on a job; otherwise deactivate to keep history. */
export async function deleteInventoryItem(itemId: string): Promise<ActionState> {
  await getActor("admin");
  const [{ n }] = await db.select({ n: count() }).from(ticketParts).where(eq(ticketParts.inventoryItemId, itemId));
  if (n) return { ok: false, message: `Used on ${n} job sheet(s) — deactivate it instead to keep the history.` };
  await db.delete(inventoryItems).where(eq(inventoryItems.id, itemId));
  refresh();
  redirect("/admin/inventory");
}

/** Technician / front desk: fit a stocked part on a job sheet. */
export async function fitInventoryPart(ticketId: string, _prev: ActionState, form: FormData): Promise<ActionState> {
  const actor = await getActor();
  try {
    const r = await fitStockOnTicket(actor, ticketId, s(form, "itemId"), Number(s(form, "quantity") || 1));
    refresh();
    return { ok: true, message: `${r.name} added · ${r.left} left in stock.` };
  } catch (e) {
    if (e instanceof StockError) return { ok: false, message: e.message };
    if (e instanceof Error && !("digest" in e)) return { ok: false, message: e.message };
    throw e;
  }
}
