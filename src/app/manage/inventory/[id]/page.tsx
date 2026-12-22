import { STOCK_ROLES } from "@/lib/permissions";
import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { InventoryItemForm, MoveStockForm, ReceiveStockForm, WriteOffForm } from "@/components/manage/inventory-forms";
import { ActionForm, SubmitButton } from "@/components/ui/action-form";
import { Card, CardHeader, EmptyState, PageHeader } from "@/components/ui/card";
import { Pill } from "@/components/ui/status";
import { deviceLabel } from "@/lib/devices";
import { MOVEMENT_LABEL } from "@/lib/inventory";
import { cn, fmtDate, fmtDateTime, formatINR, paiseToRupeesInput } from "@/lib/utils";
import { deleteInventoryItem, moveStock, receiveStock, saveInventoryItem, setInventoryActive, writeOffStock } from "@/server/actions/inventory";
import { getActor, inScope } from "@/server/access";
import { listActiveBranches } from "@/server/queries/branches";
import { getInventoryItem } from "@/server/queries/inventory";

export const metadata: Metadata = { title: "Inventory item" };

const UNIT_STATUS = { in_stock: { tone: "ok", label: "In stock" }, used: { tone: "info", label: "Used" }, written_off: { tone: "muted", label: "Written off" } } as const;

