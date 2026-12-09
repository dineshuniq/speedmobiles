"use server";

import { and, eq, isNull, ne } from "drizzle-orm";
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { z } from "zod";
import { db } from "@/db";
import { customers, tickets } from "@/db/schema";
import { normalizeMobile } from "@/lib/job-sheet";
import { getActor } from "../access";
import { DESK_ROLES } from "@/lib/permissions";
import type { ActionState } from "./tickets";

const schema = z.object({
  name: z.string().trim().min(2, "Enter the customer's name."),
  mobile: z
    .string()
    .transform(normalizeMobile)
    .refine((v) => /^[6-9]\d{9}$/.test(v), "Enter a valid 10-digit mobile number."),
  altMobile: z
    .string()
    .transform(normalizeMobile)
    .refine((v) => v === "" || /^\d{10}$/.test(v), "Enter a valid 10-digit number.")
    .transform((v) => v || null),
  notes: z
    .string()
    .trim()
    .transform((v) => v || null),
});

const read = (f: FormData) =>
  schema.safeParse({
    name: String(f.get("name") ?? ""),
    mobile: String(f.get("mobile") ?? ""),
    altMobile: String(f.get("altMobile") ?? ""),
    notes: String(f.get("notes") ?? ""),
  });

async function mobileTaken(mobile: string, exceptId?: string) {
  const c = await db.query.customers.findFirst({
    where: and(eq(customers.mobile, mobile), isNull(customers.deletedAt), exceptId ? ne(customers.id, exceptId) : undefined),
    columns: { id: true, name: true },
  });
  return c;
}

export async function createCustomer(_prev: ActionState, form: FormData): Promise<ActionState> {
  const actor = await getActor(...DESK_ROLES);
  const p = read(form);
  if (!p.success) return { ok: false, message: "Please fix the highlighted fields.", errors: z.flattenError(p.error).fieldErrors };
  const dup = await mobileTaken(p.data.mobile);
  if (dup) return { ok: false, message: `This mobile already belongs to ${dup.name}.`, errors: { mobile: ["Already registered."] } };
  const [c] = await db
    .insert(customers)
    .values({ ...p.data, firstBranchId: actor.branchId ?? actor.branchIds?.[0] ?? null, createdById: actor.id })
    .returning({ id: customers.id });
  revalidatePath("/desk/customers");
  redirect(`/desk/customers/${c.id}`);
}

export async function updateCustomer(id: string, _prev: ActionState, form: FormData): Promise<ActionState> {
  await getActor(...DESK_ROLES);
  const p = read(form);
  if (!p.success) return { ok: false, message: "Please fix the highlighted fields.", errors: z.flattenError(p.error).fieldErrors };
  const dup = await mobileTaken(p.data.mobile, id);
  if (dup) return { ok: false, message: `This mobile already belongs to ${dup.name}.`, errors: { mobile: ["Already registered."] } };
  await db.update(customers).set(p.data).where(eq(customers.id, id));
  revalidatePath("/", "layout");
  return { ok: true, message: "Customer updated." };
}

/** Soft delete — job sheet history is kept. Blocked while the customer has open jobs. */
export async function deleteCustomer(id: string): Promise<ActionState> {
  await getActor(...DESK_ROLES);
  const open = await db.query.tickets.findFirst({
    where: and(eq(tickets.customerId, id), isNull(tickets.closedAt)),
    columns: { jobSheetNo: true },
  });
  if (open) return { ok: false, message: `Can't delete: job sheet ${open.jobSheetNo} is still open.` };
  await db.update(customers).set({ deletedAt: new Date() }).where(eq(customers.id, id));
  revalidatePath("/desk/customers");
  redirect("/desk/customers");
}
