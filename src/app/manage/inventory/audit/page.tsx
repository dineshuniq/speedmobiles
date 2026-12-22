import { STOCK_ROLES } from "@/lib/permissions";
import type { Metadata } from "next";
import Link from "next/link";
import { Card, EmptyState, PageHeader } from "@/components/ui/card";
import { fmtDateTime } from "@/lib/utils";
import { getActor } from "@/server/access";
import { listInventoryAudit } from "@/server/queries/inventory";

export const metadata: Metadata = { title: "Inventory audit log" };

export default async function InventoryAuditPage() {
  const actor = await getActor(...STOCK_ROLES);
  const rows = await listInventoryAudit(actor.branchIds, 400);
  return (
    <>
      <Link href="/manage/inventory" className="text-[13px] text-muted hover:text-ink">← Inventory</Link>
      <div className="mt-3">
        <PageHeader title="Inventory audit log" description="Every addition, edit, import and deduction. Append-only — the database rejects edits and deletes." />
      </div>
      <Card className="overflow-hidden">
        {rows.length ? (
          <table className="w-full text-[13px]">
            <thead className="text-left text-[12px] text-muted">
              <tr>
                <th className="px-6 py-2.5 font-medium">When</th>
                <th className="px-2 py-2.5 font-medium">Who</th>
                <th className="px-2 py-2.5 font-medium">Action</th>
                <th className="px-6 py-2.5 font-medium">Details</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-line/80 border-t border-line/80">
              {rows.map((r) => (
                <tr key={r.id} className="align-top">
                  <td className="whitespace-nowrap px-6 py-2.5 tabular-nums text-muted">{fmtDateTime(r.createdAt)}</td>
                  <td className="whitespace-nowrap px-2 py-2.5">{r.author ?? "System"}</td>
                  <td className="whitespace-nowrap px-2 py-2.5 capitalize">{r.action.replace(/_/g, " ")}</td>
                  <td className="px-6 py-2.5">
                    {r.itemId ? <Link href={`/manage/inventory/${r.itemId}`} className="hover:underline">{r.summary}</Link> : r.summary}
                    {r.ticketId && (
                      <Link href={`/desk/tickets/${r.ticketId}`} className="ml-2 text-[12px] text-info hover:underline">job →</Link>
                    )}
                    {r.branchName && <span className="ml-2 text-[12px] text-muted">{r.branchName}</span>}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        ) : (
          <EmptyState title="Nothing logged yet" />
        )}
      </Card>
    </>
  );
}
