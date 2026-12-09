import Link from "next/link";
import { ArrowRightLeft, BadgeCheck, CircleDot, ClipboardCheck, FilePlus2, IndianRupee, KeyRound, MessageSquareText, Package, ShieldX, UserRound, Wallet, Wrench, AtSign } from "lucide-react";
import { EmptyState } from "@/components/ui/card";
import { Pill, StagePill } from "@/components/ui/status";
import type { TicketStage } from "@/lib/job-sheet";
import { ROLE_LABEL } from "@/lib/permissions";
import { fmtDateTime, timeAgo } from "@/lib/utils";
import type { ActionLogRow } from "@/server/queries/manager";

export type JobRow = {
  id: string;
  jobSheetNo: string;
  stage: TicketStage;
  brand: string;
  model: string;
  expectedDeliveryAt: Date | null;
  updatedAt?: Date;
  receivedAt: Date;
  customerName: string;
  techName: string | null;
  branchName: string;
  qaReturns?: number;
};

export function JobRows({ rows, empty, when = "due" }: { rows: JobRow[]; empty: string; when?: "due" | "received" | "updated" }) {
  if (!rows.length) return <EmptyState title={empty} />;
  const now = new Date();
  return (
    <ul className="divide-y divide-line/80 border-t border-line/80">
      {rows.map((r) => {
        const late = r.expectedDeliveryAt && r.expectedDeliveryAt < now;
        return (
          <li key={r.id}>
            <Link href={`/desk/tickets/${r.id}`} className="flex flex-wrap items-center gap-3 px-6 py-3 hover:bg-canvas/60">
              <span className="font-mono text-[13px] font-semibold">{r.jobSheetNo}</span>
              <StagePill stage={r.stage} />
              <span className="min-w-0 flex-1 truncate text-[13px] text-ink-2">
                {r.brand} {r.model} · {r.customerName}
              </span>
              {!!r.qaReturns && <Pill tone="warn">QA returns {r.qaReturns}</Pill>}
              <span className="text-[12px] text-muted">{r.techName ?? <span className="text-warn">Unassigned</span>}</span>
              <span className={`w-32 text-right text-[12px] tabular-nums ${when === "due" && late ? "font-medium text-bad" : "text-muted"}`}>
                {when === "due" ? (r.expectedDeliveryAt ? `due ${timeAgo(r.expectedDeliveryAt)}` : "no due date") : when === "updated" && r.updatedAt ? `idle since ${timeAgo(r.updatedAt)}` : `in ${timeAgo(r.receivedAt)}`}
              </span>
            </Link>
          </li>
        );
      })}
    </ul>
  );
}

const ICON: Record<string, typeof CircleDot> = {
  created: FilePlus2,
  stage_change: CircleDot,
  remark: MessageSquareText,
  assignment: UserRound,
  tag: AtSign,
  estimate_change: IndianRupee,
  credential_viewed: KeyRound,
  work_log: Wrench,
  qa_requested: ClipboardCheck,
  qa_approved: BadgeCheck,
  qa_rejected: ShieldX,
  payment: Wallet,
};

export function ActionLog({ rows, showAuthor = true }: { rows: ActionLogRow[]; showAuthor?: boolean }) {
  if (!rows.length) return <EmptyState title="No activity yet" />;
  return (
    <ol className="divide-y divide-line/80 border-t border-line/80">
      {rows.map((r) => {
        const Icon = r.source === "stock" ? Package : r.type === "tag" && r.body?.startsWith("Handoff") ? ArrowRightLeft : (ICON[r.type] ?? CircleDot);
        return (
          <li key={`${r.source}-${r.id}`} className="flex gap-3 px-6 py-3">
            <Icon className="mt-0.5 size-4 shrink-0 text-muted" />
            <div className="min-w-0 flex-1">
              <p className="flex flex-wrap items-baseline gap-x-2 text-[13px]">
                {showAuthor && <span className="font-medium">{r.authorName ?? "System"}</span>}
                {showAuthor && r.authorRole && <span className="text-[12px] text-muted">{ROLE_LABEL[r.authorRole]}</span>}
                {r.jobSheetNo && r.ticketId && (
                  <Link href={`/desk/tickets/${r.ticketId}`} className="font-mono text-[12px] text-ink-2 hover:underline">{r.jobSheetNo}</Link>
                )}
                {r.source === "stock" && r.itemId && (
                  <Link href={`/manage/inventory/${r.itemId}`} className="text-[12px] text-ink-2 hover:underline">Stock</Link>
                )}
                <span className="text-[12px] text-subtle">{r.branchName ?? ""}</span>
                <time className="ml-auto text-[12px] tabular-nums text-subtle" title={timeAgo(r.at)}>{fmtDateTime(r.at)}</time>
              </p>
              <p className="mt-0.5 whitespace-pre-wrap text-[13px] text-ink-2">{r.body}</p>
            </div>
          </li>
        );
      })}
    </ol>
  );
}
