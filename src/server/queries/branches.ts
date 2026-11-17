import "server-only";
import { asc, eq } from "drizzle-orm";
import { cacheLife, cacheTag } from "next/cache";
import { db } from "@/db";
import { branches } from "@/db/schema";

export function listActiveBranches() {
  return db.select().from(branches).where(eq(branches.isActive, true)).orderBy(asc(branches.createdAt), asc(branches.name));
}

/** Cached for public pages (homepage, footer). Admin branch edits call updateTag("branches"). */
export async function getPublicBranches() {
  "use cache";
  cacheTag("branches");
  cacheLife("hours");
  return listActiveBranches();
}

export function listAllBranches() {
  return db.select().from(branches).orderBy(asc(branches.createdAt), asc(branches.name));
}

export type Branch = typeof branches.$inferSelect;

export const branchTitle = (b: Pick<Branch, "displayName">) => b.displayName || "Speed Mobiles";

export function branchAddress(b: Pick<Branch, "addressLine" | "city" | "state" | "pincode">) {
  return [b.addressLine, b.city, [b.state, b.pincode].filter(Boolean).join(" ")].filter(Boolean).join(", ");
}

export const telHref = (phone: string) => `tel:${phone.replace(/[^\d+]/g, "")}`;
