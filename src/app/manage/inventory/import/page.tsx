import { STOCK_ROLES } from "@/lib/permissions";
import type { Metadata } from "next";
import Link from "next/link";
import { ImportForm } from "@/components/manage/import-form";
import { Card, PageHeader } from "@/components/ui/card";
import { getActor, inScope } from "@/server/access";
import { listActiveBranches } from "@/server/queries/branches";

export const metadata: Metadata = { title: "Import inventory" };

export default async function ImportPage() {
  const actor = await getActor(...STOCK_ROLES);
  const branches = (await listActiveBranches()).filter((b) => inScope(actor, b.id)).map((b) => ({ id: b.id, name: b.name }));
  return (
    <>
      <Link href="/manage/inventory" className="text-[13px] text-muted hover:text-ink">← Inventory</Link>
      <div className="mt-3">
        <PageHeader title="Bulk import" description="Upload an Excel (.xlsx) or CSV file. Items are matched by SKU or name per branch; new devices join the catalogue." />
      </div>
      <Card className="p-6 sm:p-7">
        <ImportForm branches={branches} defaultBranchId={actor.branchId} />
      </Card>
    </>
  );
}