export default async function InventoryItemPage({ params }: PageProps<"/manage/inventory/[id]">) {
  const actor = await getActor(...STOCK_ROLES);
  const { id } = await params;
  if (!/^[0-9a-f-]{36}$/i.test(id)) notFound();
  const [item, all] = await Promise.all([getInventoryItem(id), listActiveBranches()]);
  if (!item || !inScope(actor, item.branchId)) notFound();
  const branches = all.filter((b) => inScope(actor, b.id));
  const isLow = item.quantity <= item.reorderLevel;
  const margin = item.sellPrice != null && item.costPrice != null ? item.sellPrice - item.costPrice : null;
  const inStock = item.units.filter((u) => u.status === "in_stock");
  const isAdmin = actor.role === "admin";
  const canEdit = isAdmin || actor.role === "manager";
  const edits = item.audit.filter((a) => a.action === "item_updated" || a.action === "item_created");
  const moveTo = all.filter((b) => b.id !== item.branchId).map((b) => ({ id: b.id, name: b.name }));

  // Main device first, then the rest A→Z.
  const fits = item.fits
    .map((f) => ({ id: f.deviceModelId, label: deviceLabel(f.deviceModel) }))
    .sort((a, b) => Number(b.id === item.deviceModelId) - Number(a.id === item.deviceModelId) || a.label.localeCompare(b.label, undefined, { numeric: true }));
  return (
    <>
      <Link href="/manage/inventory" className="text-[13px] text-muted hover:text-ink">← Inventory</Link>
      <div className="mt-3">
        <PageHeader
          eyebrow={`${item.branch.name} · ${item.category}`}
          title={item.name}
          description={fits.length ? `Fits ${fits.map((d) => d.label).join(", ")}` : item.compatibleWith ? `Fits ${item.compatibleWith} (not linked to a device model yet)` : undefined}
          actions={!item.isActive ? <Pill tone="muted">Inactive</Pill> : isLow ? <Pill tone="bad">Low stock</Pill> : <Pill tone="ok">In stock</Pill>}
        />
      </div>

      <div className="grid gap-6 lg:grid-cols-[minmax(0,1fr)_360px]">
        <div className="flex min-w-0 flex-col gap-6">
          <Card className="overflow-hidden">
            <CardHeader title="Units" description={`${inStock.length} traced unit${inStock.length === 1 ? "" : "s"} in stock${item.untracked ? ` · ${item.untracked} older untraced` : ""}. Click a code to trace it.`} />
            {item.units.length ? (
              <div className="max-h-[420px] overflow-y-auto border-t border-line/80">
                <table className="w-full text-[13px]">
                  <thead className="sticky top-0 bg-surface text-left text-[12px] text-muted">
                    <tr>
                      <th className="px-6 py-2 font-medium">Product code</th>
                      <th className="px-2 py-2 font-medium">Batch</th>
                      <th className="px-2 py-2 font-medium">Supplier · purchased</th>
                      <th className="px-2 py-2 font-medium">Warranty</th>
                      <th className="px-6 py-2 text-right font-medium">Status</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-line/80">
                    {item.units.map((u) => (
                      <tr key={u.id}>
                        <td className="px-6 py-2 font-mono">
                          <Link href={`/manage/inventory/trace?code=${encodeURIComponent(u.productCode)}`} className="hover:underline">{u.productCode}</Link>
                        </td>
                        <td className="px-2 py-2 font-mono">{u.batchNo}</td>
                        <td className="px-2 py-2">{[u.supplier, u.purchaseDate ? fmtDate(u.purchaseDate) : null].filter(Boolean).join(" · ") || "—"}</td>
                        <td className="px-2 py-2">{u.warrantyMonths ? `${u.warrantyMonths} mo` : "—"}</td>
                        <td className="px-6 py-2 text-right">
                          {u.status === "used" && u.ticketId ? (
                            <Link href={`/desk/tickets/${u.ticketId}`} className="font-mono text-[12px] text-info hover:underline">{u.jobSheetNo}</Link>
                          ) : (
                            <Pill tone={UNIT_STATUS[u.status].tone}>{UNIT_STATUS[u.status].label}</Pill>
                          )}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            ) : (
              <EmptyState title="No traced units yet" description="Receive stock with a batch number to give every unit a product code." />
            )}
          </Card>

          {canEdit && <Card className="p-6 sm:p-7">
            <InventoryItemForm
              action={saveInventoryItem.bind(null, item.id)}
              branches={branches}
              values={{
                ...item,
                fits,
                costPrice: paiseToRupeesInput(item.costPrice),
                sellPrice: paiseToRupeesInput(item.sellPrice),
              }}
            />
          </Card>}

          <Card className="overflow-hidden">
            <CardHeader title="Edit history" description="Every change to the details: what it was, what it became, who changed it and when." />
            {edits.length ? (
              <ul className="divide-y divide-line/80 border-t border-line/80">
                {edits.map((a) => (
                  <li key={a.id} className="px-6 py-2.5 text-[13px]">
                    <p>{a.summary}</p>
                    <p className="text-[12px] text-muted">{a.author ?? "System"} · {fmtDateTime(a.createdAt)}</p>
                  </li>
                ))}
              </ul>
            ) : (
              <EmptyState title="Not edited yet" />
            )}
          </Card>

          <Card className="overflow-hidden">
            <CardHeader title="Stock history" description="Every quantity change, who made it and why." />
            {item.movements.length ? (
              <ul className="divide-y divide-line/80 border-t border-line/80">
                {item.movements.map((m) => (
                  <li key={m.id} className="flex items-center justify-between gap-4 px-6 py-3 text-[14px]">
                    <div className="min-w-0">
                      <p className="font-medium">
                        {MOVEMENT_LABEL[m.reason]}
                        {m.jobSheetNo && m.ticketId && (
                          <>
                            {" · "}
                            <Link href={`/desk/tickets/${m.ticketId}`} className="font-mono text-[13px] text-info hover:underline">{m.jobSheetNo}</Link>
                          </>
                        )}
                      </p>
                      <p className="truncate text-[12px] text-muted">
                        {m.author ?? "System"} · {fmtDateTime(m.createdAt)}
                        {m.note ? ` · ${m.note}` : ""}
                      </p>
                    </div>
                    <div className="shrink-0 text-right">
                      <p className={cn("font-semibold tabular-nums", m.change > 0 ? "text-ok" : "text-bad")}>{m.change > 0 ? `+${m.change}` : m.change}</p>
                      <p className="text-[12px] text-muted tabular-nums">→ {m.quantityAfter}</p>
                    </div>
                  </li>
                ))}
              </ul>
            ) : (
              <EmptyState title="No stock movements yet" />
            )}
          </Card>

          <Card className="overflow-hidden">
            <CardHeader title="Audit log" description="Additions, edits, imports and deductions. Read-only — entries can’t be changed." />
            {item.audit.length ? (
              <ul className="divide-y divide-line/80 border-t border-line/80">
                {item.audit.map((a) => (
                  <li key={a.id} className="px-6 py-2.5 text-[13px]">
                    <p>{a.summary}</p>
                    <p className="text-[12px] text-muted">{a.author ?? "System"} · {fmtDateTime(a.createdAt)} · {a.action.replace(/_/g, " ")}</p>
                  </li>
                ))}
              </ul>
            ) : (
              <EmptyState title="Nothing logged yet" />
            )}
          </Card>
        </div>

        <div className="flex flex-col gap-6">
          <Card className="p-6">
            <p className="text-[12px] font-medium uppercase tracking-[0.08em] text-muted">In stock</p>
            <p className={cn("mt-1 text-[44px] font-semibold leading-none tabular-nums", isLow ? "text-bad" : "text-ink")}>{item.quantity}</p>
            <p className="mt-2 text-[13px] text-muted">
              Alert at {item.reorderLevel}
              {item.location ? ` · ${item.location}` : ""}
            </p>
            <div className="mt-4 grid grid-cols-3 gap-2 border-t border-line pt-4 text-[13px]">
              <div><p className="text-muted">Cost</p><p className="font-medium tabular-nums">{formatINR(item.costPrice)}</p></div>
              <div><p className="text-muted">Sells at</p><p className="font-medium tabular-nums">{formatINR(item.sellPrice)}</p></div>
              <div><p className="text-muted">Margin</p><p className={cn("font-medium tabular-nums", margin != null && margin < 0 && "text-bad")}>{formatINR(margin)}</p></div>
            </div>
          </Card>

          <Card>
            <CardHeader title="Receive stock" description="Batch required. Each unit gets a unique product code." />
            <div className="px-6 pb-6">
              <ReceiveStockForm action={receiveStock.bind(null, item.id)} />
            </div>
          </Card>

          {moveTo.length > 0 && (
            <Card>
              <CardHeader title="Move to another branch" description="Units keep their product code and batch. The other branch gets this part if it doesn’t stock it yet." />
              <div className="px-6 pb-6">
                <MoveStockForm action={moveStock.bind(null, item.id)} branches={moveTo} max={item.quantity} />
              </div>
            </Card>
          )}

          {isAdmin && <>
          <Card>
            <CardHeader title="Write off" description="Damaged or missing units. Logged with your name and reason." />
            <div className="px-6 pb-6">
              <WriteOffForm action={writeOffStock.bind(null, item.id)} />
            </div>
          </Card>

          <Card>
            <CardHeader
              title={item.isActive ? "Hide from technicians" : "Reactivate"}
              description={item.isActive ? "Keeps history; the part stops appearing in the picker." : "Show it in the parts picker again."}
            />
            <div className="flex flex-wrap gap-3 px-6 pb-6">
              <ActionForm action={setInventoryActive.bind(null, item.id, !item.isActive)}>
                <SubmitButton size="sm" variant="secondary">{item.isActive ? "Deactivate" : "Reactivate"}</SubmitButton>
              </ActionForm>
              <ActionForm action={deleteInventoryItem.bind(null, item.id)} confirm={`Delete “${item.name}” permanently? Only possible while it has no stock history.`}>
                <SubmitButton size="sm" variant="danger">Delete</SubmitButton>
              </ActionForm>
            </div>
          </Card>
          </>}
          {!isAdmin && <p className="px-1 text-[12px] text-muted">{canEdit ? "Writing off, hiding or deleting this item is done by an administrator." : "Changing details, writing off, hiding or deleting this item is done by a manager or administrator."}</p>}
        </div>
      </div>
    </>
  );
}
