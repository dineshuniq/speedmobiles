import "server-only";
/**
 * Device catalogue: the master list behind intake ("Add device"), inventory
 * (Device → components) and job sheets. One entry per device: identity is
 * deviceKey() (upper case, spaces removed), enforced by a unique index.
 */
import { and, asc, count, eq, ilike, inArray, ne, notInArray, or, sql } from "drizzle-orm";
import { db } from "@/db";
import { deviceModels, inventoryAuditLogs, inventoryItemDevices, inventoryItems, tickets } from "@/db/schema";
import { deviceKey, deviceLabel, tidy, type DeviceParts } from "@/lib/devices";
import type { Actor } from "../access";

export { deviceLabel };

type Tx = Parameters<Parameters<typeof db.transaction>[0]>[0];
type Exec = Tx | typeof db;

export type DeviceInput = { id?: string | null } & DeviceParts;
export type DeviceRow = typeof deviceModels.$inferSelect;
export type DeviceMatch = { id: string; brand: string; deviceType: string; model: string; label: string };

const asMatch = (d: DeviceRow): DeviceMatch => ({ id: d.id, brand: d.brand, deviceType: d.deviceType, model: d.model, label: deviceLabel(d) });

function clean(d: DeviceParts): DeviceParts {
  const out = { brand: tidy(d.brand), deviceType: tidy(d.deviceType), model: tidy(d.model) };
  if (!out.brand || !out.deviceType || !out.model) throw new DeviceError("Enter the brand, device type and model.");
  if ([out.brand, out.deviceType, out.model].some((s) => s.length > 60)) throw new DeviceError("Keep each part under 60 characters.");
  return out;
}

export class DeviceError extends Error {}

/** The catalogue entry these words already describe (ignoring case and spaces), if any. */
export async function findDeviceByKey(tx: Exec, d: DeviceParts, exceptId?: string | null) {
  const key = deviceKey(d);
  return tx.query.deviceModels.findFirst({ where: and(eq(deviceModels.normKey, key), exceptId ? ne(deviceModels.id, exceptId) : undefined) });
}

/** Return the catalogue entry for this device, creating it if it's new (intake, import, inventory). */
export async function findOrCreateDeviceModel(tx: Exec, actor: Actor, d: DeviceInput) {
  if (d.id) {
    const byId = await tx.query.deviceModels.findFirst({ where: eq(deviceModels.id, d.id) });
    if (byId) return byId;
  }
  const c = clean(d);
  const existing = await findDeviceByKey(tx, c);
  if (existing) return existing;
  const [created] = await tx.insert(deviceModels).values({ ...c, createdById: actor.id }).onConflictDoNothing().returning();
  if (created) {
    await tx.insert(inventoryAuditLogs).values({ action: "device_created", summary: `Device added to catalogue: ${deviceLabel(created)}`, details: { deviceModelId: created.id }, authorId: actor.id });
    return created;
  }
  return (await findDeviceByKey(tx, c))!; // lost a race with an identical insert
}

export type DeviceSaveResult = { ok: true; device: DeviceMatch } | { ok: false; message: string; conflict?: DeviceMatch };

/** Strict create (Settings → Device models): refuses a duplicate and names the existing entry. */
export async function createDeviceStrict(actor: Actor, input: DeviceParts): Promise<DeviceSaveResult> {
  try {
    const c = clean(input);
    const dupe = await findDeviceByKey(db, c);
    if (dupe) return { ok: false, message: "This device is already in the list.", conflict: asMatch(dupe) };
    const created = await findOrCreateDeviceModel(db, actor, c);
    return { ok: true, device: asMatch(created) };
  } catch (e) {
    if (e instanceof DeviceError) return { ok: false, message: e.message };
    throw e;
  }
}

