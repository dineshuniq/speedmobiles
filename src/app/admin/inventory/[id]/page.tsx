import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { InventoryItemForm, StockAdjustForm } from "@/components/admin/inventory-forms";
import { ActionForm, SubmitButton } from "@/components/ui/action-form";
import { Card, CardHeader, EmptyState, PageHeader } from "@/components/ui/card";
import { Pill } from "@/components/ui/status";
import { MOVEMENT_LABEL } from "@/lib/inventory";
import { cn, fmtDateTime, formatINR, paiseToRupeesInput } from "@/lib/utils";
import { deleteInventoryItem, saveInventoryItem, setInventoryActive, adjustStock } from "@/server/actions/inventory";
import { getActor } from "@/server/access";
import { listAllBranches } from "@/server/queries/branches";
import { getInventoryItem } from "@/server/queries/inventory";

export const metadata: Metadata = { title: "Inventory item" };

export default async function InventoryItemPage({ params }: PageProps<"/admin/inventory/[id]">) {
  await getActor("admin");
  const { id } = await params;
  if (!/^[0-9a-f-]{36}$/i.test(id)) notFound();
  const [item, branches] = await Promise.all([getInventoryItem(id), listAllBranches()]);
  if (!item) notFound();
  const isLow = item.quantity <= item.reorderLevel;
  const margin = item.sellPrice != null && item.costPrice != null ? item.sellPrice - item.costPrice : null;

  return (
    <>
      <Link href="/admin/inventory" className="text-[13px] text-muted hover:text-ink">← Inventory</Link>
      <div className="mt-3">
        <PageHeader
          eyebrow={`${item.branch.name} · ${item.category}`}
          title={item.name}
          description={item.compatibleWith ? `Fits ${item.compatibleWith}` : undefined}
          actions={!item.isActive ? <Pill tone="muted">Inactive</Pill> : isLow ? <Pill tone="bad">Low stock</Pill> : <Pill tone="ok">In stock</Pill>}
        />
      </div>

      <div className="grid gap-6 lg:grid-cols-[minmax(0,1fr)_360px]">
        <div className="flex flex-col gap-6">
          <Card className="p-6 sm:p-7">
            <InventoryItemForm
              action={saveInventoryItem.bind(null, item.id)}
              branches={branches}
              values={{
                ...item,
                costPrice: paiseToRupeesInput(item.costPrice),
                sellPrice: paiseToRupeesInput(item.sellPrice),
              }}
            />
          </Card>

          <Card className="overflow-hidden">
            <CardHeader title="Stock history" description="Every change, who made it and why." />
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
                            <Link href={`/desk/tickets/${m.ticketId}`} className="font-mono text-[13px] text-info hover:underline">
                              {m.jobSheetNo}
                            </Link>
                          </>
                        )}
                      </p>
                      <p className="truncate text-[12px] text-muted">
                        {m.author ?? "System"} · {fmtDateTime(m.createdAt)}
                        {m.note ? ` · ${m.note}` : ""}
                      </p>
                    </div>
                    <div className="shrink-0 text-right">
                      <p className={cn("font-semibold tabular-nums", m.change > 0 ? "text-ok" : "text-bad")}>
                        {m.change > 0 ? `+${m.change}` : m.change}
                      </p>
                      <p className="text-[12px] text-muted tabular-nums">→ {m.quantityAfter}</p>
                    </div>
                  </li>
                ))}
              </ul>
            ) : (
              <EmptyState title="No stock movements yet" />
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
              <div>
                <p className="text-muted">Cost</p>
                <p className="font-medium tabular-nums">{formatINR(item.costPrice)}</p>
              </div>
              <div>
                <p className="text-muted">Sells at</p>
                <p className="font-medium tabular-nums">{formatINR(item.sellPrice)}</p>
              </div>
              <div>
                <p className="text-muted">Margin</p>
                <p className={cn("font-medium tabular-nums", margin != null && margin < 0 && "text-bad")}>{formatINR(margin)}</p>
              </div>
            </div>
          </Card>

          <Card>
            <CardHeader title="Update stock" />
            <div className="px-6 pb-6">
              <StockAdjustForm action={adjustStock.bind(null, item.id)} />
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
              <ActionForm action={deleteInventoryItem.bind(null, item.id)} confirm={`Delete “${item.name}” permanently?`}>
                <SubmitButton size="sm" variant="danger">Delete</SubmitButton>
              </ActionForm>
            </div>
          </Card>
        </div>
      </div>
    </>
  );
}
