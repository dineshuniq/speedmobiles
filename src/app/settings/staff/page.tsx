import type { Metadata } from "next";
import Link from "next/link";
import { asc, eq, sql } from "drizzle-orm";
import { ChevronRight, Plus } from "lucide-react";
import { ButtonLink } from "@/components/ui/button";
import { Card, CardHeader, EmptyState, PageHeader } from "@/components/ui/card";
import { Pill } from "@/components/ui/status";
import { db } from "@/db";
import { branches, userBranches, users } from "@/db/schema";
import { initials, timeAgo } from "@/lib/utils";
import { getActor } from "@/server/access";

export const metadata: Metadata = { title: "Staff" };

const ROLE = { admin: "Administrator", manager: "Manager", front_desk: "Front Desk", technician: "Technician" } as const;

export default async function StaffPage() {
  await getActor("admin");
  const rows = await db
    .select({
      id: users.id,
      name: users.name,
      email: users.email,
      role: users.role,
      banned: users.banned,
      createdAt: users.createdAt,
      branchName: branches.name,
      branchCount: sql<number>`(select count(*)::int from ${userBranches} where ${userBranches.userId} = ${users.id})`,
    })
    .from(users)
    .leftJoin(branches, eq(branches.id, users.branchId))
    .orderBy(asc(users.role), asc(branches.name), asc(users.name));

  const groups = (["manager", "front_desk", "technician", "admin"] as const).map((r) => ({ role: r, rows: rows.filter((u) => u.role === r) }));

  return (
    <>
      <PageHeader
        eyebrow="Settings"
        title="Staff"
        description="Managers, Front Desk and Technician accounts. Staff can work at several branches; they sign in with their email and password."
        actions={
          <ButtonLink href="/settings/staff/new">
            <Plus className="size-4" /> New staff account
          </ButtonLink>
        }
      />
      <div className="flex flex-col gap-6">
        {groups.map((g) => (
          <Card key={g.role} className="overflow-hidden">
            <CardHeader title={g.role === "admin" ? "Administrators" : `${ROLE[g.role]} staff`} description={`${g.rows.length} account${g.rows.length === 1 ? "" : "s"}`} />
            {g.rows.length ? (
              <ul className="divide-y divide-line/80 border-t border-line/80">
                {g.rows.map((u) => {
                  const inner = (
                    <>
                      <span className="grid size-9 shrink-0 place-items-center rounded-full bg-canvas text-[12px] font-semibold text-ink-2">{initials(u.name)}</span>
                      <div className="min-w-0 flex-1">
                        <p className="flex items-center gap-2 text-[14px] font-medium">
                          {u.name}
                          {u.banned && <Pill tone="muted">Deactivated</Pill>}
                        </p>
                        <p className="truncate text-[12px] text-muted">{u.email}</p>
                      </div>
                      <span className="hidden text-[13px] text-ink-2 sm:block">{u.branchName ?? (u.role === "admin" ? "All branches" : "—")}{u.branchCount > 1 ? ` +${u.branchCount - 1}` : ""}</span>
                      <span className="hidden w-28 text-right text-[12px] text-muted md:block">Added {timeAgo(u.createdAt)}</span>
                    </>
                  );
                  return (
                    <li key={u.id}>
                      {u.role === "admin" ? (
                        <div className="flex items-center gap-4 px-6 py-3.5">{inner}<span className="w-4" /></div>
                      ) : (
                        <Link href={`/settings/staff/${u.id}`} className="group flex items-center gap-4 px-6 py-3.5 hover:bg-canvas/70">
                          {inner}
                          <ChevronRight className="size-4 text-subtle transition-transform group-hover:translate-x-0.5" />
                        </Link>
                      )}
                    </li>
                  );
                })}
              </ul>
            ) : (
              <EmptyState title="No accounts yet" />
            )}
          </Card>
        ))}
      </div>
    </>
  );
}
