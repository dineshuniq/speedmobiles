"use client";

import { ArrowLeft, Download, Printer, Settings2 } from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect } from "react";
import { Button, ButtonLink, buttonClass } from "@/components/ui/button";
import { fitLabels } from "@/components/labels/label-sheets";
import { LABEL_ROTATIONS, type LabelRotation, type LabelSpec } from "@/lib/labels";

export function LabelToolbar({
  ticketId,
  jobSheetNo,
  auto,
  spec,
  savedRotation,
  copies,
  autoCopies,
  labelsPerSet,
  templates,
  canConfigure,
}: {
  ticketId: string;
  jobSheetNo: string;
  auto: boolean;
  spec: LabelSpec & { id: string | null };
  /** The template's own angle; the page can override it for one print. */
  savedRotation: LabelRotation;
  copies: number;
  autoCopies: number;
  labelsPerSet: number;
  templates: { id: string; name: string; size: string }[];
  canConfigure: boolean;
}) {
  const router = useRouter();

  useEffect(() => {
    fitLabels();
    if (!auto) return;
    const t = setTimeout(() => window.print(), 450); // let fonts settle
    return () => clearTimeout(t);
  }, [auto]);

  const angle: Record<string, string> = spec.rotation !== savedRotation ? { angle: String(spec.rotation) } : {};
  const go = (k: string, v: string | null) => {
    const q = new URLSearchParams({ ...(spec.id ? { template: spec.id } : {}), ...(copies !== autoCopies ? { copies: String(copies) } : {}), ...angle });
    if (k === "template") q.delete("angle"); // each template has its own angle
    if (v) q.set(k, v);
    else q.delete(k);
    router.replace(`/print/label/${ticketId}?${q}`);
  };
  const tspl = `/print/label/${ticketId}/tspl?${new URLSearchParams({ ...(spec.id ? { template: spec.id } : {}), copies: String(copies), ...angle })}`;

  return (
    <div className="no-print mx-auto mb-6 flex max-w-[720px] flex-col gap-4 px-4">
      <div className="flex items-center justify-between gap-3">
        <ButtonLink href={`/desk/tickets/${ticketId}`} variant="ghost" size="sm">
          <ArrowLeft className="size-4" /> Back to {jobSheetNo}
        </ButtonLink>
        <div className="flex gap-2">
          <a href={tspl} download className={buttonClass("secondary", "sm")} title="Raw TSPL for TSC printers (send to the printer’s raw queue or port 9100)">
            <Download className="size-4" /> TSPL (.prn)
          </a>
          <Button size="sm" onClick={() => window.print()}>
            <Printer className="size-4" /> Print {copies * labelsPerSet} label{copies * labelsPerSet === 1 ? "" : "s"}
          </Button>
        </div>
      </div>
      <div className="flex flex-wrap items-center gap-3 rounded-2xl border border-line bg-surface px-4 py-3 text-[13px]">
        <label className="flex items-center gap-2">
          <span className="text-muted">Template</span>
          <select
            value={spec.id ?? ""}
            onChange={(e) => go("template", e.target.value || null)}
            className="h-8 rounded-lg border border-line bg-surface px-2"
          >
            <option value="">{spec.id ? "Branch default" : `${spec.name} (default)`}</option>
            {templates.map((t) => (
              <option key={t.id} value={t.id}>
                {t.name} · {t.size}
              </option>
            ))}
          </select>
        </label>
        <label className="flex items-center gap-2">
          <span className="text-muted">Copies</span>
          <select value={copies} onChange={(e) => go("copies", e.target.value === String(autoCopies) ? null : e.target.value)} className="h-8 rounded-lg border border-line bg-surface px-2">
            {[1, 2, 3, 4, 5, 6].map((n) => (
              <option key={n} value={n}>
                {n}
                {n === autoCopies ? " (auto)" : ""}
              </option>
            ))}
          </select>
        </label>
        <label className="flex items-center gap-2">
          <span className="text-muted">Print angle</span>
          <select value={spec.rotation} onChange={(e) => go("angle", e.target.value === String(savedRotation) ? null : e.target.value)} className="h-8 rounded-lg border border-line bg-surface px-2">
            {LABEL_ROTATIONS.map((r) => (
              <option key={r} value={r}>
                {r}°{r === savedRotation ? " (template)" : ""}
              </option>
            ))}
          </select>
        </label>
        <span className="text-muted">
          {spec.widthMm} × {spec.heightMm} mm · gap {spec.gapMm} mm · {spec.dpi} dpi
          {labelsPerSet > 1 ? ` · content runs over ${labelsPerSet} labels` : ""}
        </span>
        {canConfigure && <Link href="/settings/labels" className="ml-auto inline-flex items-center gap-1 text-ink-2 hover:text-ink">
          <Settings2 className="size-3.5" /> Label settings
        </Link>}
      </div>
      <p className="text-[12px] text-subtle">
        In the print dialog choose your label printer, a paper size that matches the label, Portrait layout and scale 100%. If the print
        still comes out turned, change the print angle here; save it on the template to keep it.
      </p>
    </div>
  );
}
