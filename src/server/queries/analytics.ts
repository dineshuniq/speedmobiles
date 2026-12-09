import "server-only";
/**
 * Analytics & stats: branch revenue, job volumes, customer pendings (ageing) and the
 * status pipeline — scoped to the viewer's branches. Revenue is recognised on delivery
 * (final amount, else estimate), the same rule as Finance.
 */
import { and, asc, eq, gte, inArray, lt, sql } from "drizzle-orm";
import { db } from "@/db";
import { branches, payments, tickets } from "@/db/schema";
import { OPEN_STAGES, type TicketStage } from "@/lib/job-sheet";
import type { Period } from "@/lib/period";
import { inBranches } from "./tickets";

const amount = sql<number>`coalesce(${tickets.finalAmount}, ${tickets.estimatedCost}, 0)`;
const n = (v: unknown) => Number(v ?? 0);

export const AGE_BUCKETS = [
  { key: "0_2", label: "0–2 days", min: 0, max: 2 },
  { key: "3_7", label: "3–7 days", min: 3, max: 7 },
  { key: "8_14", label: "8–14 days", min: 8, max: 14 },
  { key: "15_30", label: "15–30 days", min: 15, max: 30 },
  { key: "30p", label: "30+ days", min: 31, max: 100000 },
] as const;

