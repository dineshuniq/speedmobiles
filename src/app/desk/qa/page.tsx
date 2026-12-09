import type { Metadata } from "next";
import { inlineIssues } from "@/lib/issues";
import Link from "next/link";
import { ClipboardCheck, RotateCcw } from "lucide-react";
import { Card, CardHeader, EmptyState, PageHeader } from "@/components/ui/card";
import { Pill } from "@/components/ui/status";
import { DESK_ROLES } from "@/lib/permissions";
import { fmtDateTime, timeAgo } from "@/lib/utils";
import { getActor } from "@/server/access";
import { getQaQueue } from "@/server/queries/manager";

export const metadata: Metadata = { title: "QA desk" };

export default async function QaDeskPage() {
  const actor = await getActor(...DESK_ROLES);
  const all = await getQaQueue(actor.branchIds);
  // Front desk gets the jobs they booked in; managers and admins get every job in their branches.
  const mine = actor.role === "front_desk" ? all.filter((r) => r.createdById === actor.id) : all;
  const others = actor.role === "front_desk" ? all.filter((r) => r.createdById !== actor.id) : [];

  return (
    <>
      <PageHeader
        eyebrow="Quality check"
        title="QA desk"
        description="Jobs a technician has finished. Check the device, then approve it for pickup or send it back with a reason."
      />
      <Card className="overflow-hidden">
        <CardHeader
          title={actor.role === "front_desk" ? "Waiting for you" : "Waiting for QA"}
          description={actor.role === "front_desk" ? "Jobs you created." : "Every job in your branches."}
        />
        <QaList rows={mine} />
      </Card>
      {others.length > 0 && (
        <Card className="mt-6 overflow-hidden">
          <CardHeader title="Also at QA in your branch" description="Booked by someone else — the branch manager sees these too." />
          <QaList rows={others} />
        </Card>
      )}
    </>
  );
}

function QaList({ rows }: { rows: Awaited<ReturnType<typeof getQaQueue>> }) {
  if (!rows.length) return <EmptyState title="Nothing waiting" description="Jobs sent to Quality Check appear here." />;
  return (
    <ul className="divide-y divide-line/80 border-t border-line/80">
      {rows.map((r) => (
        <li key={r.id}>
          <Link href={`/desk/tickets/${r.id}`} className="flex flex-wrap items-center gap-4 px-6 py-4 transition-colors hover:bg-canvas/60">
            <ClipboardCheck className="size-5 shrink-0 text-info" />
            <div className="min-w-0 flex-1">
              <p className="flex flex-wrap items-center gap-2">
                <span className="font-mono text-[14px] font-semibold">{r.jobSheetNo}</span>
                <span className="text-[14px]">{r.brand} {r.model}</span>
                {r.qaReturns > 0 && (
                  <Pill tone="warn">
                    <RotateCcw className="size-3" /> Returned {r.qaReturns}×
                  </Pill>
                )}
              </p>
              <p className="mt-0.5 truncate text-[13px] text-muted">
                {r.customerName} · {inlineIssues(r.problemReported)}
              </p>
            </div>
            <div className="text-right text-[12px] text-muted">
              <p>
                Tech <span className="font-medium text-ink">{r.techName ?? "—"}</span> · booked by {r.creatorName ?? "—"}
              </p>
              <p title={r.sentAt ? fmtDateTime(r.sentAt) : undefined}>
                {r.branchName} · sent {r.sentAt ? timeAgo(r.sentAt) : "—"}
              </p>
            </div>
          </Link>
        </li>
      ))}
    </ul>
  );
}
