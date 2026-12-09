import Link from "next/link";
import { inlineIssues } from "@/lib/issues";
import { ChevronRight } from "lucide-react";
import { EmptyState } from "@/components/ui/card";
import { StagePill } from "@/components/ui/status";
import { cn, fmtDateTime, fmtDay, timeAgo } from "@/lib/utils";
import type { TicketRow } from "@/server/queries/tickets";

type Meta = "received" | "expected" | "viewed" | "done" | "delivered";

export function TicketList({
  rows,
  hrefBase,
  meta = "received",
  showBranch,
  showTech = true,
  empty,
  compact,
}: {
  rows: TicketRow[];
  hrefBase: string;
  meta?: Meta;
  showBranch?: boolean;
  showTech?: boolean;
  empty?: { title: string; description?: string };
  compact?: boolean;
}) {
  if (!rows.length) return <EmptyState title={empty?.title ?? "Nothing here"} description={empty?.description} />;

  return (
    <ul className="divide-y divide-line/80">
      {rows.map((t) => (
        <li key={t.id}>
          <Link
            href={`${hrefBase}/${t.id}`}
            className={cn(
              "group grid grid-cols-[1fr_auto] items-center gap-x-6 gap-y-1 px-6 transition-colors hover:bg-canvas/70 md:grid-cols-[160px_minmax(0,1fr)_minmax(0,1.4fr)_170px] lg:grid-cols-[160px_minmax(0,1fr)_minmax(0,1.4fr)_120px_170px]",
              compact ? "py-3" : "py-4",
            )}
          >
            <div className="min-w-0">
              <p className="font-mono text-[13px] font-medium">{t.jobSheetNo}</p>
              <p className="text-[12px] text-muted">
                {showBranch ? `${t.branchName} · ` : ""}
                {metaText(t, meta)}
              </p>
            </div>
            <div className="hidden min-w-0 md:block">
              <p className="truncate text-[14px] font-medium">{t.customerName}</p>
              <p className="font-mono text-[12px] text-muted">{t.customerMobile}</p>
            </div>
            <div className="col-span-2 row-start-2 min-w-0 md:col-span-1 md:row-start-auto">
              <p className="truncate text-[14px]">
                {t.brand} {t.deviceType} {t.model}
              </p>
              <p className="truncate text-[12px] text-muted">{inlineIssues(t.problemReported)}</p>
            </div>
            <div className="hidden text-right text-[12px] text-muted lg:block">
              {showTech && (t.techName ?? <span className="text-subtle">Unassigned</span>)}
            </div>
            <div className="col-start-2 row-start-1 flex items-center justify-end gap-2 md:col-start-auto md:row-start-auto">
              <StagePill stage={t.stage} />
              <ChevronRight className="hidden size-4 text-subtle transition-transform group-hover:translate-x-0.5 md:block" />
            </div>
          </Link>
        </li>
      ))}
    </ul>
  );
}

function metaText(t: TicketRow, meta: Meta) {
  switch (meta) {
    case "expected":
      return t.expectedDeliveryAt ? `Due ${fmtDay(t.expectedDeliveryAt)}` : `Received ${timeAgo(t.receivedAt)}`;
    case "viewed":
      return `Checked ${timeAgo(t.lastCustomerViewAt)} · ${t.customerViewCount}×`;
    case "done":
      return `Ready ${timeAgo(t.doneAt)}`;
    case "delivered":
      return `Delivered ${timeAgo(t.deliveredAt)}`;
    default:
      return fmtDateTime(t.receivedAt);
  }
}
