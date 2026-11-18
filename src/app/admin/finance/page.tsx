import type { Metadata } from "next";
import Link from "next/link";
import { Download, Info } from "lucide-react";
import { RevenueChart } from "@/components/admin/revenue-chart";
import { Card, CardHeader, EmptyState, PageHeader } from "@/components/ui/card";
import { ClearFilters, FilterChips, FilterDateRange, FilterSelect, LiveFilters, LiveSearch } from "@/components/ui/live-filters";
import { PERIODS, resolvePeriod } from "@/lib/period";
import { cn, fmtDate, formatINR, timeAgo } from "@/lib/utils";
import { getActor } from "@/server/access";
import { listAllBranches } from "@/server/queries/branches";
import { getFinance, listFinanceJobs, listToCollect } from "@/server/queries/finance";
import { listTechnicians } from "@/server/queries/tickets";

export const metadata: Metadata = { title: "Finance" };

const plural = (n: number, w: string) => `${n} ${w}${n === 1 ? "" : "s"}`;
const str = (v: string | string[] | undefined) => (typeof v === "string" ? v : undefined);

export default async function FinancePage({ searchParams }: PageProps<"/admin/finance">) {
  await getActor("admin");
  const sp = await searchParams;
  const period = resolvePeriod(str(sp.period), str(sp.from), str(sp.to));
  const branchId = str(sp.branch) ?? null;
  const technicianId = str(sp.tech) ?? null;
  const q = str(sp.q) ?? "";
  const f = { period, branchId, technicianId, q };

  const [data, jobs, collect, branches, techs] = await Promise.all([
    getFinance(f),
    listFinanceJobs(f, 200),
    listToCollect(f),
    listAllBranches(),
    listTechnicians(),
  ]);
  const t = data.totals;
  const exportQs = new URLSearchParams(Object.entries({ period: period.key, from: period.fromYmd, to: period.toYmd, branch: branchId ?? "", tech: technicianId ?? "", q }).filter(([, v]) => v) as [string, string][]);

  return (
    <>
      <PageHeader
        eyebrow="Admin"
        title="Finance"
        description={`${period.label} · revenue is counted when a job is delivered`}
        actions={
          <a href={`/admin/finance/export?${exportQs}`} className="inline-flex h-10 items-center gap-2 rounded-full border border-line-strong bg-surface px-5 text-sm font-medium hover:border-ink/40">
            <Download className="size-4" /> Export CSV
          </a>
        }
      />

      <LiveFilters className="mb-6">
        <FilterChips param="period" fallback="month" options={PERIODS.filter((p) => p.key !== "custom").map((p) => ({ value: p.key, label: p.label }))} />
        <FilterDateRange extra={{ period: "custom" }} />
        <FilterSelect param="branch" label="Branch" allLabel="All branches" options={branches.map((b) => ({ value: b.id, label: b.name }))} />
        <FilterSelect param="tech" label="Specialist" allLabel="All specialists" options={techs.map((x) => ({ value: x.id, label: x.name }))} />
        <ClearFilters params={["period", "from", "to", "branch", "tech", "q"]} />
      </LiveFilters>

      {/* Headline figures */}
      <div className="grid grid-cols-2 gap-4 lg:grid-cols-4">
        <Kpi label="Revenue" value={formatINR(t.revenue)} hint={`${t.jobs} job${t.jobs === 1 ? "" : "s"} delivered`} strong />
        <Kpi label="Gross margin" value={formatINR(t.grossMargin)} hint={t.marginPct != null ? `${t.marginPct}% after ${formatINR(t.partsCost)} parts` : "No deliveries yet"} />
        <Kpi label="Average job" value={formatINR(t.avgTicket)} hint={t.turnaroundDays != null ? `${t.turnaroundDays} days in the shop` : undefined} />
        <Kpi label="Advances taken" value={formatINR(t.advance)} hint={`${t.received} job${t.received === 1 ? "" : "s"} received`} />
      </div>
      <div className="mt-4 grid grid-cols-1 gap-4 sm:grid-cols-3">
        <Kpi label="To collect now" value={formatINR(t.toCollect)} hint={`${t.toCollectJobs} ready, waiting for pickup`} tone={t.toCollect ? "warn" : undefined} />
        <Kpi label="Pipeline" value={formatINR(t.pipeline)} hint={`${t.pipelineJobs} open job${t.pipelineJobs === 1 ? "" : "s"} at estimate`} />
        <Kpi label="Stock value" value={formatINR(t.stockValue)} hint="Inventory at cost price" />
      </div>

      <Card className="mt-6 p-6">
        <h2 className="text-[15px] font-semibold tracking-[-0.01em]">Revenue</h2>
        <RevenueChart points={data.daily} />
      </Card>

      <div className="mt-6 grid gap-6 lg:grid-cols-3">
        <Breakdown
          title="By branch"
          rows={data.byBranch.map((b) => ({ key: b.id, name: b.name, revenue: b.revenue, sub: `${plural(b.jobs, "job")} · margin ${formatINR(b.revenue - b.partsCost)}` }))}
          total={t.revenue}
        />
        <Breakdown
          title="By specialist"
          rows={data.byTech.map((x) => ({ key: x.id, name: x.name, revenue: x.revenue, sub: `${plural(x.jobs, "job")}${x.turnaround != null ? ` · ${x.turnaround} d turnaround` : ""}` }))}
          total={t.revenue}
        />
        <Breakdown title="By brand" rows={data.byBrand.map((b) => ({ key: b.brand, name: b.brand, revenue: b.revenue, sub: plural(b.jobs, "job") }))} total={t.revenue} />
      </div>

      <div className="mt-6 grid gap-6 lg:grid-cols-[minmax(0,1fr)_380px]">
        <Card className="overflow-hidden">
          <CardHeader title="Delivered jobs" description="The jobs behind these numbers." />
          <div className="px-6 pb-4">
            <LiveFilters>
              <LiveSearch placeholder="Search job no., invoice, customer, mobile or model…" />
            </LiveFilters>
          </div>
          {jobs.length ? (
            <div className="overflow-x-auto border-t border-line/80">
              <table className="w-full min-w-[680px] text-[13px]">
                <thead>
                  <tr className="text-left text-[12px] text-muted">
                    <th className="px-6 py-2.5 font-medium">Job / invoice</th>
                    <th className="px-3 py-2.5 font-medium">Customer · device</th>
                    <th className="px-3 py-2.5 text-right font-medium">Billed</th>
                    <th className="px-3 py-2.5 text-right font-medium">Parts</th>
                    <th className="px-6 py-2.5 text-right font-medium">Margin</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-line/80 border-t border-line/80">
                  {jobs.map((j) => (
                    <tr key={j.id} className="hover:bg-canvas/60">
                      <td className="px-6 py-3">
                        <Link href={`/desk/tickets/${j.id}`} className="font-mono text-[12.5px] font-medium hover:underline">{j.jobSheetNo}</Link>
                        <p className="text-[12px] text-muted">{j.invoiceNo ?? "No invoice"} · {fmtDate(j.deliveredAt)}</p>
                      </td>
                      <td className="max-w-[260px] px-3 py-3">
                        <p className="truncate">{j.customerName}</p>
                        <p className="truncate text-[12px] text-muted">{j.device} · {j.branchName}</p>
                      </td>
                      <td className="px-3 py-3 text-right tabular-nums">{formatINR(j.amount)}</td>
                      <td className="px-3 py-3 text-right text-muted tabular-nums">{j.partsCost ? formatINR(j.partsCost) : "—"}</td>
                      <td className={cn("px-6 py-3 text-right font-medium tabular-nums", j.amount - j.partsCost < 0 && "text-bad")}>{formatINR(j.amount - j.partsCost)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          ) : (
            <EmptyState title={q ? `No delivered jobs match “${q}”` : "No deliveries in this period"} />
          )}
        </Card>

        <Card className="self-start overflow-hidden">
          <CardHeader title="To collect" description="Ready for pickup with a balance due." />
          {collect.length ? (
            <ul className="divide-y divide-line/80 border-t border-line/80">
              {collect.map((c) => (
                <li key={c.id}>
                  <Link href={`/desk/tickets/${c.id}`} className="flex items-center justify-between gap-3 px-6 py-3 hover:bg-canvas/60">
                    <div className="min-w-0">
                      <p className="truncate text-[14px] font-medium">{c.customerName}</p>
                      <p className="truncate text-[12px] text-muted">{c.device} · ready {timeAgo(c.doneAt)}</p>
                    </div>
                    <span className="shrink-0 text-[14px] font-semibold tabular-nums">{formatINR(c.due)}</span>
                  </Link>
                </li>
              ))}
            </ul>
          ) : (
            <EmptyState title="Nothing outstanding" />
          )}
          <p className="flex items-start gap-2 border-t border-line/80 px-6 py-3 text-[12px] text-muted">
            <Info className="mt-0.5 size-3.5 shrink-0" /> Amount due = final amount (or estimate) minus the advance.
          </p>
        </Card>
      </div>
    </>
  );
}

function Kpi({ label, value, hint, strong, tone }: { label: string; value: string; hint?: string; strong?: boolean; tone?: "warn" }) {
  return (
    <div className={cn("rounded-2xl border px-5 py-4 shadow-soft", tone === "warn" ? "border-warn/25 bg-warn-soft" : "border-line/80 bg-surface")}>
      <p className={cn("text-[12px] font-medium", tone === "warn" ? "text-warn" : "text-muted")}>{label}</p>
      <p className={cn("mt-1 font-semibold tabular-nums tracking-[-0.02em]", strong ? "text-[30px]" : "text-[24px]")}>{value}</p>
      {hint && <p className={cn("mt-0.5 text-[12px]", tone === "warn" ? "text-warn" : "text-subtle")}>{hint}</p>}
    </div>
  );
}

/** Ranked list with a single-hue share bar (magnitude, not identity). */
function Breakdown({ title, rows, total }: { title: string; rows: { key: string; name: string; revenue: number; sub: string }[]; total: number }) {
  return (
    <Card className="overflow-hidden">
      <CardHeader title={title} />
      {rows.length ? (
        <ul className="flex flex-col gap-4 px-6 pb-6">
          {rows.map((r) => {
            const pct = total ? (r.revenue / total) * 100 : 0;
            return (
              <li key={r.key}>
                <div className="flex items-baseline justify-between gap-3 text-[14px]">
                  <span className="truncate font-medium">{r.name}</span>
                  <span className="shrink-0 tabular-nums">{formatINR(r.revenue)}</span>
                </div>
                <div className="mt-1.5 h-1.5 overflow-hidden rounded-full bg-black/[0.05]" aria-hidden>
                  <div className="h-full rounded-full bg-ink" style={{ width: `${Math.max(pct, r.revenue ? 2 : 0)}%` }} />
                </div>
                <p className="mt-1 text-[12px] text-muted">
                  {r.sub} · {Math.round(pct)}%
                </p>
              </li>
            );
          })}
        </ul>
      ) : (
        <p className="px-6 pb-6 text-[13px] text-muted">No deliveries in this period.</p>
      )}
    </Card>
  );
}
