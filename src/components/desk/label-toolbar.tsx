"use client";

import { ArrowLeft, Download, Printer, Settings2 } from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect } from "react";
import { Button, ButtonLink, buttonClass } from "@/components/ui/button";
import type { LabelSpec } from "@/lib/labels";

/**
 * Safety net for the no-clipping promise: if the printer font renders wider than the
 * layout engine estimated, shrink that block until every line fits its box.
 */
function fitAll() {
  document.querySelectorAll<HTMLElement>("[data-fit]").forEach((el) => {
    let size = parseFloat(getComputedStyle(el).fontSize);
    const lines = Array.from(el.children) as HTMLElement[];
    const tooWide = () => lines.some((l) => l.scrollWidth > el.clientWidth + 0.5);
    for (let i = 0; i < 30 && tooWide(); i++) {
      size *= 0.95;
      el.style.fontSize = `${size}px`;
    }
  });
}

export function LabelToolbar({
  ticketId,
  jobSheetNo,
  auto,
  spec,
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
  copies: number;
  autoCopies: number;
  labelsPerSet: number;
  templates: { id: string; name: string; size: string }[];
  canConfigure: boolean;
}) {
  const router = useRouter();

  useEffect(() => {
    fitAll();
    if (!auto) return;
    const t = setTimeout(() => window.print(), 450); // let fonts settle
    return () => clearTimeout(t);
  }, [auto]);

  const go = (k: string, v: string | null) => {
    const q = new URLSearchParams({ ...(spec.id ? { template: spec.id } : {}), ...(copies !== autoCopies ? { copies: String(copies) } : {}) });
    if (v) q.set(k, v);
    else q.delete(k);
    router.replace(`/print/label/${ticketId}?${q}`);
  };
  const tspl = `/print/label/${ticketId}/tspl?${new URLSearchParams({ ...(spec.id ? { template: spec.id } : {}), copies: String(copies) })}`;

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
        <span className="text-muted">
          {spec.widthMm} × {spec.heightMm} mm · gap {spec.gapMm} mm · {spec.dpi} dpi
          {labelsPerSet > 1 ? ` · content runs over ${labelsPerSet} labels` : ""}
        </span>
        {canConfigure && <Link href="/settings/labels" className="ml-auto inline-flex items-center gap-1 text-ink-2 hover:text-ink">
          <Settings2 className="size-3.5" /> Label settings
        </Link>}
      </div>
      <p className="text-[12px] text-subtle">
        In the print dialog choose the TSC TTP-450 (or your label printer), set margins to None and scale to 100%. The paper size is
        taken from the template.
      </p>
    </div>
  );
}
