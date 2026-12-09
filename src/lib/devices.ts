/**
 * Device-model normalization, shared by the browser (live duplicate warning)
 * and the server (the database enforces the same key with a unique index).
 */

export type DeviceParts = { brand: string; deviceType: string; model: string };

/** Display form: trimmed, single spaces. "  iPhone   12 Pro " → "iPhone 12 Pro". */
export const tidy = (s: string) => s.trim().replace(/\s+/g, " ");

/**
 * Identity of a device: upper case, every space removed, across brand + type + model.
 * "apple / iphone / 12 pro", " Apple / iPhone /  12 Pro " and "APPLE / IPHONE 12 / PRO" are one device.
 * Must match device_models.norm_key (src/db/schema.ts).
 */
export const deviceKey = (d: DeviceParts) => `${d.brand}${d.deviceType}${d.model}`.toUpperCase().replace(/\s+/g, "");

export const deviceLabel = (d: DeviceParts) => {
  // "Apple iPhone 13 Pro", but "Samsung Phone A54" reads better as "Samsung A54".
  const generic = ["phone", "tablet", "laptop", "watch"].includes(d.deviceType.toLowerCase());
  return generic ? `${d.brand} ${d.model}` : `${d.brand} ${d.deviceType} ${d.model}`;
};

export const DEVICE_TYPES = ["iPhone", "iPad", "MacBook", "Phone", "Tablet", "Laptop", "Watch", "AirPods"] as const;
