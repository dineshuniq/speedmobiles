import type { Metadata } from "next";
import Link from "next/link";
import { AlertTriangle, ChevronRight, Plus } from "lucide-react";
import { SearchBox } from "@/components/desk/search-box";
import { ButtonLink } from "@/components/ui/button";
import { Card, EmptyState, PageHeader, Stat } from "@/components/ui/card";
import { Pill } from "@/components/ui/status";
import { cn, formatINR } from "@/lib/utils";
import { getActor } from "@/server/access";
import { listAllBranches } from "@/server/queries/branches";
import { listInventory } from "@/server/queries/inventory";

export const metadata: Metadata = { title: "Inventory" };

export default async function InventoryPage({ searchParams }: PageProps<"/admin/inventory">) {
  await getActor("admin");
  const sp = await searchParams;
  const q = typeof sp.q === "string" ? sp.q : "";
  const branch = typeof sp.branch === "string" ? sp.branch : "all";
  const kind = sp.kind === "device" ? "device" : sp.kind === "component" ? "component" : null;
  const low = sp.low === "1";
  const showInactive = sp.inactive === "1";

  const [branches, rows, all] = await Promise.all([
    listAllBranches(),
    listInventory({ q, branchId: branch === "all" ? null : branch, kind, low, includeInactive: showInactive }),
    listInventory({ branchId: branch === "all" ? null : branch }),
  ]);
  const lowCount = all.filter((r) => r.quantity <= r.reorderLevel).length;
  const stockValue = all.reduce((a, r) => a + (r.costPrice ?? 0) * r.quantity, 0);
  const units = all.reduce((a, r) => a + r.quantity, 0);

  const href = (p: Record<string, string | undefined>) => {
    const u = new URLSearchParams();
    const merged = { q: q || undefined, branch, kind: kind ?? undefined, low: low ? "1" : undefined, inactive: showInactive ? "1" : undefined, ...p };
    for (const [k, v] of Object.entries(merged)) if (v) u.set(k, v);
    return `/admin/inventory?${u}`;
  };
  const chip = (on: boolean) => cn("h-8 rounded-full px-3.5 text-[13px] leading-8 font-medium transition-colors", on ? "bg-ink text-white" : "text-muted hover:text-ink");

  return (
    <>
      <PageHeader
        eyebrow="Admin"
        title="Inventory"
        description="Components and devices per branch. Technicians pick from this when fitting parts."
        actions={
          <ButtonLink href="/admin/inventory/new">
            <Plus className="size-4" /> Add item
          </ButtonLink>
        }
      />

      <div className="mb-6 grid grid-cols-2 gap-4 md:grid-cols-4">
        <Stat label="Items" value={all.length} />
        <Stat label="Units in stock" value={units} />
        <Stat label="Low stock" value={lowCount} hint="At or below alert level" />
        <Stat label="Stock value" value={formatINR(stockValue)} hint="At cost price" />
      </div>

      <div className="mb-4 flex flex-wrap items-center gap-2">
        <div className="flex flex-wrap gap-1 rounded-full bg-black/[0.04] p-1">
          <Link href={href({ kind: undefined })} className={chip(!kind)}>All</Link>
          <Link href={href({ kind: "component" })} className={chip(kind === "component")}>Components</Link>
          <Link href={href({ kind: "device" })} className={chip(kind === "device")}>Devices</Link>
        </div>
        <Link href={href({ low: low ? undefined : "1" })} className={cn(chip(low), "inline-flex items-center gap-1.5 border border-line", low && "border-ink")}>
          <AlertTriangle className="size-3.5" /> Low stock{lowCount ? ` (${lowCount})` : ""}
        </Link>
        <div className="ml-auto flex gap-1 text-[13px]">
          {[{ id: "all", name: "All branches" }, ...branches].map((b) => (
            <Link key={b.id} href={href({ branch: b.id })} className={chip(branch === b.id)}>
              {b.name}
            </Link>
          ))}
        </div>
      </div>
      <SearchBox action="/admin/inventory" defaultValue={q} placeholder="Search name, model, category or SKU…" className="mb-5" hidden={{ branch, kind: kind ?? undefined, low: low ? "1" : undefined }} />

      <Card className="overflow-hidden">
        {rows.length ? (
          <ul className="divide-y divide-line/80">
            {rows.map((r) => {
              const isLow = r.quantity <= r.reorderLevel;
              return (
                <li key={r.id}>
                  <Link href={`/admin/inventory/${r.id}`} className={cn("group grid grid-cols-[1fr_auto] items-center gap-x-6 gap-y-1 px-6 py-4 hover:bg-canvas/70 md:grid-cols-[minmax(0,1fr)_140px_110px_90px_auto]", !r.isActive && "opacity-50")}>
                    <div className="min-w-0">
                      <p className="flex items-center gap-2 truncate text-[14px] font-medium">
                        {r.name}
                        {r.kind === "device" && <Pill tone="info">Device</Pill>}
                        {!r.isActive && <Pill tone="muted">Inactive</Pill>}
                      </p>
                      <p className="truncate text-[12px] text-muted">
                        {[r.category, r.grade, r.compatibleWith].filter(Boolean).join(" · ")}
                      </p>
                    </div>
                    <p className="hidden text-[13px] text-muted md:block">
                      {r.branchName}
                      {r.location ? ` · ${r.location}` : ""}
                    </p>
                    <p className="hidden text-right text-[13px] tabular-nums md:block">{formatINR(r.sellPrice)}</p>
                    <div className="col-start-2 row-start-1 text-right md:col-start-auto md:row-start-auto">
                      <p className={cn("text-[18px] font-semibold tabular-nums", isLow ? "text-bad" : "text-ink")}>{r.quantity}</p>
                      {isLow && <p className="text-[11px] font-medium text-bad">Low</p>}
                    </div>
                    <ChevronRight className="hidden size-4 text-subtle transition-transform group-hover:translate-x-0.5 md:block" />
                  </Link>
                </li>
              );
            })}
          </ul>
        ) : (
          <EmptyState
            title={q || low || kind ? "Nothing matches these filters" : "No inventory yet"}
            description={q || low || kind ? undefined : "Add screens, batteries and other parts so technicians can pick them on jobs."}
            action={!q && !low && !kind ? <ButtonLink href="/admin/inventory/new">Add the first item</ButtonLink> : undefined}
          />
        )}
      </Card>
      {!showInactive && (
        <p className="mt-4 text-center text-[12px] text-muted">
          <Link href={href({ inactive: "1" })} className="hover:text-ink">Show inactive items</Link>
        </p>
      )}
    </>
  );
}
