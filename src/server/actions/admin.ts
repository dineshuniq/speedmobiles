"use server";

import { and, count, eq, inArray, like, max, ne } from "drizzle-orm";
import { revalidatePath, updateTag } from "next/cache";
import { headers } from "next/headers";
import { redirect } from "next/navigation";
import { z } from "zod";
import { db } from "@/db";
import { branches, tickets, userBranches, users } from "@/db/schema";
import { auth } from "@/lib/auth";
import { normalizeMobile } from "@/lib/job-sheet";
import { getActor } from "../access";
import type { ActionState } from "./tickets";

const opt = z
  .string()
  .trim()
  .transform((v) => v || null);

const invalid = (e: z.ZodError): ActionState => ({ ok: false, message: "Please fix the highlighted fields.", errors: z.flattenError(e).fieldErrors });
const str = (f: FormData, k: string) => String(f.get(k) ?? "");

/* ────────────────────────────────────────────────────────────────────────────
 * Branches
 * ──────────────────────────────────────────────────────────────────────────── */

const branchSchema = z.object({
  name: z.string().trim().min(2, "Enter the branch name."),
  displayName: opt,
  addressLine: opt,
  city: opt,
  state: opt,
  pincode: opt.refine((v) => !v || /^\d{6}$/.test(v), "6-digit PIN code."),
  phone: opt,
  altPhone: opt,
  website: opt,
  mapUrl: opt.refine((v) => !v || /^https?:\/\//.test(v), "Must start with https://"),
  termsText: opt,
  jobSheetPrefix: z
    .string()
    .trim()
    .toUpperCase()
    .regex(/^[A-Z0-9]{2,20}$/, "2–20 letters or digits, no spaces."),
  jobSheetNextSeq: z.coerce.number().int().min(1, "Must be 1 or more."),
  invoicePrefix: opt
    .transform((v) => v?.toUpperCase() ?? null)
    .refine((v) => !v || /^[A-Z0-9-]{2,20}$/.test(v), "2–20 letters, digits or dashes."),
  invoiceNextSeq: z.coerce.number().int().min(1, "Must be 1 or more."),
  locationCode: opt
    .transform((v) => v?.toUpperCase() ?? null)
    .refine((v) => !v || /^[A-Z][A-Z0-9]{1,9}$/.test(v), "2–10 letters/digits, starting with a letter (e.g. TBM)."),
  jobIdReset: z.enum(["monthly", "yearly", "never"]).catch("monthly"),
  isActive: z.boolean(),
});

function readBranch(f: FormData) {
  return branchSchema.safeParse({
    ...Object.fromEntries(Object.keys(branchSchema.shape).map((k) => [k, str(f, k)])),
    isActive: f.get("isActive") === "on",
  });
}

/** The next number must be above every job sheet already issued with this prefix. */
async function checkSequence(prefix: string, next: number, invoicePrefix: string | null, invoiceNext: number, branchId?: string) {
  const errors: Record<string, string[]> = {};
  const clash = await db.query.branches.findFirst({
    where: and(eq(branches.jobSheetPrefix, prefix), branchId ? ne(branches.id, branchId) : undefined),
    columns: { name: true },
  });
  if (clash) errors.jobSheetPrefix = [`Already used by ${clash.name}.`];
  const [{ top }] = await db.select({ top: max(tickets.jobSheetSeq) }).from(tickets).where(like(tickets.jobSheetNo, `${prefix}/%`));
  if (top != null && next <= top) errors.jobSheetNextSeq = [`${prefix}/${top} is already issued — use ${top + 1} or higher.`];
  if (invoicePrefix) {
    const issued = await db.select({ no: tickets.invoiceNo }).from(tickets).where(like(tickets.invoiceNo, `${invoicePrefix}/%`));
    const topInv = Math.max(0, ...issued.map((r) => Number(r.no?.split("/").pop()) || 0));
    if (topInv && invoiceNext <= topInv) errors.invoiceNextSeq = [`${invoicePrefix}/${topInv} is already issued — use ${topInv + 1} or higher.`];
  }
  return Object.keys(errors).length ? ({ ok: false, message: "Please fix the highlighted fields.", errors } as ActionState) : null;
}

export async function saveBranch(id: string | null, _prev: ActionState, form: FormData): Promise<ActionState> {
  await getActor("admin");
  const p = readBranch(form);
  if (!p.success) return invalid(p.error);
  const d = p.data;
  const seqErr = await checkSequence(d.jobSheetPrefix, d.jobSheetNextSeq, d.invoicePrefix, d.invoiceNextSeq, id ?? undefined);
  if (seqErr) return seqErr;
  if (d.locationCode) {
    const clash = await db.query.branches.findFirst({
      where: and(eq(branches.locationCode, d.locationCode), id ? ne(branches.id, id) : undefined),
      columns: { name: true },
    });
    if (clash) return { ok: false, message: "Please fix the highlighted fields.", errors: { locationCode: [`Already used by ${clash.name}.`] } };
  }

  if (id) {
    await db.update(branches).set(d).where(eq(branches.id, id));
    updateTag("branches");
    revalidatePath("/", "layout");
    return { ok: true, message: "Branch saved." };
  }
  await db.insert(branches).values(d);
  updateTag("branches");
  revalidatePath("/", "layout");
  redirect("/settings/branches");
}

export async function deleteBranch(id: string): Promise<ActionState> {
  await getActor("admin");
  const [{ n }] = await db.select({ n: count() }).from(tickets).where(eq(tickets.branchId, id));
  const [{ s }] = await db.select({ s: count() }).from(users).where(eq(users.branchId, id));
  if (n || s) {
    return { ok: false, message: `This branch has ${n} job sheet(s) and ${s} staff member(s). Deactivate it instead to keep history.` };
  }
  await db.delete(branches).where(eq(branches.id, id));
  updateTag("branches");
  revalidatePath("/", "layout");
  redirect("/settings/branches");
}

/* ────────────────────────────────────────────────────────────────────────────
 * Staff accounts (Front Desk & Technicians)
 * ──────────────────────────────────────────────────────────────────────────── */

const staffSchema = z.object({
  name: z.string().trim().min(2, "Enter the full name."),
  email: z.string().trim().toLowerCase().email("Enter a valid email."),
  phone: opt.transform((v) => (v ? normalizeMobile(v) : null)),
  role: z.enum(["front_desk", "technician", "manager"], { message: "Choose a role." }),
  /** Every branch the person works at; the first is their primary (home) branch. */
  branchIds: z.array(z.string().uuid()).min(1, "Assign at least one branch."),
});

const passwordSchema = z.string().min(8, "At least 8 characters.");

function readStaff(f: FormData) {
  const primary = str(f, "branchId");
  const all = f.getAll("branchIds").map(String).filter(Boolean);
  // Primary first, then the rest (deduped). Old clients send only branchId.
  const branchIds = [...new Set([...(primary ? [primary] : []), ...all])];
  return staffSchema.safeParse({ ...Object.fromEntries(["name", "email", "phone", "role"].map((k) => [k, str(f, k)])), branchIds });
}

/**
 * Profile + branch assignments in ONE transaction: either the person ends up with
 * exactly the ticked branches (home branch first, on users.branch_id) or nothing changes.
 */
async function saveStaffAccess(userId: string, branchIds: string[], fields: Partial<typeof users.$inferInsert> = {}) {
  await db.transaction(async (tx) => {
    const known = await tx.select({ id: branches.id }).from(branches).where(inArray(branches.id, branchIds));
    if (known.length !== branchIds.length) throw new Error("A ticked branch no longer exists.");
    await tx.update(users).set({ ...fields, branchId: branchIds[0] }).where(eq(users.id, userId));
    await tx.delete(userBranches).where(eq(userBranches.userId, userId));
    await tx.insert(userBranches).values(branchIds.map((branchId) => ({ userId, branchId })));
  });
}

async function emailTaken(email: string, exceptId?: string) {
  return db.query.users.findFirst({
    where: and(eq(users.email, email), exceptId ? ne(users.id, exceptId) : undefined),
    columns: { id: true },
  });
}

/** Create a staff login. Checks the admin session itself, so it is safe as a server action and from the API. */
export async function createStaffCore(form: FormData): Promise<ActionState & { id?: string }> {
  await getActor("admin");
  const p = readStaff(form);
  const pw = passwordSchema.safeParse(str(form, "password"));
  if (!p.success || !pw.success) {
    const errors = { ...(p.success ? {} : z.flattenError(p.error).fieldErrors), ...(pw.success ? {} : { password: pw.error.issues.map((i) => i.message) }) };
    return { ok: false, message: "Please fix the highlighted fields.", errors };
  }
  if (await emailTaken(p.data.email)) return { ok: false, message: "That email is already in use.", errors: { email: ["Already in use."] } };

  const { user } = await auth.api.createUser({
    headers: await headers(),
    body: {
      email: p.data.email,
      password: pw.data,
      name: p.data.name,
      role: p.data.role,
      data: { phone: p.data.phone, branchId: p.data.branchIds[0] },
    },
  });
  try {
    await saveStaffAccess(user.id, p.data.branchIds);
  } catch (e) {
    // Don't leave a login without branches behind.
    await auth.api.removeUser({ headers: await headers(), body: { userId: user.id } }).catch(() => undefined);
    return { ok: false, message: e instanceof Error ? e.message : "Couldn't save the branches." };
  }
  revalidatePath("/settings", "layout");
  revalidatePath("/admin", "layout");
  return { ok: true, message: "Account created.", id: user.id };
}

export async function createStaff(_prev: ActionState, form: FormData): Promise<ActionState> {
  const r = await createStaffCore(form);
  if (!r?.ok || !r.id) return r;
  redirect(`/settings/staff/${r.id}?created=1`);
}

export async function updateStaff(id: string, _prev: ActionState, form: FormData): Promise<ActionState> {
  await getActor("admin");
  const target = await db.query.users.findFirst({ where: eq(users.id, id), columns: { role: true } });
  if (!target || target.role === "admin") return { ok: false, message: "Administrator accounts can't be edited here." };
  const p = readStaff(form);
  if (!p.success) return invalid(p.error);
  if (await emailTaken(p.data.email, id)) return { ok: false, message: "That email is already in use.", errors: { email: ["Already in use."] } };
  const { branchIds, ...fields } = p.data;
  try {
    await saveStaffAccess(id, branchIds, fields);
  } catch (e) {
    return { ok: false, message: e instanceof Error ? e.message : "Couldn't save. Nothing was changed." };
  }
  // Role or branch changes take effect on the next request; sign them out so no stale scope lingers.
  await auth.api.revokeUserSessions({ headers: await headers(), body: { userId: id } }).catch(() => undefined);
  revalidatePath("/settings", "layout");
  revalidatePath("/admin", "layout");
  return { ok: true, message: "Saved." };
}

export async function resetStaffPassword(id: string, _prev: ActionState, form: FormData): Promise<ActionState> {
  await getActor("admin");
  const pw = passwordSchema.safeParse(str(form, "password"));
  if (!pw.success) return { ok: false, message: pw.error.issues[0].message, errors: { password: [pw.error.issues[0].message] } };
  await auth.api.setUserPassword({ headers: await headers(), body: { userId: id, newPassword: pw.data } });
  await auth.api.revokeUserSessions({ headers: await headers(), body: { userId: id } });
  return { ok: true, message: "Password updated. They'll need to sign in again." };
}

export async function setStaffActive(id: string, active: boolean): Promise<ActionState> {
  const actor = await getActor("admin");
  if (id === actor.id) return { ok: false, message: "You can't deactivate your own account." };
  const h = await headers();
  if (active) await auth.api.unbanUser({ headers: h, body: { userId: id } });
  else await auth.api.banUser({ headers: h, body: { userId: id, banReason: "Deactivated by administrator" } }); // also revokes sessions
  revalidatePath("/settings", "layout");
  revalidatePath("/admin", "layout");
  return { ok: true, message: active ? "Account reactivated." : "Account deactivated and signed out." };
}

export async function deleteStaff(id: string): Promise<ActionState> {
  const actor = await getActor("admin");
  if (id === actor.id) return { ok: false, message: "You can't delete your own account." };
  const [{ n }] = await db.select({ n: count() }).from(tickets).where(eq(tickets.assignedTechnicianId, id));
  if (n) return { ok: false, message: `Assigned to ${n} job sheet(s). Deactivate instead, or reassign those jobs first.` };
  await auth.api.removeUser({ headers: await headers(), body: { userId: id } });
  revalidatePath("/settings", "layout");
  revalidatePath("/admin", "layout");
  redirect("/settings/staff");
}
