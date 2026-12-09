import type { Metadata } from "next";
import Link from "next/link";
import { ChevronRight, FileSpreadsheet, History, Plus, ScanBarcode } from "lucide-react";
import { ButtonLink } from "@/components/ui/button";
import { Card, EmptyState, PageHeader, Stat } from "@/components/ui/card";
import { ClearFilters, FilterChips, FilterSelect, FilterToggle, LiveFilters, LiveSearch } from "@/components/ui/live-filters";
import { Pill } from "@/components/ui/status";
import { INVENTORY_CATEGORIES } from "@/lib/inventory";
import { cn, formatINR } from "@/lib/utils";
import { getActor, inScope } from "@/server/access";
import { listActiveBranches } from "@/server/queries/branches";
import { groupInventory, listInventory } from "@/server/queries/inventory";

export const metadata: Metadata = { title: "Inventory" };

const str = (v: string | string[] | undefined) => (typeof v === "string" && v ? v : undefined);

export default async function InventoryPage({ searchParams }: PageProps<"/manage/inventory">) {
  const actor = await getActor("manager", "admin");
  const sp = await searchParams;
  const q = str(sp.q) ?? "";
  const branches = (await listActiveBranches()).filter((b) => inScope(actor, b.id));
  const branch = str(sp.branch);
  const branchId = branch && branches.some((b) => b.id === branch) ? branch : null;
  const kind = sp.kind === "device" ? "device" : sp.kind === "component" ? "component" : null;
  const category = str(sp.category) ?? null;
  const low = sp.low === "1";
  const showInactive = sp.inactive === "1";

  const [rows, all] = await Promise.all([
    listInventory({ q, branchIds: actor.branchIds, branchId, kind, category, low, includeInactive: showInactive }),
    listInventory({ branchIds: actor.branchIds, branchId }),
  ]);
  const groups = groupInventory(rows);
  const lowCount = all.filter((r) => r.quantity <= r.reorderLevel).length;
  const stockValue = all.reduce((a, r) => a + (r.costPrice ?? 0) * r.quantity, 0);
  const units = all.reduce((a, r) => a + r.quantity, 0);
  const filtered = !!(q || low || kind || category);

  return (
    <>
      <PageHeader
        eyebrow={actor.role === "admin" ? "All branches" : "Your branches"}
        title="Inventory"
        description="By component category, then device. Every unit has a batch and a unique product code."
        actions={
          <>
            <ButtonLink href="/manage/inventory/trace" variant="secondary"><ScanBarcode className="size-4" /> Trace code</ButtonLink>
            <ButtonLink href="/manage/inventory/audit" variant="secondary"><History className="size-4" /> Audit log</ButtonLink>
            <ButtonLink href="/manage/inventory/import" variant="secondary"><FileSpreadsheet className="size-4" /> Import Excel</ButtonLink>
            <ButtonLink href="/manage/inventory/new"><Plus className="size-4" /> Add item</ButtonLink>
          </>
        }
      />

      <div className="mb-6 grid grid-cols-2 gap-4 md:grid-cols-4">
        <Stat label="Items" value={all.length} />
        <Stat label="Units in stock" value={units} />
        <Stat label="Low stock" value={lowCount} hint="At or below alert level" />
        <Stat label="Stock value" value={formatINR(stockValue)} hint="At cost price" />
      </div>

      <LiveFilters className="mb-3">
        <LiveSearch placeholder="Search name, device, SKU, product code or batch…" />
      </LiveFilters>
      <LiveFilters className="mb-5">
        <FilterChips param="kind" fallback="all" options={[{ value: "all", label: "All" }, { value: "component", label: "Components" }, { value: "device", label: "Devices" }]} />
        <FilterSelect param="category" label="Category" allLabel="All categories" options={INVENTORY_CATEGORIES.map((c) => ({ value: c, label: c }))} />
        {branches.length > 1 && <FilterSelect param="branch" label="Branch" allLabel="All my branches" options={branches.map((b) => ({ value: b.id, label: b.name }))} />}
        <FilterToggle param="low" label={`Low stock${lowCount ? ` (${lowCount})` : ""}`} />
        <FilterToggle param="inactive" label="Show inactive" />
        <ClearFilters params={["q", "kind", "category", "branch", "low", "inactive"]} />
      </LiveFilters>

      {!groups.length ? (
        <Card>
          <EmptyState
            title={filtered ? "Nothing matches these filters" : "No inventory yet"}
            description={filtered ? undefined : "Add batteries, displays and other parts — or import a spreadsheet."}
            action={!filtered ? <ButtonLink href="/manage/inventory/new">Add the first item</ButtonLink> : undefined}
          />
        </Card>
      ) : (
        <div className="flex flex-col gap-4">
          {groups.map((g) => (
            <details key={g.category} open className="group/cat overflow-hidden rounded-2xl border border-line/80 bg-surface shadow-soft">
              <summary className="flex cursor-pointer list-none items-center gap-3 px-6 py-4">
                <ChevronRight className="size-4 text-subtle transition-transform group-open/cat:rotate-90" />
                <span className="text-[16px] font-semibold tracking-[-0.01em]">{g.category}</span>
                <span className="text-[13px] text-muted">
                  {g.count} item{g.count === 1 ? "" : "s"} · {g.units} unit{g.units === 1 ? "" : "s"}
                </span>
                {g.low > 0 && <Pill tone="bad">{g.low} low</Pill>}
              </summary>
              {g.groups.map((d) => (
                <div key={d.deviceModelId ?? "generic"} className="border-t border-line/80">
                  <p className="bg-canvas/60 px-6 py-2 text-[12px] font-medium uppercase tracking-[0.06em] text-muted">{d.label}</p>
                  <ul className="divide-y divide-line/80">
                    {d.items.map((r) => {
                      const isLow = r.quantity <= r.reorderLevel;
                      return (
                        <li key={r.id}>
                          <Link
                            href={`/manage/inventory/${r.id}`}
                            className={cn("group grid grid-cols-[1fr_auto] items-center gap-x-6 gap-y-1 px-6 py-3 hover:bg-canvas/70 md:grid-cols-[minmax(0,1fr)_150px_100px_80px_auto]", !r.isActive && "opacity-50")}
                          >
                            <div className="min-w-0">
                              <p className="flex items-center gap-2 truncate text-[14px] font-medium">
                                {r.name}
                                {r.kind === "device" && <Pill tone="info">Device</Pill>}
                                {!r.isActive && <Pill tone="muted">Inactive</Pill>}
                              </p>
                              <p className="truncate text-[12px] text-muted">
                                {[r.grade, r.sku, r.batches ? `${r.batches} batch${r.batches === 1 ? "" : "es"} in stock` : null].filter(Boolean).join(" · ")}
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
                </div>
              ))}
            </details>
          ))}
        </div>
      )}
    </>
  );
}
