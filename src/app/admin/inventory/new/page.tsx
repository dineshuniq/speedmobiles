import type { Metadata } from "next";
import Link from "next/link";
import { InventoryItemForm } from "@/components/admin/inventory-forms";
import { Card, PageHeader } from "@/components/ui/card";
import { saveInventoryItem } from "@/server/actions/inventory";
import { getActor } from "@/server/access";
import { listActiveBranches } from "@/server/queries/branches";

export const metadata: Metadata = { title: "Add inventory item" };

export default async function NewInventoryItem() {
  await getActor("admin");
  const branches = await listActiveBranches();
  return (
    <div className="mx-auto max-w-3xl">
      <Link href="/admin/inventory" className="text-[13px] text-muted hover:text-ink">← Inventory</Link>
      <div className="mt-3">
        <PageHeader title="Add inventory item" />
      </div>
      <Card className="p-6 sm:p-7">
        <InventoryItemForm action={saveInventoryItem.bind(null, null)} branches={branches} isNew />
      </Card>
    </div>
  );
}
