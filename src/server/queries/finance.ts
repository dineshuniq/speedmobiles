import "server-only";
/**
 * Admin finance. Revenue is recognised when a job is delivered:
 *   amount = final amount, else the estimate (what the customer paid at handover).
 * Parts cost uses the cost snapshotted on each fitted part (ticket_parts.unit_cost).
 * There is no separate payments ledger yet; advances are counted on the intake date.
 */
import { and, asc, desc, eq, gte, ilike, inArray, isNotNull, lt, ne, or, sql, type SQL } from "drizzle-orm";
import { alias } from "drizzle-orm/pg-core";
import { db } from "@/db";
import { branches, customers, inventoryItems, ticketParts, tickets, users } from "@/db/schema";
import { OPEN_STAGES } from "@/lib/job-sheet";
import type { Period } from "@/lib/period";

/** branchIds: any of these branches (multi-select); branchId: one branch (older callers). */
export type FinanceFilter = { period: Period; branchId?: string | null; branchIds?: string[] | null; technicianId?: string | null; q?: string };

const branchIdsOf = (f: Pick<FinanceFilter, "branchId" | "branchIds">) => (f.branchIds?.length ? f.branchIds : f.branchId ? [f.branchId] : null);
const inBranches = (col: typeof tickets.branchId | typeof inventoryItems.branchId, f: Pick<FinanceFilter, "branchId" | "branchIds">) => {
  const ids = branchIdsOf(f);
  return ids ? inArray(col, ids) : undefined;
};

const amount = sql<number>`coalesce(${tickets.finalAmount}, ${tickets.estimatedCost}, 0)`;
const tech = alias(users, "tech");

/** Parts cost per ticket (paise). */
const partsCost = db
  .select({
    ticketId: ticketParts.ticketId,
    cost: sql<number>`coalesce(sum(coalesce(${ticketParts.unitCost}, 0) * ${ticketParts.quantity}), 0)::bigint`.as("cost"),
  })
  .from(ticketParts)
  .groupBy(ticketParts.ticketId)
  .as("pc");

function scope(f: FinanceFilter): (SQL | undefined)[] {
  return [inBranches(tickets.branchId, f), f.technicianId ? eq(tickets.assignedTechnicianId, f.technicianId) : undefined];
}
const deliveredIn = (f: FinanceFilter) =>
  and(eq(tickets.stage, "delivered"), gte(tickets.deliveredAt, f.period.from), lt(tickets.deliveredAt, f.period.to), ...scope(f));

export async function getFinance(f: FinanceFilter) {
  const n = (v: unknown) => Number(v ?? 0);
  const [[sum], [adv], [collect], [pipe], [stock], daily, byBranch, byTech, byBrand] = await Promise.all([
    db
      .select({
        revenue: sql<string>`coalesce(sum(${amount}), 0)::bigint`,
        jobs: sql<number>`count(*)::int`,
        partsCost: sql<string>`coalesce(sum(${partsCost.cost}), 0)::bigint`,
        turnaround: sql<string>`avg(extract(epoch from (${tickets.deliveredAt} - ${tickets.receivedAt})) / 86400)`,
      })
      .from(tickets)
      .leftJoin(partsCost, eq(partsCost.ticketId, tickets.id))
      .where(deliveredIn(f)),
    db
      .select({ advance: sql<string>`coalesce(sum(${tickets.advancePaid}), 0)::bigint`, received: sql<number>`count(*)::int` })
      .from(tickets)
      .where(and(gte(tickets.receivedAt, f.period.from), lt(tickets.receivedAt, f.period.to), ...scope(f))),
    // To collect right now: finished, not yet handed over, money still owed.
    db
      .select({ due: sql<string>`coalesce(sum(greatest(${amount} - ${tickets.advancePaid}, 0)), 0)::bigint`, jobs: sql<number>`count(*)::int` })
      .from(tickets)
      .where(and(eq(tickets.stage, "done"), ...scope(f))),
    db
      .select({ value: sql<string>`coalesce(sum(coalesce(${tickets.estimatedCost}, 0)), 0)::bigint`, jobs: sql<number>`count(*)::int` })
      .from(tickets)
      .where(and(inArray(tickets.stage, OPEN_STAGES), ne(tickets.stage, "done"), ...scope(f))),
    db
      .select({ value: sql<string>`coalesce(sum(coalesce(${inventoryItems.costPrice}, 0) * ${inventoryItems.quantity}), 0)::bigint` })
      .from(inventoryItems)
      .where(and(eq(inventoryItems.isActive, true), inBranches(inventoryItems.branchId, f))),
    db.execute<{ day: string; revenue: string; jobs: number }>(sql`
      with days as (
        select generate_series(${f.period.fromYmd}::date, ${f.period.toYmd}::date, interval '1 day')::date as day
      )
      select to_char(d.day, 'YYYY-MM-DD') as day,
             coalesce(sum(coalesce(t.final_amount, t.estimated_cost, 0)), 0)::bigint as revenue,
             count(t.id)::int as jobs
      from days d
      left join tickets t
        on t.stage = 'delivered'
       and (t.delivered_at at time zone 'Asia/Kolkata')::date = d.day
       ${branchIdsOf(f) ? sql`and t.branch_id in (${sql.join(branchIdsOf(f)!.map((id) => sql`${id}::uuid`), sql`, `)})` : sql``}
       ${f.technicianId ? sql`and t.assigned_technician_id = ${f.technicianId}` : sql``}
      group by d.day order by d.day`),
    db
      .select({ id: branches.id, name: branches.name, revenue: sql<string>`coalesce(sum(${amount}), 0)::bigint`, jobs: sql<number>`count(*)::int`, partsCost: sql<string>`coalesce(sum(${partsCost.cost}), 0)::bigint` })
      .from(tickets)
      .innerJoin(branches, eq(branches.id, tickets.branchId))
      .leftJoin(partsCost, eq(partsCost.ticketId, tickets.id))
      .where(deliveredIn(f))
      .groupBy(branches.id)
      .orderBy(desc(sql`sum(${amount})`)),
    db
      .select({
        id: tech.id,
        name: tech.name,
        revenue: sql<string>`coalesce(sum(${amount}), 0)::bigint`,
        jobs: sql<number>`count(*)::int`,
        turnaround: sql<string>`avg(extract(epoch from (${tickets.deliveredAt} - ${tickets.receivedAt})) / 86400)`,
      })
      .from(tickets)
      .innerJoin(tech, eq(tech.id, tickets.assignedTechnicianId))
      .where(deliveredIn(f))
      .groupBy(tech.id)
      .orderBy(desc(sql`sum(${amount})`)),
    db
      .select({ brand: tickets.brand, revenue: sql<string>`coalesce(sum(${amount}), 0)::bigint`, jobs: sql<number>`count(*)::int` })
      .from(tickets)
      .where(deliveredIn(f))
      .groupBy(tickets.brand)
      .orderBy(desc(sql`sum(${amount})`))
      .limit(8),
  ]);

  const revenue = n(sum.revenue);
  const cost = n(sum.partsCost);
  return {
    period: { key: f.period.key, label: f.period.label, from: f.period.fromYmd, to: f.period.toYmd, days: f.period.days },
    totals: {
      revenue,
      jobs: sum.jobs,
      avgTicket: sum.jobs ? Math.round(revenue / sum.jobs) : 0,
      partsCost: cost,
      grossMargin: revenue - cost,
      marginPct: revenue ? Math.round(((revenue - cost) / revenue) * 1000) / 10 : null,
      turnaroundDays: sum.turnaround != null ? Math.round(Number(sum.turnaround) * 10) / 10 : null,
      advance: n(adv.advance),
      received: adv.received,
      toCollect: n(collect.due),
      toCollectJobs: collect.jobs,
      pipeline: n(pipe.value),
      pipelineJobs: pipe.jobs,
      stockValue: n(stock.value),
    },
    daily: daily.map((d) => ({ day: d.day, revenue: n(d.revenue), jobs: Number(d.jobs) })),
    byBranch: byBranch.map((b) => ({ ...b, revenue: n(b.revenue), partsCost: n(b.partsCost) })),
    byTech: byTech.map((t) => ({ ...t, revenue: n(t.revenue), turnaround: t.turnaround != null ? Math.round(Number(t.turnaround) * 10) / 10 : null })),
    byBrand: byBrand.map((b) => ({ ...b, revenue: n(b.revenue) })),
  };
}

