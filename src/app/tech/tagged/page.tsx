import type { Metadata } from "next";
import Link from "next/link";
import { ArrowRightLeft, AtSign } from "lucide-react";
import { AckButtons } from "@/components/tech/tech-buttons";
import { Card, EmptyState, PageHeader } from "@/components/ui/card";
import { StagePill } from "@/components/ui/status";
import { cn, timeAgo } from "@/lib/utils";
import { getActor } from "@/server/access";
import { getTaggedInbox } from "@/server/queries/tickets";

export const metadata: Metadata = { title: "Tagged" };

export default async function TaggedPage() {
  const actor = await getActor("technician");
  const rows = await getTaggedInbox(actor.id);

  return (
    <>
      <PageHeader eyebrow="Technician" title="Tagged" description="Jobs where a colleague asked for your help or handed work to you." />
      <Card className="overflow-hidden">
        {rows.length ? (
          <ul className="divide-y divide-line/80">
            {rows.map((r) => {
              const handoff = r.kind === "handoff";
              const Icon = handoff ? ArrowRightLeft : AtSign;
              return (
                <li key={r.tagId} className={cn("flex flex-wrap items-start gap-4 px-6 py-5", r.acknowledgedAt && "opacity-60")}>
                  <span className={cn("grid size-9 shrink-0 place-items-center rounded-full", r.acknowledgedAt ? "bg-canvas text-muted" : "bg-ink text-white")}>
                    <Icon className="size-4" />
                  </span>
                  <div className="min-w-0 flex-1">
                    <p className="text-[13px] text-muted">
                      <span className="font-medium text-ink">{r.byName ?? "Someone"}</span>{" "}
                      {handoff ? "handed off" : "tagged you on"} · {timeAgo(r.createdAt)}
                    </p>
                    <Link href={`/tech/tickets/${r.ticketId}`} className="mt-1 block hover:underline">
                      <span className="text-[15px] font-medium">
                        {r.brand} {r.deviceType} {r.model}
                      </span>
                      <span className="ml-2 font-mono text-[12px] text-muted">{r.jobSheetNo}</span>
                    </Link>
                    {r.note && <p className="mt-2 rounded-xl bg-canvas px-3.5 py-2.5 text-[14px] leading-relaxed text-ink-2">{r.note}</p>}
                  </div>
                  <div className="flex items-center gap-3">
                    <StagePill stage={r.stage} />
                    {!r.acknowledgedAt && <AckButtons tagId={r.tagId} handoff={handoff} />}
                  </div>
                </li>
              );
            })}
          </ul>
        ) : (
          <EmptyState title="No tags yet" description="When a colleague tags you on a job, it appears here." />
        )}
      </Card>
    </>
  );
}
