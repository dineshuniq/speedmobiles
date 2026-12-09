import type { Metadata } from "next";
import { Plus } from "lucide-react";
import { TicketList } from "@/components/desk/ticket-list";
import { ButtonLink } from "@/components/ui/button";
import { Card, PageHeader } from "@/components/ui/card";
import { ClearFilters, FilterChips, FilterDateRange, FilterSelect, FilterToggle, LiveFilters, LiveSearch } from "@/components/ui/live-filters";
import { BRAND_SUGGESTIONS } from "@/lib/job-sheet";
import { getActor, inScope } from "@/server/access";
import { DESK_ROLES } from "@/lib/permissions";
import { listActiveBranches } from "@/server/queries/branches";
import { listTechnicians, listTickets, type TicketView } from "@/server/queries/tickets";

export const metadata: Metadata = { title: "Job sheets" };

const VIEWS: { v: TicketView; label: string }[] = [
  { v: "open", label: "Open" },
  { v: "in_progress", label: "In progress" },
  { v: "done", label: "Ready for pickup" },
  { v: "closed", label: "Closed" },
  { v: "all", label: "All" },
];

const str = (v: string | string[] | undefined) => (typeof v === "string" && v ? v : undefined);

export default async function TicketsPage({ searchParams }: PageProps<"/desk/tickets">) {
  const actor = await getActor(...DESK_ROLES);
  const sp = await searchParams;
  const q = str(sp.q) ?? "";
  const view = (VIEWS.find((x) => x.v === sp.view)?.v ?? "open") as TicketView;
  // Everyone sees only their own branches; "all" means all of *their* branches.
  const branchDefault = "all";
  const branchParam = str(sp.branch) ?? branchDefault;
  const branchId = branchParam === "all" || !inScope(actor, branchParam) ? null : branchParam;
  const tech = str(sp.tech);
  const brand = str(sp.brand);
  const from = str(sp.from);
  const to = str(sp.to);
  const due = sp.due === "1";

  const [branches, techs, rows] = await Promise.all([
    listActiveBranches().then((all) => all.filter((b) => inScope(actor, b.id))),
    listTechnicians(actor.branchIds),
    listTickets({ q, view, branchId, branchIds: actor.branchIds, technicianId: tech, brand, from, to, balanceDue: due, limit: 200 }),
  ]);
  const filtered = !!(q || tech || brand || from || to || due);

  return (
    <>
      <PageHeader
        title="Job sheets"
        actions={
          <ButtonLink href="/desk/tickets/new">
            <Plus className="size-4" /> New job sheet
          </ButtonLink>
        }
      />
      <LiveFilters className="mb-3">
        <LiveSearch placeholder="Search job sheet no., mobile, name or device…" />
      </LiveFilters>
      <LiveFilters className="mb-6">
        <FilterChips param="view" fallback="open" options={VIEWS.map((x) => ({ value: x.v, label: x.label }))} />
        {branches.length > 1 && (
          <FilterSelect
            param="branch"
            label="Branch"
            allLabel="All branches"
            allValue="all"
            fallback={branchDefault}
            options={branches.map((b) => ({ value: b.id, label: b.name }))}
          />
        )}
        <FilterSelect
          param="tech"
          label="Specialist"
          allLabel="Any specialist"
          options={[{ value: "none", label: "Unassigned" }, ...techs.map((t) => ({ value: t.id, label: t.name }))]}
        />
        <FilterSelect param="brand" label="Brand" allLabel="Any brand" options={BRAND_SUGGESTIONS.map((b) => ({ value: b, label: b }))} />
        <FilterDateRange />
        <FilterToggle param="due" label="Balance due" />
        <ClearFilters params={["q", "tech", "brand", "from", "to", "due"]} />
      </LiveFilters>
      <Card className="overflow-hidden">
        <TicketList
          rows={rows}
          hrefBase="/desk/tickets"
          showBranch={!branchId}
          empty={{ title: q ? `No job sheets match “${q}”` : filtered ? "Nothing matches these filters" : "No job sheets here yet" }}
        />
      </Card>
      <p className="mt-3 text-center text-[12px] text-muted">
        {rows.length === 200 ? "Showing the latest 200. Narrow the filters to see more." : `${rows.length} job sheet${rows.length === 1 ? "" : "s"}`}
      </p>
    </>
  );
}
