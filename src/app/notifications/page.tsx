import type { Metadata } from "next";
import Link from "next/link";
import { BadgeCheck, Bell, ClipboardCheck, ShieldX, UserRound } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card, EmptyState, PageHeader } from "@/components/ui/card";
import { cn, fmtDateTime, timeAgo } from "@/lib/utils";
import { getActor } from "@/server/access";
import { markRead } from "@/server/actions/tickets";
import { listNotifications } from "@/server/services/notifications";

export const metadata: Metadata = { title: "Notifications" };

const ICON = { qa_requested: ClipboardCheck, qa_rejected: ShieldX, qa_approved: BadgeCheck, assigned: UserRound } as const;

export default async function NotificationsPage() {
  const actor = await getActor();
  const items = await listNotifications(actor.id, 100);
  const unread = items.filter((n) => !n.readAt).length;
  const base = actor.role === "technician" ? "/tech/tickets" : "/desk/tickets";

  return (
    <>
      <PageHeader
        title="Notifications"
        description={unread ? `${unread} unread` : "You’re all caught up."}
        actions={
          unread > 0 && (
            <form action={async () => { "use server"; await markRead(); }}>
              <Button type="submit" variant="secondary" size="sm">Mark all as read</Button>
            </form>
          )
        }
      />
      <Card className="overflow-hidden">
        {!items.length ? (
          <EmptyState title="No notifications yet" description="QA requests, QA results and job assignments show up here." />
        ) : (
          <ul className="divide-y divide-line/80">
            {items.map((n) => {
              const Icon = ICON[n.kind as keyof typeof ICON] ?? Bell;
              const body = (
                <div className={cn("flex gap-4 px-6 py-4", !n.readAt && "bg-info-soft/40")}>
                  <Icon className={cn("mt-0.5 size-5 shrink-0", n.kind === "qa_rejected" ? "text-bad" : n.kind === "qa_approved" ? "text-ok" : "text-info")} />
                  <div className="min-w-0 flex-1">
                    <p className="flex flex-wrap items-baseline justify-between gap-2">
                      <span className={cn("text-[14px]", !n.readAt && "font-semibold")}>{n.title}</span>
                      <span className="text-[12px] tabular-nums text-subtle" title={timeAgo(n.createdAt)}>{fmtDateTime(n.createdAt)}</span>
                    </p>
                    {n.body && <p className="mt-0.5 whitespace-pre-wrap text-[13px] text-ink-2">{n.body}</p>}
                  </div>
                </div>
              );
              return <li key={n.id}>{n.ticketId ? <Link href={`${base}/${n.ticketId}`} className="block hover:bg-canvas/60">{body}</Link> : body}</li>;
            })}
          </ul>
        )}
      </Card>
    </>
  );
}
