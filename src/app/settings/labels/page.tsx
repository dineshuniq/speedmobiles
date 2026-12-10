import type { Metadata } from "next";
import Link from "next/link";
import { LabelTemplateForm } from "@/components/manage/label-template-form";
import { Card, CardHeader, PageHeader } from "@/components/ui/card";
import { Pill } from "@/components/ui/status";
import { DEFAULT_LABEL, LABEL_FIELDS, toRotation } from "@/lib/labels";
import { cn } from "@/lib/utils";
import { getActor, inScope } from "@/server/access";
import { listActiveBranches } from "@/server/queries/branches";
import { listLabelTemplates } from "@/server/queries/labels";

export const metadata: Metadata = { title: "Label printing" };

export default async function LabelSettingsPage({ searchParams }: PageProps<"/settings/labels">) {
  const actor = await getActor("manager", "admin");
  const sp = await searchParams;
  const [templates, all] = await Promise.all([listLabelTemplates(actor.branchIds), listActiveBranches()]);
  const branches = all.filter((b) => inScope(actor, b.id)).map((b) => ({ id: b.id, name: b.name }));
  const isAdmin = actor.role === "admin";
  const editId = typeof sp.edit === "string" ? sp.edit : null;
  const editing = templates.find((t) => t.id === editId && (isAdmin || (t.branchId && inScope(actor, t.branchId))));
  const branchName = (id: string | null) => (id ? (all.find((b) => b.id === id)?.name ?? "Branch") : "All branches");
  const fieldLabel = Object.fromEntries(LABEL_FIELDS.map((f) => [f.key, f.label]));

  return (
    <>
      <PageHeader
        eyebrow="Settings"
        title="Label printing"
        description="Templates for the TSC TTP-450 (and other thermal printers). Pick the label size, how many labels sit on each sheet, and what to print."
      />
      <div className="grid gap-6">
        <Card className="self-start overflow-hidden">
          <CardHeader title="Templates" action={<Link href="/settings/labels" className="text-[13px] font-medium text-ink-2 hover:text-ink">+ New</Link>} />
          <ul className="grid divide-line/80 border-t border-line/80 sm:grid-cols-2 xl:grid-cols-3">
            {templates.map((t) => (
              <li key={t.id}>
                <Link href={`/settings/labels?edit=${t.id}`} className={cn("block px-5 py-3 hover:bg-canvas/60", editing?.id === t.id && "bg-canvas")}>
                  <p className="flex items-center gap-2 text-[14px] font-medium">
                    {t.name}
                    {t.isDefault && <Pill tone="ok">Default</Pill>}
                  </p>
                  <p className="text-[12px] text-muted">
                    {t.widthMm} × {t.heightMm} mm{t.labelsAcross * t.labelsDown > 1 ? ` · ${t.labelsAcross} across × ${t.labelsDown} down` : ""} · {branchName(t.branchId)}
                  </p>
                  <p className="truncate text-[12px] text-subtle">{t.fields.map((f) => fieldLabel[f] ?? f).join(", ")}</p>
                </Link>
              </li>
            ))}
            {!templates.length && (
              <li className="px-5 py-4 text-[13px] text-muted">
                No templates yet — jobs print with the built-in {DEFAULT_LABEL.widthMm} × {DEFAULT_LABEL.heightMm} mm label.
              </li>
            )}
          </ul>
        </Card>
        <Card className="p-6 sm:p-7">
          <h2 className="mb-5 text-[16px] font-semibold">{editing ? `Edit “${editing.name}”` : "New template"}</h2>
          <LabelTemplateForm
            key={editing?.id ?? "new"}
            isAdmin={isAdmin}
            branches={branches}
            values={
              editing
                ? { ...editing, rotation: toRotation(editing.rotation), multiLabel: editing.multiLabel === "fixed" ? "fixed" : "auto" }
                : { ...DEFAULT_LABEL, name: "", branchId: isAdmin ? null : (branches[0]?.id ?? null), isDefault: templates.length === 0 }
            }
          />
        </Card>
      </div>
    </>
  );
}
