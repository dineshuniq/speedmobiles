import type { Metadata } from "next";
import { RevenueChart } from "@/components/admin/revenue-chart";
import { AgeingChart, BarList, VolumeChart } from "@/components/manage/analytics-charts";
import { Card, CardHeader, PageHeader, Stat } from "@/components/ui/card";
import { ClearFilters, FilterChips, FilterDateRange, FilterSelect, LiveFilters } from "@/components/ui/live-filters";
import { PAYMENT_MODE_LABEL, STAGE_LABEL } from "@/lib/job-sheet";
import { PERIODS, resolvePeriod } from "@/lib/period";
import { formatINR } from "@/lib/utils";
import { getActor, inScope } from "@/server/access";
import { getAnalytics } from "@/server/queries/analytics";
import { listActiveBranches } from "@/server/queries/branches";

export const metadata: Metadata = { title: "Analytics" };

const str = (v: string | string[] | undefined) => (typeof v === "string" && v ? v : undefined);

export default async function AnalyticsPage({ searchParams }: PageProps<"/manage/analytics">) {
  const actor = await getActor("manager", "admin");
  const sp = await searchParams;
  const period = resolvePeriod(str(sp.period), str(sp.from), str(sp.to));
  const branches = (await listActiveBranches()).filter((b) => inScope(actor, b.id));
  const branch = str(sp.branch);
  const branchId = branch && branches.some((b) => b.id === branch) ? branch : null;
  const a = await getAnalytics(actor.branchIds, period, branchId);
  const t = a.totals;
  const paid = a.byMode.reduce((s, m) => s + m.total, 0);

  return (
    <>
      <PageHeader eyebrow="Analytics" title="Branch performance" description={`${period.label} · revenue is counted when a job is delivered`} />

      <LiveFilters className="mb-6">
        <FilterChips param="period" fallback="month" options={PERIODS.filter((p) => p.key !== "custom").map((p) => ({ value: p.key, label: p.label }))} />
        <FilterDateRange extra={{ period: "custom" }} />
        {branches.length > 1 && <FilterSelect param="branch" label="Branch" allLabel="All my branches" options={branches.map((b) => ({ value: b.id, label: b.name }))} />}
        <ClearFilters params={["period", "from", "to", "branch"]} />
      </LiveFilters>

      <div className="grid grid-cols-2 gap-4 lg:grid-cols-4">
        <Stat label="Revenue" value={formatINR(t.revenue)} hint={`${t.delivered} job${t.delivered === 1 ? "" : "s"} delivered`} />
        <Stat label="Jobs received" value={t.received} hint={period.label} />
        <Stat label="Pending jobs" value={t.open} hint="Not yet delivered" />
        <Stat label="To collect" value={formatINR(t.toCollect)} hint={`${t.toCollectJobs} ready for pickup`} />
      </div>

      <div className="mt-6 grid gap-6 xl:grid-cols-2">
        <Card className="p-6">
          <h2 className="text-[15px] font-semibold tracking-[-0.01em]">Revenue</h2>
          <RevenueChart points={a.volumes.map((v) => ({ day: v.day, revenue: v.revenue, jobs: v.delivered }))} />
        </Card>
        <Card className="p-6">
          <h2 className="text-[15px] font-semibold tracking-[-0.01em]">Job volume</h2>
          <VolumeChart points={a.volumes} />
        </Card>

        <Card>
          <CardHeader title="Revenue by branch" description="Delivered jobs in the period." />
          <div className="px-6 pb-6">
            <BarList money rows={a.byBranch.map((b) => ({ key: b.id, label: b.name, value: b.revenue, sub: `${b.jobs} jobs` }))} empty="No deliveries in this period." />
          </div>
        </Card>
        <Card>
          <CardHeader title="Status pipeline" description="Every open job right now, by stage." />
          <div className="px-6 pb-6">
            <BarList rows={a.pipeline.map((p) => ({ key: p.stage, label: STAGE_LABEL[p.stage], value: p.n }))} empty="No open jobs." />
          </div>
        </Card>

        <Card>
          <CardHeader title="Customer pendings · ageing" description="Open jobs by how long the device has been with us." />
          <div className="px-6 pb-6">
            <AgeingChart rows={a.ageing} />
          </div>
        </Card>
        <Card className="overflow-hidden">
          <CardHeader title="Pending by branch" description="Repairing, ready, overdue and money still to collect." />
          <table className="w-full border-t border-line/80 text-[13px]">
            <thead className="text-left text-[12px] text-muted">
              <tr>
                <th className="px-6 py-2 font-medium">Branch</th>
                <th className="px-2 py-2 text-right font-medium">In repair</th>
                <th className="px-2 py-2 text-right font-medium">Ready</th>
                <th className="px-2 py-2 text-right font-medium">Overdue</th>
                <th className="px-6 py-2 text-right font-medium">To collect</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-line/80">
              {a.pendingByBranch.map((b) => (
                <tr key={b.id}>
                  <td className="px-6 py-2.5 font-medium">{b.name}</td>
                  <td className="px-2 py-2.5 text-right tabular-nums">{b.repairing}</td>
                  <td className="px-2 py-2.5 text-right tabular-nums">{b.ready}</td>
                  <td className={`px-2 py-2.5 text-right tabular-nums ${b.overdue ? "font-semibold text-bad" : ""}`}>{b.overdue}</td>
                  <td className="px-6 py-2.5 text-right tabular-nums">{formatINR(b.due)}</td>
                </tr>
              ))}
              {!a.pendingByBranch.length && (
                <tr><td colSpan={5} className="px-6 py-6 text-center text-muted">Nothing pending.</td></tr>
              )}
            </tbody>
          </table>
          {a.byMode.length > 0 && (
            <p className="border-t border-line/80 px-6 py-3 text-[13px] text-muted">
              Collected at the counter: {a.byMode.map((m) => `${PAYMENT_MODE_LABEL[m.mode as keyof typeof PAYMENT_MODE_LABEL] ?? m.mode} ${formatINR(m.total)} (${m.count})`).join(" · ")} · total {formatINR(paid)}
            </p>
          )}
        </Card>
      </div>
    </>
  );
}
