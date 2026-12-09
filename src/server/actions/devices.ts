"use server";

import { revalidatePath } from "next/cache";
import { db } from "@/db";
import { deviceLabel, type DeviceParts } from "@/lib/devices";
import { getActor } from "../access";
import { createDeviceStrict, deleteDevice, findDeviceByKey, mergeDevices, updateDevice, type DeviceMatch, type DeviceSaveResult } from "../services/devices";

const ID = /^[0-9a-f-]{36}$/i;
const refresh = () => {
  revalidatePath("/settings/devices");
  revalidatePath("/manage/inventory", "layout");
};

/** Live duplicate check while typing (ignores case and spaces). */
export async function checkDeviceDuplicate(input: DeviceParts, exceptId?: string | null): Promise<DeviceMatch | null> {
  await getActor("front_desk", "manager", "admin");
  if (!input.brand.trim() || !input.deviceType.trim() || !input.model.trim()) return null;
  const d = await findDeviceByKey(db, input, exceptId && ID.test(exceptId) ? exceptId : null);
  return d ? { id: d.id, brand: d.brand, deviceType: d.deviceType, model: d.model, label: deviceLabel(d) } : null;
}

/** Add a device. A duplicate is refused and the existing entry returned, so the UI can offer it instead. */
export async function createDeviceModel(input: DeviceParts): Promise<DeviceSaveResult> {
  const actor = await getActor("front_desk", "manager", "admin");
  const r = await createDeviceStrict(actor, input);
  if (r.ok) refresh();
  return r;
}

export async function updateDeviceModel(id: string, input: DeviceParts): Promise<DeviceSaveResult> {
  const actor = await getActor("manager", "admin");
  if (!ID.test(id)) return { ok: false, message: "Device not found." };
  const r = await updateDevice(actor, id, input);
  if (r.ok) refresh();
  return r;
}

export async function mergeDeviceModel(fromId: string, intoId: string) {
  const actor = await getActor("manager", "admin");
  if (!ID.test(fromId) || !ID.test(intoId)) return { ok: false, message: "Device not found." };
  const r = await mergeDevices(actor, fromId, intoId);
  if (r.ok) refresh();
  return r;
}

export async function deleteDeviceModel(id: string) {
  const actor = await getActor("manager", "admin");
  if (!ID.test(id)) return { ok: false, message: "Device not found." };
  const r = await deleteDevice(actor, id);
  if (r.ok) refresh();
  return r;
}
