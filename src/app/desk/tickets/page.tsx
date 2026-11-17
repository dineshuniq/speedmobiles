import type { Metadata } from "next";
import Link from "next/link";
import { Plus } from "lucide-react";
import { SearchBox } from "@/components/desk/search-box";
import { TicketList } from "@/components/desk/ticket-list";
import { ButtonLink } from "@/components/ui/button";
import { Card, PageHeader } from "@/components/ui/card";
import { cn } from "@/lib/utils";
import { getActor } from "@/server/access";
import { listActiveBranches } from "@/server/queries/branches";
import { listTickets, type TicketView } from "@/server/queries/tickets";

export const metadata: Metadata = { title: "Job sheets" };

const VIEWS: { v: TicketView; label: string }[] = [
  { v: "open", label: "Open" },
  { v: "in_progress", label: "In progress" },
  { v: "done", label: "Ready for pickup" },
  { v: "closed", label: "Closed" },
  { v: "all", label: "All" },
];

export default async function TicketsPage({ searchParams }: PageProps<"/desk/tickets">) {
  const actor = await getActor("front_desk", "admin");
  const sp = await searchParams;
  const q = typeof sp.q === "string" ? sp.q : "";
  const view = (VIEWS.find((x) => x.v === sp.view)?.v ?? "open") as TicketView;
  const branches = await listActiveBranches();
  // Front desk defaults to their branch; "all" lets them look up a job from the other shop.
  const branchParam = typeof sp.branch === "string" ? sp.branch : actor.role === "front_desk" ? (actor.branchId ?? "all") : "all";
  const branchId = branchParam === "all" ? null : branchParam;
  const rows = await listTickets({ q, view, branchId, limit: 200 });

  const href = (p: Record<string, string>) => {
    const u = new URLSearchParams({ ...(q && { q }), view, branch: branchParam, ...p });
    return `/desk/tickets?${u}`;
  };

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
      <div className="mb-5 flex flex-wrap items-center justify-between gap-4">
        <div className="flex flex-wrap gap-1 rounded-full bg-black/[0.04] p-1">
          {VIEWS.map((x) => (
            <Link
              key={x.v}
              href={href({ view: x.v })}
              className={cn(
                "h-8 rounded-full px-3.5 text-[13px] leading-8 font-medium transition-colors",
                view === x.v ? "bg-surface text-ink shadow-sm" : "text-muted hover:text-ink",
              )}
            >
              {x.label}
            </Link>
          ))}
        </div>
        {branches.length > 1 && (
          <div className="flex gap-1 text-[13px]">
            {[{ id: "all", name: "All branches" }, ...branches].map((b) => (
              <Link
                key={b.id}
                href={href({ branch: b.id })}
                className={cn("rounded-full px-3 py-1.5", branchParam === b.id ? "bg-ink text-white" : "text-muted hover:text-ink")}
              >
                {b.name}
              </Link>
            ))}
          </div>
        )}
      </div>
      <SearchBox action="/desk/tickets" defaultValue={q} placeholder="Search job sheet no., mobile, name or device…" className="mb-6" hidden={{ view, branch: branchParam }} />
      <Card className="overflow-hidden">
        <TicketList
          rows={rows}
          hrefBase="/desk/tickets"
          showBranch={!branchId}
          empty={{ title: q ? `No job sheets match “${q}”` : "No job sheets here yet" }}
        />
      </Card>
      {rows.length === 200 && <p className="mt-3 text-center text-[12px] text-muted">Showing the latest 200 — refine your search to see more.</p>}
    </>
  );
}
