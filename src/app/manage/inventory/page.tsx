import { STOCK_ROLES } from "@/lib/permissions";
import type { Metadata } from "next";
import Link from "next/link";
import { eq } from "drizzle-orm";
import { ArrowLeft, ChevronRight, FileSpreadsheet, History, Plus, ScanBarcode, Smartphone } from "lucide-react";
import { LinkDevice } from "@/components/manage/link-device";
import { ButtonLink } from "@/components/ui/button";
import { Card, EmptyState, PageHeader, Stat } from "@/components/ui/card";
import { ClearFilters, FilterBranches, FilterChips, FilterSelect, FilterToggle, LiveFilters, LiveSearch } from "@/components/ui/live-filters";
import { Pill } from "@/components/ui/status";
import { db } from "@/db";
import { deviceModels } from "@/db/schema";
import { branchScope, chosenBranches } from "@/lib/branch-filter";
import { deviceLabel } from "@/lib/devices";
import { INVENTORY_CATEGORIES } from "@/lib/inventory";
import { cn, formatINR } from "@/lib/utils";
import { getActor, inScope } from "@/server/access";
import { listActiveBranches } from "@/server/queries/branches";
import { groupByDevice, listInventory, type InventoryRow } from "@/server/queries/inventory";

export const metadata: Metadata = { title: "Inventory" };

const str = (v: string | string[] | undefined) => (typeof v === "string" && v ? v : undefined);

/**
 * Device-first inventory: every part sits under the device model it fits
 * (from Settings → Device models). The overview lists devices; opening one
 * shows its compatible components by category.
 */