/** Rename. Refuses when the new name is another existing device (offer a merge instead). Job sheets keep their snapshot. */
export async function updateDevice(actor: Actor, id: string, input: DeviceParts): Promise<DeviceSaveResult> {
  try {
    const c = clean(input);
    return await db.transaction(async (tx) => {
      const cur = await tx.query.deviceModels.findFirst({ where: eq(deviceModels.id, id) });
      if (!cur) return { ok: false as const, message: "Device not found." };
      const dupe = await findDeviceByKey(tx, c, id);
      if (dupe) return { ok: false as const, message: "Another device already has this name.", conflict: asMatch(dupe) };
      const [saved] = await tx.update(deviceModels).set(c).where(eq(deviceModels.id, id)).returning();
      await tx.insert(inventoryAuditLogs).values({
        action: "device_updated",
        summary: `Device renamed: ${deviceLabel(cur)} → ${deviceLabel(saved)}`,
        details: { deviceModelId: id, before: { brand: cur.brand, deviceType: cur.deviceType, model: cur.model }, after: c },
        authorId: actor.id,
      });
      return { ok: true as const, device: asMatch(saved) };
    });
  } catch (e) {
    if (e instanceof DeviceError) return { ok: false, message: e.message };
    throw e;
  }
}

/** Fold one entry into another: its stock and job links move across, then it is removed. All or nothing. */
export async function mergeDevices(actor: Actor, fromId: string, intoId: string): Promise<{ ok: boolean; message: string }> {
  if (fromId === intoId) return { ok: false, message: "Pick a different device to merge into." };
  return db.transaction(async (tx) => {
    const [from, into] = await Promise.all([
      tx.query.deviceModels.findFirst({ where: eq(deviceModels.id, fromId) }),
      tx.query.deviceModels.findFirst({ where: eq(deviceModels.id, intoId) }),
    ]);
    if (!from || !into) return { ok: false, message: "Device not found." };
    // Parts that fit the old entry now fit the kept one (its own links cascade away on delete).
    await tx.execute(sql`insert into inventory_item_devices (item_id, device_model_id) select item_id, ${intoId}::uuid from inventory_item_devices where device_model_id = ${fromId}::uuid on conflict do nothing`);
    const movedItems = await tx.update(inventoryItems).set({ deviceModelId: intoId }).where(eq(inventoryItems.deviceModelId, fromId)).returning({ id: inventoryItems.id });
    const movedJobs = await tx.update(tickets).set({ deviceModelId: intoId }).where(eq(tickets.deviceModelId, fromId)).returning({ id: tickets.id });
    await tx.delete(deviceModels).where(eq(deviceModels.id, fromId));
    await tx.insert(inventoryAuditLogs).values({
      action: "device_merged",
      summary: `Device merged: ${deviceLabel(from)} → ${deviceLabel(into)} (${movedItems.length} stock item(s), ${movedJobs.length} job(s) moved)`,
      details: { from: fromId, into: intoId, items: movedItems.length, jobs: movedJobs.length },
      authorId: actor.id,
    });
    return { ok: true, message: `Merged into ${deviceLabel(into)}.` };
  });
}

/** Delete an unused entry. A device with stock or jobs must be merged instead, so nothing is orphaned. */
export async function deleteDevice(actor: Actor, id: string): Promise<{ ok: boolean; message: string }> {
  return db.transaction(async (tx) => {
    const cur = await tx.query.deviceModels.findFirst({ where: eq(deviceModels.id, id) });
    if (!cur) return { ok: false, message: "Device not found." };
    const [[items], [jobs]] = await Promise.all([
      tx.select({ n: count() }).from(inventoryItemDevices).where(eq(inventoryItemDevices.deviceModelId, id)),
      tx.select({ n: count() }).from(tickets).where(eq(tickets.deviceModelId, id)),
    ]);
    if (items.n || jobs.n)
      return { ok: false, message: `${deviceLabel(cur)} is used by ${items.n} stock item(s) and ${jobs.n} job(s). Merge it into another device instead.` };
    await tx.delete(deviceModels).where(eq(deviceModels.id, id));
    await tx.insert(inventoryAuditLogs).values({ action: "device_deleted", summary: `Device removed from catalogue: ${deviceLabel(cur)}`, details: { deviceModelId: id }, authorId: actor.id });
    return { ok: true, message: `${deviceLabel(cur)} deleted.` };
  });
}

