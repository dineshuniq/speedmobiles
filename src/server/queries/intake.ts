import "server-only";
import { formatJobId, formatJobSheetNo, jobIdPeriod } from "@/lib/job-sheet";
import { db } from "@/db";
import { jobIdCounters } from "@/db/schema";
import { and, eq } from "drizzle-orm";
import { inScope, type Actor } from "../access";
import { listActiveBranches } from "./branches";
import { listTechnicians } from "./tickets";

/** Preview of the next job number (confirmed only when the job is saved). */
async function nextJobNo(b: { id: string; locationCode: string | null; jobIdReset: "monthly" | "yearly" | "never"; jobSheetPrefix: string; jobSheetNextSeq: number }) {
  if (!b.locationCode) return formatJobSheetNo(b.jobSheetPrefix, b.jobSheetNextSeq);
  const now = new Date();
  const c = await db.query.jobIdCounters.findFirst({ where: and(eq(jobIdCounters.branchId, b.id), eq(jobIdCounters.period, jobIdPeriod(b.jobIdReset, now))) });
  return formatJobId(b.locationCode, now, (c?.lastSeq ?? 0) + 1);
}

/** Branch + technician options for the intake form, scoped to the actor. */
export async function intakeOptions(actor: Actor) {
  const [all, technicians] = await Promise.all([listActiveBranches(), listTechnicians(actor.branchIds)]);
  const mine = all.filter((b) => inScope(actor, b.id));
  const branches = await Promise.all(mine.map(async (b) => ({ id: b.id, name: b.name, nextJobSheetNo: await nextJobNo(b) })));
  return {
    branches,
    branchLocked: branches.length === 1,
    defaultBranchId: (actor.branchId && branches.some((b) => b.id === actor.branchId) ? actor.branchId : branches[0]?.id) ?? undefined,
    technicians: technicians.map((t) => ({ id: t.id, name: t.name, branchId: t.branchId, branchIds: t.branchIds })),
  };
}
