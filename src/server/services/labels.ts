import "server-only";
import { and, eq, isNull, ne } from "drizzle-orm";
import { revalidatePath } from "next/cache";
import { db } from "@/db";
import { labelTemplates } from "@/db/schema";
import { cleanSpec, LABEL_FIELD_KEYS, toRotation } from "@/lib/labels";

import { inScope, type Actor } from "../access";
import type { ActionState } from "../actions/tickets";

const s = (f: FormData, k: string) => String(f.get(k) ?? "").trim();

/** Admin: any template. Manager: only templates of their own branches (not global ones). */
function mayEdit(actor: Actor, branchId: string | null) {
  if (actor.role === "admin") return true;
  return branchId !== null && inScope(actor, branchId);
}

export async function saveLabelTemplateCore(actor: Actor, id: string | null, form: FormData): Promise<ActionState & { id?: string }> {
  const branchId = s(form, "branchId") || null;
  if (branchId && !/^[0-9a-f-]{36}$/i.test(branchId)) return { ok: false, message: "Choose a branch." };
  if (!mayEdit(actor, branchId)) return { ok: false, message: "Managers can only save templates for their own branches.", errors: { branchId: ["Pick one of your branches."] } };
  if (id) {
    const cur = await db.query.labelTemplates.findFirst({ where: eq(labelTemplates.id, id), columns: { branchId: true } });
    if (!cur || !mayEdit(actor, cur.branchId)) return { ok: false, message: "Template not found." };
  }
  const name = s(form, "name");
  if (name.length < 2) return { ok: false, message: "Check the highlighted fields.", errors: { name: ["Give the template a name."] } };
  const fields = form.getAll("fields").map(String).filter((f) => (LABEL_FIELD_KEYS as string[]).includes(f));
  if (!fields.length) return { ok: false, message: "Tick at least one thing to print.", errors: { fields: ["Tick at least one field."] } };
  const spec = cleanSpec({
    name,
    widthMm: Number(s(form, "widthMm")),
    heightMm: Number(s(form, "heightMm")),
    gapMm: Number(s(form, "gapMm") || 2),
    dpi: Number(s(form, "dpi") || 203),
    fields,
    multiLabel: s(form, "multiLabel") === "fixed" ? "fixed" : "auto",
    copies: Number(s(form, "copies") || 1),
    labelsAcross: Number(s(form, "labelsAcross") || 1),
    labelsDown: Number(s(form, "labelsDown") || 1),
    colGapMm: Number(s(form, "colGapMm") || 2),
    rowGapMm: Number(s(form, "rowGapMm") || 2),
    rotation: toRotation(s(form, "rotation")),
  });
  const isDefault = form.get("isDefault") === "on" || form.get("isDefault") === "true";

  const saved = await db.transaction(async (tx) => {
    if (isDefault) {
      // one default per scope (branch, or global)
      await tx
        .update(labelTemplates)
        .set({ isDefault: false })
        .where(and(branchId ? eq(labelTemplates.branchId, branchId) : isNull(labelTemplates.branchId), id ? ne(labelTemplates.id, id) : undefined));
    }
    const values = { ...spec, branchId, isDefault, updatedAt: new Date() };
    if (id) {
      await tx.update(labelTemplates).set(values).where(eq(labelTemplates.id, id));
      return id;
    }
    const [row] = await tx.insert(labelTemplates).values({ ...values, createdById: actor.id }).returning({ id: labelTemplates.id });
    return row.id;
  });
  revalidatePath("/settings/labels");
  return { ok: true, message: `“${spec.name}” saved.`, id: saved };
}

export async function deleteLabelTemplateCore(actor: Actor, id: string): Promise<ActionState> {
  const cur = await db.query.labelTemplates.findFirst({ where: eq(labelTemplates.id, id), columns: { branchId: true, name: true } });
  if (!cur || !mayEdit(actor, cur.branchId)) return { ok: false, message: "Template not found." };
  await db.delete(labelTemplates).where(eq(labelTemplates.id, id));
  revalidatePath("/settings/labels");
  return { ok: true, message: `“${cur.name}” deleted.` };
}