export async function getAnalytics(scope: string[] | null, period: Period, branchId?: string | null) {
  const b = and(inBranches(tickets.branchId, scope), branchId ? eq(tickets.branchId, branchId) : undefined);
  const delivered = and(b, eq(tickets.stage, "delivered"), gte(tickets.deliveredAt, period.from), lt(tickets.deliveredAt, period.to));
  const scopeSql = sql.join(
    [
      scope === null ? sql`true` : scope.length ? sql`t.branch_id in (${sql.join(scope.map((id) => sql`${id}::uuid`), sql`, `)})` : sql`false`,
      branchId ? sql`t.branch_id = ${branchId}::uuid` : sql`true`,
    ],
    sql` and `,
  );

  const [byBranch, volumes, pipeline, ageing, pendingByBranch, [due], byMode, [totals]] = await Promise.all([
    db
      .select({ id: branches.id, name: branches.name, revenue: sql<string>`coalesce(sum(${amount}), 0)::bigint`, jobs: sql<number>`count(*)::int` })
      .from(tickets)
      .innerJoin(branches, eq(branches.id, tickets.branchId))
      .where(delivered)
      .groupBy(branches.id)
      .orderBy(sql`sum(${amount}) desc`),
    db.execute<{ day: string; received: number; delivered: number; revenue: string }>(sql`
      with days as (select generate_series(${period.fromYmd}::date, ${period.toYmd}::date, interval '1 day')::date as day)
      select to_char(d.day, 'YYYY-MM-DD') as day,
        (select count(*)::int from tickets t where (t.received_at at time zone 'Asia/Kolkata')::date = d.day and ${scopeSql}) as received,
        (select count(*)::int from tickets t where t.stage = 'delivered' and (t.delivered_at at time zone 'Asia/Kolkata')::date = d.day and ${scopeSql}) as delivered,
        (select coalesce(sum(coalesce(t.final_amount, t.estimated_cost, 0)), 0)::bigint from tickets t where t.stage = 'delivered' and (t.delivered_at at time zone 'Asia/Kolkata')::date = d.day and ${scopeSql}) as revenue
      from days d order by d.day`),
    db
      .select({ stage: tickets.stage, n: sql<number>`count(*)::int` })
      .from(tickets)
      .where(and(b, inArray(tickets.stage, OPEN_STAGES)))
      .groupBy(tickets.stage),
    db
      .select({
        bucket: sql<string>`case
          when now() - ${tickets.receivedAt} < interval '3 days' then '0_2'
          when now() - ${tickets.receivedAt} < interval '8 days' then '3_7'
          when now() - ${tickets.receivedAt} < interval '15 days' then '8_14'
          when now() - ${tickets.receivedAt} < interval '31 days' then '15_30'
          else '30p' end`,
        repairing: sql<number>`count(*) filter (where ${tickets.stage} <> 'done')::int`,
        ready: sql<number>`count(*) filter (where ${tickets.stage} = 'done')::int`,
        due: sql<string>`coalesce(sum(greatest(${amount} - ${tickets.advancePaid}, 0)), 0)::bigint`,
      })
      .from(tickets)
      .where(and(b, inArray(tickets.stage, OPEN_STAGES)))
      .groupBy(sql`1`),
    db
      .select({
        id: branches.id,
        name: branches.name,
        repairing: sql<number>`count(${tickets.id}) filter (where ${tickets.stage} <> 'done')::int`,
        ready: sql<number>`count(${tickets.id}) filter (where ${tickets.stage} = 'done')::int`,
        overdue: sql<number>`count(${tickets.id}) filter (where ${tickets.stage} <> 'done' and ${tickets.expectedDeliveryAt} < now())::int`,
        due: sql<string>`coalesce(sum(greatest(${amount} - ${tickets.advancePaid}, 0)) filter (where ${tickets.stage} = 'done'), 0)::bigint`,
      })
      .from(branches)
      .innerJoin(tickets, and(eq(tickets.branchId, branches.id), inArray(tickets.stage, OPEN_STAGES), b))
      .groupBy(branches.id)
      .orderBy(asc(branches.name)),
    db
      .select({ due: sql<string>`coalesce(sum(greatest(${amount} - ${tickets.advancePaid}, 0)), 0)::bigint`, jobs: sql<number>`count(*)::int` })
      .from(tickets)
      .where(and(b, eq(tickets.stage, "done"))),
    db
      .select({ mode: payments.mode, total: sql<string>`coalesce(sum(${payments.amount}), 0)::bigint`, count: sql<number>`count(*)::int` })
      .from(payments)
      .innerJoin(tickets, eq(tickets.id, payments.ticketId))
      .where(and(b, gte(payments.createdAt, period.from), lt(payments.createdAt, period.to)))
      .groupBy(payments.mode),
    db
      .select({
        revenue: sql<string>`coalesce(sum(${amount}) filter (where ${delivered}), 0)::bigint`,
        delivered: sql<number>`count(*) filter (where ${delivered})::int`,
        received: sql<number>`count(*) filter (where ${tickets.receivedAt} >= ${period.from.toISOString()}::timestamptz and ${tickets.receivedAt} < ${period.to.toISOString()}::timestamptz)::int`,
        open: sql<number>`count(*) filter (where ${tickets.stage} in ('received','diagnosing','awaiting_approval','awaiting_parts','in_repair','quality_check','done'))::int`,
      })
      .from(tickets)
      .where(b),
  ]);

  const stageCounts = Object.fromEntries(pipeline.map((p) => [p.stage, p.n])) as Partial<Record<TicketStage, number>>;
  const age = Object.fromEntries(ageing.map((a) => [a.bucket, a]));
  return {
    period: { key: period.key, label: period.label, from: period.fromYmd, to: period.toYmd },
    totals: {
      revenue: n(totals.revenue),
      delivered: totals.delivered,
      received: totals.received,
      open: totals.open,
      toCollect: n(due.due),
      toCollectJobs: due.jobs,
    },
    byBranch: byBranch.map((r) => ({ ...r, revenue: n(r.revenue) })),
    volumes: volumes.map((v) => ({ day: v.day, received: Number(v.received), delivered: Number(v.delivered), revenue: n(v.revenue) })),
    pipeline: OPEN_STAGES.map((stage) => ({ stage, n: stageCounts[stage] ?? 0 })),
    ageing: AGE_BUCKETS.map((bk) => ({ key: bk.key, label: bk.label, repairing: age[bk.key]?.repairing ?? 0, ready: age[bk.key]?.ready ?? 0, due: n(age[bk.key]?.due) })),
    pendingByBranch: pendingByBranch.map((p) => ({ ...p, due: n(p.due) })),
    byMode: byMode.map((m) => ({ mode: m.mode, total: n(m.total), count: m.count })),
  };
}

export type Analytics = Awaited<ReturnType<typeof getAnalytics>>;
