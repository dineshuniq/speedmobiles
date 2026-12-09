import "server-only";
/**
 * Device catalogue: the single map between intake ("Add device") and inventory
 * (Category → Device → stock). Matching is case-insensitive on brand + type + model.
 */
import { and, asc, count, eq, ilike, or, sql } from "drizzle-orm";
import { db } from "@/db";
import { deviceModels, inventoryAuditLogs, inventoryItems } from "@/db/schema";
import type { Actor } from "../access";

type Tx = Parameters<Parameters<typeof db.transaction>[0]>[0];
type Exec = Tx | typeof db;

export type DeviceInput = { id?: string | null; brand: string; deviceType: string; model: string };

const clean = (s: string) => s.trim().replace(/\s+/g, " ");

export const deviceLabel = (d: { brand: string; deviceType: string; model: string }) => {
  // "Apple iPhone 13 Pro", but "Samsung Phone A54" reads better as "Samsung A54".
  const generic = ["phone", "tablet", "laptop", "watch"].includes(d.deviceType.toLowerCase());
  return generic ? `${d.brand} ${d.model}` : `${d.brand} ${d.deviceType} ${d.model}`;
};

/** Return the catalogue entry for this device, creating it if it's new. */
export async function findOrCreateDeviceModel(tx: Exec, actor: Actor, d: DeviceInput) {
  if (d.id) {
    const byId = await tx.query.deviceModels.findFirst({ where: eq(deviceModels.id, d.id) });
    if (byId) return byId;
  }
  const brand = clean(d.brand);
  const deviceType = clean(d.deviceType);
  const model = clean(d.model);
  if (!brand || !deviceType || !model) throw new Error("Enter the brand, device and model.");
  const match = and(
    sql`lower(${deviceModels.brand}) = lower(${brand})`,
    sql`lower(${deviceModels.deviceType}) = lower(${deviceType})`,
    sql`lower(${deviceModels.model}) = lower(${model})`,
  );
  const existing = await tx.query.deviceModels.findFirst({ where: match });
  if (existing) return existing;
  const [created] = await tx.insert(deviceModels).values({ brand, deviceType, model, createdById: actor.id }).onConflictDoNothing().returning();
  if (created) {
    await tx.insert(inventoryAuditLogs).values({ action: "device_created", summary: `Device added to catalogue: ${deviceLabel(created)}`, details: { deviceModelId: created.id }, authorId: actor.id });
    return created;
  }
  return (await tx.query.deviceModels.findFirst({ where: match }))!;
}

/** Intake / inventory autocomplete. Matches "iphone 13", "apple 13 pro", "A54"… */
export async function searchDeviceModels(q: string, limit = 12) {
  const words = q.trim().split(/\s+/).filter(Boolean).slice(0, 5);
  const hay = sql`(${deviceModels.brand} || ' ' || ${deviceModels.deviceType} || ' ' || ${deviceModels.model})`;
  const rows = await db
    .select({
      id: deviceModels.id,
      brand: deviceModels.brand,
      deviceType: deviceModels.deviceType,
      model: deviceModels.model,
      parts: sql<number>`(select count(*)::int from ${inventoryItems} where ${inventoryItems.deviceModelId} = ${deviceModels.id} and ${inventoryItems.isActive})`,
    })
    .from(deviceModels)
    .where(words.length ? and(...words.map((w) => ilike(hay, `%${w.replace(/[%_]/g, "\\$&")}%`))) : undefined)
    .orderBy(asc(deviceModels.brand), asc(deviceModels.deviceType), asc(deviceModels.model))
    .limit(limit);
  return rows.map((r) => ({ ...r, label: deviceLabel(r) }));
}

export type DeviceOption = Awaited<ReturnType<typeof searchDeviceModels>>[number];

export async function listDeviceModels() {
  return db
    .select({ id: deviceModels.id, brand: deviceModels.brand, deviceType: deviceModels.deviceType, model: deviceModels.model, items: count(inventoryItems.id) })
    .from(deviceModels)
    .leftJoin(inventoryItems, eq(inventoryItems.deviceModelId, deviceModels.id))
    .groupBy(deviceModels.id)
    .orderBy(asc(deviceModels.brand), asc(deviceModels.deviceType), asc(deviceModels.model));
}

export const deviceOr = (q: string) => {
  const like = `%${q.replace(/[%_]/g, "\\$&")}%`;
  return or(ilike(deviceModels.brand, like), ilike(deviceModels.model, like), ilike(deviceModels.deviceType, like));
};
