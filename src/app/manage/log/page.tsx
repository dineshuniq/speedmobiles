import type { Metadata } from "next";
import { ActionLog } from "@/components/manage/lists";
import { Card, PageHeader } from "@/components/ui/card";
import { FilterSelect, LiveFilters } from "@/components/ui/live-filters";
import { getActor } from "@/server/access";
import { getActionLog, getTeamOverview } from "@/server/queries/manager";

export const metadata: Metadata = { title: "Action log" };

export default async function ActionLogPage({ searchParams }: PageProps<"/manage/log">) {
  const actor = await getActor("manager", "admin");
  const sp = await searchParams;
  const team = await getTeamOverview(actor.branchIds);
  const people = [...team.desk, ...team.techs];
  const user = typeof sp.user === "string" && people.some((p) => p.id === sp.user) ? sp.user : null;
  const rows = await getActionLog(actor.branchIds, { userId: user, limit: 300 });

  return (
    <>
      <PageHeader eyebrow="Team" title="Action log" description="Every job update and stock movement in your branches, newest first. Entries can’t be edited or deleted." />
      <LiveFilters className="mb-6">
        <FilterSelect param="user" label="Person" allLabel="Everyone" options={people.map((p) => ({ value: p.id, label: p.name }))} />
      </LiveFilters>
      <Card className="overflow-hidden">
        <ActionLog rows={rows} />
      </Card>
    </>
  );
}
