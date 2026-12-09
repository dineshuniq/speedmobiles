import type { Metadata } from "next";
import { inlineIssues } from "@/lib/issues";
import Link from "next/link";
import { ShieldCheck } from "lucide-react";
import { SearchBox } from "@/components/desk/search-box";
import { Card, EmptyState, PageHeader } from "@/components/ui/card";
import { Pill, StagePill } from "@/components/ui/status";
import { DESK_ROLES } from "@/lib/permissions";
import { fmtDate } from "@/lib/utils";
import { getActor } from "@/server/access";
import { searchWarranty, type WarrantyStatus } from "@/server/queries/warranty";

export const metadata: Metadata = { title: "Warranty" };

const BADGE: Record<WarrantyStatus, { tone: "ok" | "bad" | "info" | "muted"; label: string }> = {
  active: { tone: "ok", label: "Active" },
  expired: { tone: "bad", label: "Expired" },
  pending: { tone: "info", label: "Starts on delivery" },
  none: { tone: "muted", label: "No warranty" },
};

function Badge({ status }: { status: WarrantyStatus }) {
  const b = BADGE[status];
  return <Pill tone={b.tone}>{b.label}</Pill>;
}

export default async function WarrantyPage({ searchParams }: PageProps<"/desk/warranty">) {
  const actor = await getActor(...DESK_ROLES);
  const sp = await searchParams;
  const q = typeof sp.q === "string" ? sp.q.trim() : "";
  const rows = q.length >= 3 ? await searchWarranty(q, actor.branchIds) : [];

  return (
    <>
      <PageHeader eyebrow="Claims" title="Warranty" description="Look up a repair by Job ID, customer mobile or device serial / IMEI." />
      <SearchBox action="/desk/warranty" defaultValue={q} placeholder="Job ID, mobile number, or serial / IMEI…" className="mb-8 max-w-2xl" />

      {!q ? (
        <Card>
          <EmptyState title="Search to check a warranty" description="You’ll see the repair history, every part fitted with its product code and batch, and whether its warranty is still active." />
        </Card>
      ) : q.length < 3 ? (
        <Card><EmptyState title="Type at least 3 characters" /></Card>
      ) : !rows.length ? (
        <Card><EmptyState title={`Nothing matches “${q}”`} description="Only jobs in your branches are searched." /></Card>
      ) : (
        <div className="flex flex-col gap-4">
          {rows.map((j) => (
            <Card key={j.id} className="overflow-hidden">
              <div className="flex flex-wrap items-start justify-between gap-4 px-6 pt-5 pb-4">
                <div className="min-w-0">
                  <p className="flex flex-wrap items-center gap-2">
                    <Link href={`/desk/tickets/${j.id}`} className="font-mono text-[16px] font-semibold hover:underline">{j.jobSheetNo}</Link>
                    <StagePill stage={j.stage} />
                    <Badge status={j.status} />
                  </p>
                  <p className="mt-1 text-[14px]">
                    {j.brand} {j.deviceType} {j.model}
                    {j.serialNumber && <span className="ml-2 font-mono text-[12px] text-muted">{j.serialNumber}</span>}
                  </p>
                  <p className="mt-0.5 text-[13px] text-muted">
                    {j.customerName} · <span className="font-mono">{j.customerMobile}</span> · {j.branchName}
                  </p>
                </div>
                <div className="text-right text-[13px] text-muted">
                  <p>Received {fmtDate(j.receivedAt)}</p>
                  <p>Delivered {j.deliveredAt ? fmtDate(j.deliveredAt) : "—"}</p>
                  {j.invoiceNo && <p>Invoice {j.invoiceNo}</p>}
                  <p className="mt-1 font-medium text-ink">
                    Job warranty {j.warrantyMonths ? `${j.warrantyMonths} mo` : "none"}
                    {j.warrantyExpiresAt ? ` · until ${fmtDate(j.warrantyExpiresAt)}` : ""}
                  </p>
                </div>
              </div>
              <p className="border-t border-line/80 bg-canvas/40 px-6 py-2 text-[13px] text-ink-2">{inlineIssues(j.problemReported)}</p>
              {j.parts.length > 0 ? (
                <table className="w-full border-t border-line/80 text-[13px]">
                  <thead className="text-left text-[12px] text-muted">
                    <tr>
                      <th className="px-6 py-2 font-medium">Component</th>
                      <th className="px-3 py-2 font-medium">Product code</th>
                      <th className="px-3 py-2 font-medium">Batch · supplier</th>
                      <th className="px-3 py-2 font-medium">Warranty</th>
                      <th className="px-6 py-2 text-right font-medium">Status</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-line/80">
                    {j.parts.map((p) => (
                      <tr key={p.id}>
                        <td className="px-6 py-2.5">
                          <span className="font-medium">{p.name}</span>
                          {p.category && <span className="ml-1.5 text-muted">· {p.category}</span>}
                        </td>
                        <td className="px-3 py-2.5 font-mono">{p.productCode ?? "—"}</td>
                        <td className="px-3 py-2.5">{p.batchNo ? `${p.batchNo}${p.supplier ? ` · ${p.supplier}` : ""}` : "—"}</td>
                        <td className="px-3 py-2.5">
                          {p.warrantyMonths ? `${p.warrantyMonths} mo` : "—"}
                          {p.warrantyExpiresAt && <span className="text-muted"> · until {fmtDate(p.warrantyExpiresAt)}</span>}
                        </td>
                        <td className="px-6 py-2.5 text-right"><Badge status={p.status} /></td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              ) : (
                <p className="flex items-center gap-2 border-t border-line/80 px-6 py-3 text-[13px] text-muted">
                  <ShieldCheck className="size-4" /> No parts recorded on this job.
                </p>
              )}
            </Card>
          ))}
        </div>
      )}
    </>
  );
}
