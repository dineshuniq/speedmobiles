import type { Metadata } from "next";
import Link from "next/link";
import { ActionLog, JobRows } from "@/components/manage/lists";
import { ButtonLink } from "@/components/ui/button";
import { Card, CardHeader, PageHeader, Stat } from "@/components/ui/card";
import { Pill } from "@/components/ui/status";
import { ROLE_LABEL } from "@/lib/permissions";
import { getActor } from "@/server/access";
import { getActionLog, getEscalations, getQaQueue, getTeamOverview } from "@/server/queries/manager";

export const metadata: Metadata = { title: "Team" };

export default async function ManagePage() {
  const actor = await getActor("manager", "admin");
  const scope = actor.branchIds;
  const [team, esc, qa, log] = await Promise.all([
    getTeamOverview(scope),
    getEscalations(scope),
    getQaQueue(scope),
    getActionLog(scope, { limit: 25 }),
  ]);
  const open = team.techs.reduce((a, t) => a + t.open, 0);

  return (
    <>
      <PageHeader
        eyebrow={actor.role === "admin" ? "All branches" : "Branch manager"}
        title="Team"
        description="Workload, escalations and everything your front desk and technicians did."
        actions={<ButtonLink href="/desk/qa" variant="secondary">QA desk{qa.length ? ` · ${qa.length}` : ""}</ButtonLink>}
      />

      <div className="mb-8 grid grid-cols-2 gap-4 md:grid-cols-4">
        <Stat label="On the bench" value={open} hint={`${team.techs.length} technician${team.techs.length === 1 ? "" : "s"}`} />
        <Stat label="Waiting for QA" value={qa.length} />
        <Stat label="Overdue" value={esc.overdue.length} hint="Past expected delivery" />
        <Stat label="Unassigned > 24h" value={esc.unassigned.length} />
      </div>

      <div className="grid gap-6 xl:grid-cols-2">
        <Card className="overflow-hidden">
          <CardHeader title="Technicians" description="Open jobs, QA and returns in the last 7 days." />
          <table className="w-full border-t border-line/80 text-[13px]">
            <thead className="text-left text-[12px] text-muted">
              <tr>
                <th className="px-6 py-2 font-medium">Name</th>
                <th className="px-2 py-2 text-right font-medium">Open</th>
                <th className="px-2 py-2 text-right font-medium">Overdue</th>
                <th className="px-2 py-2 text-right font-medium">At QA</th>
                <th className="px-2 py-2 text-right font-medium">Done 7d</th>
                <th className="px-6 py-2 text-right font-medium">QA returns</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-line/80">
              {team.techs.map((t) => (
                <tr key={t.id} className={t.banned ? "opacity-50" : ""}>
                  <td className="px-6 py-2.5">
                    <Link href={`/manage/staff/${t.id}`} className="font-medium hover:underline">{t.name}</Link>
                    <span className="ml-1.5 text-muted">{t.branchName}</span>
                  </td>
                  <td className="px-2 py-2.5 text-right tabular-nums">{t.open}</td>
                  <td className={`px-2 py-2.5 text-right tabular-nums ${t.overdue ? "font-semibold text-bad" : ""}`}>{t.overdue}</td>
                  <td className="px-2 py-2.5 text-right tabular-nums">{t.inQa}</td>
                  <td className="px-2 py-2.5 text-right tabular-nums">{t.doneWeek}</td>
                  <td className={`px-6 py-2.5 text-right tabular-nums ${t.returnedFromQa ? "text-warn" : ""}`}>{t.returnedFromQa}</td>
                </tr>
              ))}
              {!team.techs.length && (
                <tr><td colSpan={6} className="px-6 py-6 text-center text-muted">No technicians in your branches.</td></tr>
              )}
            </tbody>
          </table>
        </Card>

        <Card className="overflow-hidden">
          <CardHeader title="Front desk" description="Jobs booked and waiting on them." />
          <table className="w-full border-t border-line/80 text-[13px]">
            <thead className="text-left text-[12px] text-muted">
              <tr>
                <th className="px-6 py-2 font-medium">Name</th>
                <th className="px-2 py-2 text-right font-medium">Today</th>
                <th className="px-2 py-2 text-right font-medium">7 days</th>
                <th className="px-2 py-2 text-right font-medium">QA pending</th>
                <th className="px-6 py-2 text-right font-medium">Ready</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-line/80">
              {team.desk.map((d) => (
                <tr key={d.id} className={d.banned ? "opacity-50" : ""}>
                  <td className="px-6 py-2.5">
                    <Link href={`/manage/staff/${d.id}`} className="font-medium hover:underline">{d.name}</Link>
                    {d.role === "manager" && <Pill tone="info" className="ml-1.5 h-5 px-2 text-[11px]">{ROLE_LABEL.manager}</Pill>}
                    <span className="ml-1.5 text-muted">{d.branchName}</span>
                  </td>
                  <td className="px-2 py-2.5 text-right tabular-nums">{d.createdToday}</td>
                  <td className="px-2 py-2.5 text-right tabular-nums">{d.createdWeek}</td>
                  <td className="px-2 py-2.5 text-right tabular-nums">{d.qaPending}</td>
                  <td className="px-6 py-2.5 text-right tabular-nums">{d.readyForPickup}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </Card>

        <Card className="overflow-hidden">
          <CardHeader title="Overdue" description="Past the promised delivery time." />
          <JobRows rows={esc.overdue} empty="Nothing overdue." />
        </Card>
        <Card className="overflow-hidden">
          <CardHeader title="Sent back from QA" description="Reopened after a failed quality check." />
          <JobRows rows={esc.qaReturned} empty="No QA returns." />
        </Card>
        <Card className="overflow-hidden">
          <CardHeader title="Unassigned for over 24 hours" />
          <JobRows rows={esc.unassigned} empty="Every job has a technician." when="received" />
        </Card>
        <Card className="overflow-hidden">
          <CardHeader title="Stuck waiting > 48 hours" description="Awaiting approval or parts with no movement." />
          <JobRows rows={esc.stuck} empty="Nothing stuck." when="updated" />
        </Card>
      </div>

      <Card className="mt-6 overflow-hidden">
        <CardHeader title="Latest activity" action={<ButtonLink href="/manage/log" variant="ghost" size="sm">Full action log</ButtonLink>} />
        <ActionLog rows={log} />
      </Card>
    </>
  );
}
