import type { Metadata } from "next";
import Link from "next/link";
import { ChevronRight, Plus } from "lucide-react";
import { count, eq, inArray } from "drizzle-orm";
import { ButtonLink } from "@/components/ui/button";
import { Card, EmptyState, PageHeader } from "@/components/ui/card";
import { Pill } from "@/components/ui/status";
import { db } from "@/db";
import { tickets, users } from "@/db/schema";
import { OPEN_STAGES, formatJobSheetNo } from "@/lib/job-sheet";
import { getActor } from "@/server/access";
import { branchAddress, listAllBranches } from "@/server/queries/branches";

export const metadata: Metadata = { title: "Branches" };

export default async function BranchesPage() {
  await getActor("admin");
  const [list, open, staff] = await Promise.all([
    listAllBranches(),
    db.select({ id: tickets.branchId, n: count() }).from(tickets).where(inArray(tickets.stage, OPEN_STAGES)).groupBy(tickets.branchId),
    db.select({ id: users.branchId, n: count() }).from(users).where(eq(users.banned, false)).groupBy(users.branchId),
  ]);
  const openBy = new Map(open.map((r) => [r.id, r.n]));
  const staffBy = new Map(staff.map((r) => [r.id, r.n]));

  return (
    <>
      <PageHeader
        eyebrow="Settings"
        title="Branches"
        actions={
          <ButtonLink href="/settings/branches/new">
            <Plus className="size-4" /> New branch
          </ButtonLink>
        }
      />
      <Card className="overflow-hidden">
        {list.length ? (
          <ul className="divide-y divide-line/80">
            {list.map((b) => (
              <li key={b.id}>
                <Link href={`/settings/branches/${b.id}`} className="group flex flex-wrap items-center gap-x-6 gap-y-2 px-6 py-5 hover:bg-canvas/70">
                  <div className="min-w-0 flex-1">
                    <p className="flex items-center gap-2 text-[15px] font-semibold">
                      {b.name}
                      {!b.isActive && <Pill tone="muted">Inactive</Pill>}
                    </p>
                    <p className="truncate text-[13px] text-muted">{[b.displayName, branchAddress(b)].filter(Boolean).join(" · ") || "No address yet"}</p>
                  </div>
                  <div className="text-[12px] text-muted">
                    <p>Job ID</p>
                    <p className="font-mono text-[13px] text-ink">{b.locationCode ? `${b.locationCode}-MM-YYYY-####` : formatJobSheetNo(b.jobSheetPrefix, b.jobSheetNextSeq)}</p>
                  </div>
                  <div className="w-24 text-[12px] text-muted">
                    <p>{openBy.get(b.id) ?? 0} open jobs</p>
                    <p>{staffBy.get(b.id) ?? 0} staff</p>
                  </div>
                  <ChevronRight className="size-4 text-subtle transition-transform group-hover:translate-x-0.5" />
                </Link>
              </li>
            ))}
          </ul>
        ) : (
          <EmptyState title="No branches yet" action={<ButtonLink href="/settings/branches/new">Create the first branch</ButtonLink>} />
        )}
      </Card>
    </>
  );
}