export type FinanceData = Awaited<ReturnType<typeof getFinance>>;

/** Delivered jobs in the period (the "ledger"), searchable; also feeds CSV export. */
export async function listFinanceJobs(f: FinanceFilter, limit = 300) {
  const q = f.q?.trim();
  const like = q ? `%${q.replace(/[%_]/g, "\\$&")}%` : null;
  return db
    .select({
      id: tickets.id,
      jobSheetNo: tickets.jobSheetNo,
      invoiceNo: tickets.invoiceNo,
      deliveredAt: tickets.deliveredAt,
      receivedAt: tickets.receivedAt,
      customerName: customers.name,
      customerMobile: customers.mobile,
      device: sql<string>`${tickets.brand} || ' ' || ${tickets.deviceType} || ' ' || ${tickets.model}`,
      branchName: branches.name,
      techName: tech.name,
      amount: sql<string>`${amount}::bigint`,
      advance: tickets.advancePaid,
      partsCost: sql<string>`coalesce(${partsCost.cost}, 0)::bigint`,
    })
    .from(tickets)
    .innerJoin(customers, eq(customers.id, tickets.customerId))
    .innerJoin(branches, eq(branches.id, tickets.branchId))
    .leftJoin(tech, eq(tech.id, tickets.assignedTechnicianId))
    .leftJoin(partsCost, eq(partsCost.ticketId, tickets.id))
    .where(
      and(
        deliveredIn(f),
        like ? or(ilike(tickets.jobSheetNo, like), ilike(tickets.invoiceNo, like), ilike(customers.name, like), ilike(customers.mobile, like), ilike(tickets.model, like)) : undefined,
      ),
    )
    .orderBy(desc(tickets.deliveredAt))
    .limit(limit)
    .then((rows) => rows.map((r) => ({ ...r, amount: Number(r.amount), partsCost: Number(r.partsCost) })));
}

/** Finished jobs still owed money — the "to collect" call list. */
export async function listToCollect(f: Omit<FinanceFilter, "period">) {
  return db
    .select({
      id: tickets.id,
      jobSheetNo: tickets.jobSheetNo,
      doneAt: tickets.doneAt,
      customerName: customers.name,
      customerMobile: customers.mobile,
      device: sql<string>`${tickets.brand} || ' ' || ${tickets.deviceType} || ' ' || ${tickets.model}`,
      branchName: branches.name,
      due: sql<string>`greatest(${amount} - ${tickets.advancePaid}, 0)::bigint`,
    })
    .from(tickets)
    .innerJoin(customers, eq(customers.id, tickets.customerId))
    .innerJoin(branches, eq(branches.id, tickets.branchId))
    .where(
      and(
        eq(tickets.stage, "done"),
        isNotNull(tickets.doneAt),
        inBranches(tickets.branchId, f),
        f.technicianId ? eq(tickets.assignedTechnicianId, f.technicianId) : undefined,
      ),
    )
    .orderBy(asc(tickets.doneAt))
    .limit(50)
    .then((rows) => rows.map((r) => ({ ...r, due: Number(r.due) })));
}