export default async function InventoryPage({ searchParams }: PageProps<"/manage/inventory">) {
  const actor = await getActor(...STOCK_ROLES);
  const sp = await searchParams;
  const q = str(sp.q) ?? "";
  const branches = (await listActiveBranches()).filter((b) => inScope(actor, b.id));
  const scope = branchScope(chosenBranches(sp.branch, branches), actor.branchIds);
  const kind = sp.kind === "device" ? "device" : sp.kind === "component" ? "component" : null;
  const category = str(sp.category) ?? null;
  const low = sp.low === "1";
  const showInactive = sp.inactive === "1";
  const deviceParam = str(sp.device);
  const unlinked = deviceParam === "none";
  const deviceId = deviceParam && /^[0-9a-f-]{36}$/i.test(deviceParam) ? deviceParam : null;

  const [rows, all, device] = await Promise.all([
    listInventory({ q, branchIds: scope, kind, category, low, includeInactive: showInactive, deviceModelId: deviceId }),
    listInventory({ branchIds: scope }),
    deviceId ? db.query.deviceModels.findFirst({ where: eq(deviceModels.id, deviceId) }) : null,
  ]);
  const lowCount = all.filter((r) => r.quantity <= r.reorderLevel).length;
  const stockValue = all.reduce((a, r) => a + (r.costPrice ?? 0) * r.quantity, 0);
  const units = all.reduce((a, r) => a + r.quantity, 0);
  const filtered = !!(q || low || kind || category);
  const keep = (patch: Record<string, string | null>) => {
    const p = new URLSearchParams(Object.entries(sp).filter((e): e is [string, string] => typeof e[1] === "string"));
    for (const [k, v] of Object.entries(patch)) (v === null ? p.delete(k) : p.set(k, v));
    const s = p.toString();
    return `/manage/inventory${s ? `?${s}` : ""}`;
  };

  const drill = deviceId || unlinked;
  const groups = groupByDevice(unlinked ? rows.filter((r) => !r.fits.length) : rows).filter((g) => (!drill ? true : unlinked ? !g.deviceModelId : g.deviceModelId === deviceId));
  const title = device ? deviceLabel(device) : unlinked ? "Parts not linked to a device" : "Inventory";

  return (
    <>
      {drill && (
        <Link href={keep({ device: null })} className="mb-3 inline-flex items-center gap-1.5 text-[13px] text-muted hover:text-ink">
          <ArrowLeft className="size-3.5" /> All devices
        </Link>
      )}
      <PageHeader
        eyebrow={drill ? "Inventory · compatible components" : actor.role === "admin" ? "All branches" : "Your branches"}
        title={title}
        description={unlinked ? "File each part under the device model it fits, so it shows on that device and on its jobs." : drill ? undefined : "Organised by device model. Open a device to see the components that fit it."}
        actions={
          drill ? (
            <ButtonLink href={`/manage/inventory/new${deviceId ? `?device=${deviceId}` : ""}`}><Plus className="size-4" /> Add component</ButtonLink>
          ) : (
            <>
              <ButtonLink href="/manage/inventory/trace" variant="secondary"><ScanBarcode className="size-4" /> Trace code</ButtonLink>
              <ButtonLink href="/manage/inventory/audit" variant="secondary"><History className="size-4" /> Audit log</ButtonLink>
              <ButtonLink href="/manage/inventory/import" variant="secondary"><FileSpreadsheet className="size-4" /> Import Excel</ButtonLink>
              <ButtonLink href="/manage/inventory/new"><Plus className="size-4" /> Add item</ButtonLink>
            </>
          )
        }
      />

      {!drill && (
        <div className="mb-6 grid grid-cols-2 gap-4 md:grid-cols-4">
          <Stat label="Items" value={all.length} />
          <Stat label="Units in stock" value={units} />
          <Stat label="Low stock" value={lowCount} hint="At or below alert level" />
          <Stat label="Stock value" value={formatINR(stockValue)} hint="At cost price" />
        </div>
      )}

      <LiveFilters className="mb-3">
        <LiveSearch placeholder={drill ? "Search this device’s components…" : "Search device, part, SKU, product code or batch…"} />
      </LiveFilters>
      <LiveFilters className="mb-5">
        <FilterChips param="kind" fallback="all" options={[{ value: "all", label: "All" }, { value: "component", label: "Components" }, { value: "device", label: "Devices" }]} />
        <FilterSelect param="category" label="Category" allLabel="All categories" options={INVENTORY_CATEGORIES.map((c) => ({ value: c, label: c }))} />
        <FilterBranches branches={branches} />
        <FilterToggle param="low" label={`Low stock${lowCount ? ` (${lowCount})` : ""}`} />
        <FilterToggle param="inactive" label="Show inactive" />
        <ClearFilters params={["q", "kind", "category", "branch", "low", "inactive"]} />
      </LiveFilters>

      {!groups.length ? (
        <Card>
          <EmptyState
            title={filtered ? "Nothing matches these filters" : drill ? "No components for this device yet" : "No inventory yet"}
            description={filtered ? undefined : "Add batteries, displays and other parts, or import a spreadsheet."}
            action={!filtered ? <ButtonLink href={`/manage/inventory/new${deviceId ? `?device=${deviceId}` : ""}`}>Add the first item</ButtonLink> : undefined}
          />
        </Card>
      ) : drill ? (
        <div className="flex flex-col gap-4">
          {groups.flatMap((g) => g.categories).map((c) => (
            <Card key={c.category} className={unlinked ? undefined : "overflow-hidden"}>
              <p className="flex items-center gap-2 rounded-t-[inherit] border-b border-line/80 bg-canvas/60 px-6 py-2.5 text-[13px] font-semibold">
                {c.category}
                <span className="font-normal text-muted">{c.items.length} item{c.items.length === 1 ? "" : "s"}</span>
              </p>
              <ItemRows items={c.items} linkable={unlinked && actor.role !== "front_desk"} />
            </Card>
          ))}
        </div>
      ) : (
        <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3">
          {groups.map((g) => (
            <Link
              key={g.deviceModelId ?? "none"}
              href={keep({ device: g.deviceModelId ?? "none" })}
              className={cn("group flex flex-col rounded-2xl border bg-surface p-5 shadow-soft transition-colors hover:border-ink/30", g.deviceModelId ? "border-line/80" : "border-dashed border-line-strong")}
            >
              <div className="flex items-start gap-3">
                <span className="grid size-9 shrink-0 place-items-center rounded-xl bg-canvas"><Smartphone className="size-4 text-ink-2" /></span>
                <div className="min-w-0 flex-1">
                  <p className="truncate text-[15px] font-semibold">{g.label}</p>
                  <p className="text-[12px] text-muted">
                    {g.count} component{g.count === 1 ? "" : "s"} · {g.units} unit{g.units === 1 ? "" : "s"}
                  </p>
                </div>
                {g.low > 0 && <Pill tone="bad">{g.low} low</Pill>}
                <ChevronRight className="mt-1 size-4 text-subtle transition-transform group-hover:translate-x-0.5" />
              </div>
              <div className="mt-3 flex flex-wrap gap-1.5">
                {g.categories.map((c) => (
                  <span key={c.category} className="rounded-full bg-canvas px-2.5 py-0.5 text-[12px] text-ink-2">
                    {c.category} <span className="text-muted">{c.items.reduce((a, r) => a + r.quantity, 0)}</span>
                  </span>
                ))}
              </div>
            </Link>
          ))}
        </div>
      )}
    </>
  );
}

function ItemRows({ items, linkable }: { items: InventoryRow[]; linkable?: boolean }) {
  return (
    <ul className="divide-y divide-line/80">
      {items.map((r) => {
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
                  {[r.fits.length > 1 ? `Fits ${r.fits.map((d) => d.label).join(", ")}` : null, r.grade, r.sku, r.batches ? `${r.batches} batch${r.batches === 1 ? "" : "es"} in stock` : null].filter(Boolean).join(" · ")}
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
            {linkable && (
              <div className="px-6 pb-3">
                <LinkDevice itemId={r.id} hint={r.compatibleWith} />
              </div>
            )}
          </li>
        );
      })}
    </ul>
  );
}
