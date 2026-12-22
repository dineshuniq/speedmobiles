import { STOCK_ROLES } from "@/lib/permissions";
import type { Metadata } from "next";
import Link from "next/link";
import { SearchBox } from "@/components/desk/search-box";
import { Card, DL, EmptyState, PageHeader } from "@/components/ui/card";
import { Pill, StagePill } from "@/components/ui/status";
import { fmtDate, fmtDateTime, formatINR } from "@/lib/utils";
import { getActor } from "@/server/access";
import { traceProductCode } from "@/server/queries/inventory";

export const metadata: Metadata = { title: "Trace product code" };

const STATUS = { in_stock: { tone: "ok", label: "In stock" }, used: { tone: "info", label: "Fitted on a job" }, written_off: { tone: "muted", label: "Written off" } } as const;

export default async function TracePage({ searchParams }: PageProps<"/manage/inventory/trace">) {
  const actor = await getActor(...STOCK_ROLES);
  const sp = await searchParams;
  const code = typeof sp.code === "string" ? sp.code.trim() : "";
  const rows = code.length >= 3 ? await traceProductCode(code, actor.branchIds) : [];
  const now = new Date();

  return (
    <>
      <Link href="/manage/inventory" className="text-[13px] text-muted hover:text-ink">← Inventory</Link>
      <div className="mt-3">
        <PageHeader title="Trace a part" description="Scan or type a product code (or a batch number) to see where it came from and which job used it." />
      </div>
      <SearchBox action="/manage/inventory/trace" name="code" defaultValue={code} placeholder="Product code or batch number…" className="mb-8 max-w-2xl" />
      {!code ? null : !rows.length ? (
        <Card><EmptyState title={`No unit with code or batch “${code}”`} description="Only stock in your branches is searched." /></Card>
      ) : (
        <div className="flex flex-col gap-4">
          {rows.length > 1 && <p className="text-[13px] text-muted">{rows.length} units in batch {code.toUpperCase()}.</p>}
          {rows.map((r) => {
            const supplierActive = r.supplierWarrantyUntil ? r.supplierWarrantyUntil > now : null;
            const customerActive = r.partWarrantyExpiresAt ? r.partWarrantyExpiresAt > now : null;
            return (
              <Card key={r.id} className="p-6">
                <div className="flex flex-wrap items-start justify-between gap-3">
                  <div>
                    <p className="font-mono text-[18px] font-semibold">{r.productCode}</p>
                    <p className="text-[14px]">
                      <Link href={`/manage/inventory/${r.itemId}`} className="hover:underline">{r.itemName}</Link>
                      <span className="text-muted"> · {r.category} · {r.branchName}</span>
                    </p>
                  </div>
                  <Pill tone={STATUS[r.status].tone}>{STATUS[r.status].label}</Pill>
                </div>
                <div className="mt-5 grid gap-6 md:grid-cols-2">
                  <div>
                    <p className="mb-2 text-[12px] font-medium uppercase tracking-[0.08em] text-muted">Purchase</p>
                    <DL
                      items={[
                        ["Batch", <span key="b" className="font-mono">{r.batchNo}</span>],
                        ["Supplier", r.supplier ?? "—"],
                        ["Purchased", r.purchaseDate ? fmtDate(r.purchaseDate) : "—"],
                        ["Cost", formatINR(r.costPrice)],
                        ["Supplier warranty", r.warrantyMonths ? `${r.warrantyMonths} mo${r.supplierWarrantyUntil ? ` · until ${fmtDate(r.supplierWarrantyUntil)}` : ""}` : "—"],
                        ["Received", `${fmtDateTime(r.receivedAt)}${r.receivedBy ? ` by ${r.receivedBy}` : ""}`],
                      ]}
                    />
                    {supplierActive != null && <Pill tone={supplierActive ? "ok" : "bad"} className="mt-3">{supplierActive ? "Supplier warranty active" : "Supplier warranty expired"}</Pill>}
                  </div>
                  <div>
                    <p className="mb-2 text-[12px] font-medium uppercase tracking-[0.08em] text-muted">Used on</p>
                    {r.ticketId ? (
                      <>
                        <DL
                          items={[
                            ["Job ID", <Link key="j" href={`/desk/tickets/${r.ticketId}`} className="font-mono hover:underline">{r.jobSheetNo}</Link>],
                            ["Stage", r.jobStage ? <StagePill key="s" stage={r.jobStage} /> : "—"],
                            ["Customer", `${r.customerName ?? "—"}${r.customerMobile ? ` · ${r.customerMobile}` : ""}`],
                            ["Fitted", `${r.usedAt ? fmtDateTime(r.usedAt) : "—"}${r.fittedBy ? ` by ${r.fittedBy}` : ""}`],
                            ["Delivered", r.deliveredAt ? fmtDate(r.deliveredAt) : "—"],
                            ["Customer warranty", r.partWarrantyMonths ? `${r.partWarrantyMonths} mo${r.partWarrantyExpiresAt ? ` · until ${fmtDate(r.partWarrantyExpiresAt)}` : ""}` : "—"],
                          ]}
                        />
                        {customerActive != null && <Pill tone={customerActive ? "ok" : "bad"} className="mt-3">{customerActive ? "Customer warranty active" : "Customer warranty expired"}</Pill>}
                      </>
                    ) : (
                      <p className="text-[13px] text-muted">Not used on any job.</p>
                    )}
                  </div>
                </div>
              </Card>
            );
          })}
        </div>
      )}
    </>
  );
}