const hay = sql`(${deviceModels.brand} || ' ' || ${deviceModels.deviceType} || ' ' || ${deviceModels.model})`;
/** Every typed word must appear; spaces inside the catalogue name don't matter ("iphone12" finds "iPhone 12"). */
function wordsMatch(q: string) {
  const words = q.trim().split(/\s+/).filter(Boolean).slice(0, 5);
  if (!words.length) return undefined;
  return and(
    ...words.map((w) => {
      const esc = w.replace(/[%_\\]/g, "\\$&");
      return or(ilike(hay, `%${esc}%`), sql`${deviceModels.normKey} like ${"%" + esc.toUpperCase() + "%"}`);
    }),
  );
}

// Counts below name device_models.id in full: in a single-table select drizzle prints a bare "id", which a subquery reads as its own.

/** Intake / inventory autocomplete. Matches "iphone 13", "apple 13 pro", "A54"… */
export async function searchDeviceModels(q: string, limit = 12) {
  const rows = await db
    .select({
      id: deviceModels.id,
      brand: deviceModels.brand,
      deviceType: deviceModels.deviceType,
      model: deviceModels.model,
      parts: sql<number>`(select count(*)::int from inventory_item_devices f join inventory_items i on i.id = f.item_id where f.device_model_id = device_models.id and i.is_active)`,
    })
    .from(deviceModels)
    .where(wordsMatch(q))
    .orderBy(asc(deviceModels.brand), asc(deviceModels.deviceType), asc(deviceModels.model))
    .limit(limit);
  return rows.map((r) => ({ ...r, label: deviceLabel(r) }));
}

export type DeviceOption = Awaited<ReturnType<typeof searchDeviceModels>>[number];

/** Settings → Device models: every entry with how much hangs off it. */
export async function listDeviceModels(q = "") {
  const rows = await db
    .select({
      id: deviceModels.id,
      brand: deviceModels.brand,
      deviceType: deviceModels.deviceType,
      model: deviceModels.model,
      createdAt: deviceModels.createdAt,
      items: sql<number>`(select count(*)::int from inventory_item_devices f join inventory_items i on i.id = f.item_id where f.device_model_id = device_models.id and i.is_active)`,
      units: sql<number>`(select coalesce(sum(i.quantity), 0)::int from inventory_item_devices f join inventory_items i on i.id = f.item_id where f.device_model_id = device_models.id and i.is_active)`,
      jobs: sql<number>`(select count(*)::int from tickets t where t.device_model_id = device_models.id)`,
    })
    .from(deviceModels)
    .where(wordsMatch(q))
    .orderBy(asc(deviceModels.brand), asc(deviceModels.deviceType), asc(deviceModels.model));
  return rows.map((r) => ({ ...r, label: deviceLabel(r) }));
}

export const deviceOr = (q: string) => {
  const like = `%${q.replace(/[%_]/g, "\\$&")}%`;
  return or(ilike(deviceModels.brand, like), ilike(deviceModels.model, like), ilike(deviceModels.deviceType, like));
};

/**
 * Set every device model a part fits. The first becomes its main device (used for
 * grouping); the free-text "compatible with" follows the list so search still finds it.
 */
export async function setItemDevices(tx: Exec, itemId: string, ids: string[]) {
  const unique = [...new Set(ids)];
  const found = unique.length ? await tx.select().from(deviceModels).where(inArray(deviceModels.id, unique)) : [];
  if (found.length !== unique.length) throw new DeviceError("One of the device models no longer exists. Reload and pick again.");
  const ordered = unique.map((id) => found.find((d) => d.id === id)!);
  await tx.delete(inventoryItemDevices).where(and(eq(inventoryItemDevices.itemId, itemId), unique.length ? notInArray(inventoryItemDevices.deviceModelId, unique) : undefined));
  if (unique.length) await tx.insert(inventoryItemDevices).values(unique.map((deviceModelId) => ({ itemId, deviceModelId }))).onConflictDoNothing();
  await tx
    .update(inventoryItems)
    .set({ deviceModelId: unique[0] ?? null, ...(ordered.length && { compatibleWith: ordered.map((d) => `${d.deviceType} ${d.model}`).join(", ") }) })
    .where(eq(inventoryItems.id, itemId));
  return ordered;
}
