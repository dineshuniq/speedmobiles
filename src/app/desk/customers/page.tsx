import type { Metadata } from "next";
import Link from "next/link";
import { ChevronRight, Plus } from "lucide-react";
import { ButtonLink } from "@/components/ui/button";
import { Card, EmptyState, PageHeader } from "@/components/ui/card";
import { FilterToggle, LiveFilters, LiveSearch } from "@/components/ui/live-filters";
import { Pill } from "@/components/ui/status";
import { fmtDate, initials } from "@/lib/utils";
import { getActor } from "@/server/access";
import { DESK_ROLES } from "@/lib/permissions";
import { listCustomers } from "@/server/queries/customers";

export const metadata: Metadata = { title: "Customers" };

export default async function CustomersPage({ searchParams }: PageProps<"/desk/customers">) {
  await getActor(...DESK_ROLES);
  const sp = await searchParams;
  const q = typeof sp.q === "string" ? sp.q : "";
  const openOnly = sp.open === "1";
  const rows = await listCustomers(q, 200, { openOnly });

  return (
    <>
      <PageHeader
        title="Customers"
        actions={
          <ButtonLink href="/desk/customers/new" variant="secondary">
            <Plus className="size-4" /> New customer
          </ButtonLink>
        }
      />
      <LiveFilters className="mb-6">
        <LiveSearch placeholder="Search by name or mobile…" className="max-w-xl" />
        <FilterToggle param="open" label="With open jobs" />
      </LiveFilters>
      <Card className="overflow-hidden">
        {rows.length ? (
          <ul className="divide-y divide-line/80">
            {rows.map((c) => (
              <li key={c.id}>
                <Link href={`/desk/customers/${c.id}`} className="group flex items-center gap-4 px-6 py-3.5 hover:bg-canvas/70">
                  <span className="grid size-9 shrink-0 place-items-center rounded-full bg-canvas text-[12px] font-semibold text-ink-2">
                    {initials(c.name)}
                  </span>
                  <div className="min-w-0 flex-1">
                    <p className="truncate text-[14px] font-medium">{c.name}</p>
                    <p className="font-mono text-[12px] text-muted">{c.mobile}</p>
                  </div>
                  <div className="hidden text-right text-[12px] text-muted sm:block">
                    <p>{c.ticketCount} job{c.ticketCount === 1 ? "" : "s"}</p>
                    <p>{c.lastVisit ? `Last visit ${fmtDate(c.lastVisit)}` : "No visits yet"}</p>
                  </div>
                  {c.openCount > 0 && <Pill tone="info">{c.openCount} open</Pill>}
                  <ChevronRight className="size-4 text-subtle transition-transform group-hover:translate-x-0.5" />
                </Link>
              </li>
            ))}
          </ul>
        ) : (
          <EmptyState title={q ? `No customers match “${q}”` : openOnly ? "No customers with open jobs" : "No customers yet"} description="Customers are added automatically when you create a job sheet." />
        )}
      </Card>
    </>
  );
}
