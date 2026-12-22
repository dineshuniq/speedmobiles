import type { Metadata } from "next";
import { Plus } from "lucide-react";
import { after } from "next/server";
import { SearchBox } from "@/components/desk/search-box";
import { TicketList } from "@/components/desk/ticket-list";
import { ActionLog } from "@/components/manage/lists";
import { ButtonLink } from "@/components/ui/button";
import { Card, CardHeader, PageHeader, Stat } from "@/components/ui/card";
import { getActor } from "@/server/access";
import { DESK_ROLES } from "@/lib/permissions";
import { purgeExpiredCredentials } from "@/server/purge";
import { getDeskDashboard } from "@/server/queries/tickets";
import { getActionLog } from "@/server/queries/manager";

export const metadata: Metadata = { title: "Dashboard" };

function greeting() {
  const h = Number(new Intl.DateTimeFormat("en-IN", { hour: "numeric", hour12: false, timeZone: "Asia/Kolkata" }).format(new Date()));
  return h < 12 ? "Good morning" : h < 17 ? "Good afternoon" : "Good evening";
}

export default async function DeskDashboard() {
  const actor = await getActor(...DESK_ROLES);
  const isAdmin = actor.role === "admin";
  const [d, log] = await Promise.all([getDeskDashboard(actor.branchIds), isAdmin ? getActionLog(actor.branchIds, { limit: 12 }) : null]);
  after(purgeExpiredCredentials); // belt-and-braces alongside the daily cron
  const showBranch = actor.branchIds === null || actor.branchIds.length > 1;

  return (
    <>
      <PageHeader
        eyebrow={actor.role === "manager" ? "Branch desk" : "Front desk"}
        title={`${greeting()}, ${actor.name.split(" ")[0]}.`}
        actions={
          <ButtonLink href="/desk/tickets/new" size="lg">
            <Plus className="size-4" /> New job sheet
          </ButtonLink>
        }
      />

      <SearchBox action="/desk/tickets" placeholder="Search job sheet no., mobile, name or device…" className="mb-8 max-w-2xl" hidden={{ view: "all" }} />

      <div className="mb-8 grid grid-cols-2 gap-4 md:grid-cols-4">
        <Stat label="Ready for pickup" value={d.counts.ready} hint="Done, awaiting customer" />
        <Stat label="In progress" value={d.counts.inProgress} hint={d.counts.awaitingApproval ? `${d.counts.awaitingApproval} awaiting approval` : "On the bench"} />
        <Stat label="Received today" value={d.counts.receivedToday} />
        <Stat label="Delivered today" value={d.counts.deliveredToday} />
      </div>

      <div className="grid gap-6 xl:grid-cols-2">
        <Card>
          <CardHeader
            title="Completed — ready for pickup"
            description="Repairs marked Done. Call the customer, then deliver."
            action={<ButtonLink href="/desk/tickets?view=done" variant="ghost" size="sm">View all</ButtonLink>}
          />
          <TicketList
            rows={d.readyForPickup}
            hrefBase="/desk/tickets"
            meta="done"
            showBranch={showBranch}
            showTech={false}
            compact
            empty={{ title: "Nothing waiting for pickup", description: "Jobs moved to Done appear here first." }}
          />
          {d.recentlyDelivered.length > 0 && (
            <>
              <p className="border-t border-line/80 px-6 pt-4 pb-1 text-[12px] font-medium uppercase tracking-[0.08em] text-muted">
                Delivered in the last 3 days
              </p>
              <TicketList rows={d.recentlyDelivered} hrefBase="/desk/tickets" meta="delivered" showBranch={showBranch} showTech={false} compact />
            </>
          )}
        </Card>

        {log ? (
          <Card className="overflow-hidden">
            <CardHeader
              title="Activity log"
              description="Who did what, newest first."
              action={<ButtonLink href="/manage/log" variant="ghost" size="sm">View all</ButtonLink>}
            />
            <ActionLog rows={log} />
          </Card>
        ) : (
        <Card>
          <CardHeader
            title="Recently checked by customers"
            description="Status lookups in the last 72 hours — a good moment to call with an update."
          />
          <TicketList
            rows={d.recentlyChecked}
            hrefBase="/desk/tickets"
            meta="viewed"
            showBranch={showBranch}
            showTech={false}
            compact
            empty={{ title: "No lookups yet", description: "When a customer scans their QR or checks status online, it shows up here." }}
          />
        </Card>
        )}
      </div>
    </>
  );
}
