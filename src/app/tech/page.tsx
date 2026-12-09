import type { Metadata } from "next";
import { inlineIssues } from "@/lib/issues";
import Link from "next/link";
import { TicketList } from "@/components/desk/ticket-list";
import { ClaimButton } from "@/components/tech/tech-buttons";
import { Card, CardHeader, EmptyState, PageHeader, Stat } from "@/components/ui/card";
import { StagePill } from "@/components/ui/status";
import { OPEN_STAGES, STAGE_LABEL } from "@/lib/job-sheet";
import { timeAgo } from "@/lib/utils";
import { getActor } from "@/server/access";
import { getTechQueue } from "@/server/queries/tickets";

export const metadata: Metadata = { title: "My queue" };

export default async function TechQueuePage() {
  const actor = await getActor("technician");
  const { mine, unassigned } = await getTechQueue(actor.id, actor.branchIds);
  const now = new Date();
  const overdue = mine.filter((t) => t.stage !== "done" && t.expectedDeliveryAt && t.expectedDeliveryAt < now).length;
  const groups = OPEN_STAGES.map((s) => ({ stage: s, rows: mine.filter((t) => t.stage === s) })).filter((g) => g.rows.length);

  return (
    <>
      <PageHeader eyebrow="Technician" title="My queue" description="Jobs assigned to you, ordered by expected delivery." />

      <div className="mb-8 grid grid-cols-2 gap-4 md:grid-cols-4">
        <Stat label="Assigned to me" value={mine.length} />
        <Stat label="On the bench" value={mine.filter((t) => t.stage !== "done").length} />
        <Stat label="Overdue" value={overdue} hint="Past expected delivery" />
        <Stat label="Unassigned in branch" value={unassigned.length} />
      </div>

      <div className="grid gap-6 xl:grid-cols-[minmax(0,1fr)_400px]">
        <div className="flex flex-col gap-6">
          {groups.length ? (
            groups.map((g) => (
              <Card key={g.stage} className="overflow-hidden">
                <CardHeader title={STAGE_LABEL[g.stage]} description={`${g.rows.length} job${g.rows.length === 1 ? "" : "s"}`} />
                <TicketList rows={g.rows} hrefBase="/tech/tickets" meta="expected" showTech={false} compact />
              </Card>
            ))
          ) : (
            <Card>
              <EmptyState title="Your bench is clear" description="Pick up an unassigned job, or wait for the front desk to assign one." />
            </Card>
          )}
        </div>

        <Card className="self-start overflow-hidden">
          <CardHeader title="Unassigned" description="Waiting for a technician in your branch." />
          {unassigned.length ? (
            <ul className="divide-y divide-line/80 border-t border-line/80">
              {unassigned.map((t) => (
                <li key={t.id} className="flex items-center justify-between gap-3 px-6 py-3.5">
                  <Link href={`/tech/tickets/${t.id}`} className="min-w-0 hover:underline">
                    <p className="truncate text-[14px] font-medium">
                      {t.brand} {t.deviceType} {t.model}
                    </p>
                    <p className="truncate text-[12px] text-muted">
                      <span className="font-mono">{t.jobSheetNo}</span> · {timeAgo(t.receivedAt)} · {inlineIssues(t.problemReported)}
                    </p>
                  </Link>
                  <div className="flex shrink-0 items-center gap-2">
                    <StagePill stage={t.stage} className="hidden sm:inline-flex" />
                    <ClaimButton ticketId={t.id} />
                  </div>
                </li>
              ))}
            </ul>
          ) : (
            <EmptyState title="All jobs are assigned" />
          )}
        </Card>
      </div>
    </>
  );
}
