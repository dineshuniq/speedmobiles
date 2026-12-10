import "server-only";
import { and, asc, desc, eq, inArray, isNull, or } from "drizzle-orm";
import { db } from "@/db";
import { labelTemplates } from "@/db/schema";
import { inlineIssues } from "@/lib/issues";
import { cleanSpec, DEFAULT_LABEL, toRotation, type LabelData, type LabelSpec } from "@/lib/labels";

/** Templates visible to the viewer: global ones + their branches'. */
export async function listLabelTemplates(scope: string[] | null) {
  return db
    .select()
    .from(labelTemplates)
    .where(scope === null ? undefined : or(isNull(labelTemplates.branchId), scope.length ? inArray(labelTemplates.branchId, scope) : undefined))
    .orderBy(desc(labelTemplates.isDefault), asc(labelTemplates.name));
}

export type LabelTemplate = typeof labelTemplates.$inferSelect;

/** The template to print with: branch default, else global default, else built-in. */
export async function defaultLabelFor(branchId: string): Promise<Pick<LabelTemplate, "name" | "widthMm" | "heightMm" | "gapMm" | "dpi" | "fields" | "multiLabel" | "copies" | "labelsAcross" | "labelsDown" | "colGapMm" | "rowGapMm" | "rotation"> & { id: string | null }> {
  const rows = await db
    .select()
    .from(labelTemplates)
    .where(and(eq(labelTemplates.isDefault, true), or(eq(labelTemplates.branchId, branchId), isNull(labelTemplates.branchId))));
  const pick = rows.find((r) => r.branchId === branchId) ?? rows.find((r) => r.branchId === null);
  return pick ?? { ...DEFAULT_LABEL, id: null };
}

type LabelTicket = {
  jobSheetNo: string;
  brand: string;
  deviceType: string;
  model: string;
  serialNumber: string | null;
  problemReported: string | null;
  expectedDeliveryAt: Date | null;
  receivedAt: Date;
  customer: { name: string; mobile: string };
  branch: { name: string; displayName: string | null };
  assignedTechnician: { name: string } | null;
};

/** Text for every printable field of a job label. */
export function labelDataFor(t: LabelTicket): LabelData {
  const day = (d: Date | null) =>
    d ? d.toLocaleString("en-IN", { timeZone: "Asia/Kolkata", day: "2-digit", month: "short", hour: "numeric", minute: "2-digit", hour12: true }) : null;
  return {
    jobId: t.jobSheetNo,
    company: t.branch.displayName || "Speed Mobiles",
    client: t.customer.name,
    mobile: t.customer.mobile,
    device: [t.brand, t.model].filter(Boolean).join(" ") + (t.deviceType ? ` (${t.deviceType})` : ""),
    serial: t.serialNumber,
    problem: inlineIssues(t.problemReported),
    expected: day(t.expectedDeliveryAt),
    received: day(t.receivedAt),
    technician: t.assignedTechnician?.name ?? null,
    branch: t.branch.name,
  };
}

/** Pick a template the viewer may use (by id), else the branch default. */
export async function labelSpecFor(branchId: string, templateId: string | null | undefined, scope: string[] | null): Promise<LabelSpec & { id: string | null }> {
  if (templateId && /^[0-9a-f-]{36}$/i.test(templateId)) {
    const all = await listLabelTemplates(scope);
    const t = all.find((x) => x.id === templateId && (x.branchId === null || x.branchId === branchId));
    if (t) return { ...cleanSpec({ ...t, rotation: toRotation(t.rotation), multiLabel: t.multiLabel === "fixed" ? "fixed" : "auto" }), id: t.id };
  }
  const d = await defaultLabelFor(branchId);
  return { ...cleanSpec({ ...d, rotation: toRotation(d.rotation), multiLabel: d.multiLabel === "fixed" ? "fixed" : "auto" }), id: d.id };
}
