import "server-only";
import { formatJobSheetNo } from "@/lib/job-sheet";
import type { Actor } from "../access";
import { listActiveBranches } from "./branches";
import { listTechnicians } from "./tickets";

/** Branch + technician options for the intake form, scoped to the actor. */
export async function intakeOptions(actor: Actor) {
  const [all, technicians] = await Promise.all([listActiveBranches(), listTechnicians()]);
  const locked = actor.role === "front_desk" && !!actor.branchId;
  const branches = (locked ? all.filter((b) => b.id === actor.branchId) : all).map((b) => ({
    id: b.id,
    name: b.name,
    nextJobSheetNo: formatJobSheetNo(b.jobSheetPrefix, b.jobSheetNextSeq),
  }));
  return {
    branches,
    branchLocked: locked,
    defaultBranchId: actor.branchId ?? branches[0]?.id,
    technicians: technicians.map((t) => ({ id: t.id, name: t.name, branchId: t.branchId })),
  };
}
