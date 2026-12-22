import { STOCK_ROLES } from "@/lib/permissions";
import type { Metadata } from "next";
import Link from "next/link";
import { eq } from "drizzle-orm";
import { InventoryItemForm } from "@/components/manage/inventory-forms";
import { Card, PageHeader } from "@/components/ui/card";
import { db } from "@/db";
import { deviceModels } from "@/db/schema";
import { deviceLabel } from "@/lib/devices";
import { saveInventoryItem } from "@/server/actions/inventory";
import { getActor, inScope } from "@/server/access";
import { listActiveBranches } from "@/server/queries/branches";

export const metadata: Metadata = { title: "Add inventory item" };

export default async function NewInventoryItem({ searchParams }: PageProps<"/manage/inventory/new">) {
  const actor = await getActor(...STOCK_ROLES);
  const sp = await searchParams;
  const deviceId = typeof sp.device === "string" && /^[0-9a-f-]{36}$/i.test(sp.device) ? sp.device : null;
  const [all, device] = await Promise.all([
    listActiveBranches(),
    deviceId ? db.query.deviceModels.findFirst({ where: eq(deviceModels.id, deviceId) }) : null,
  ]);
  const branches = all.filter((b) => inScope(actor, b.id));
  const back = device ? `/manage/inventory?device=${device.id}` : "/manage/inventory";
  return (
    <div className="mx-auto max-w-3xl">
      <Link href={back} className="text-[13px] text-muted hover:text-ink">← {device ? deviceLabel(device) : "Inventory"}</Link>
      <div className="mt-3">
        <PageHeader title={device ? `Add a component for ${deviceLabel(device)}` : "Add inventory item"} />
      </div>
      <Card className="p-6 sm:p-7">
        <InventoryItemForm
          action={saveInventoryItem.bind(null, null)}
          branches={branches}
          values={{ branchId: actor.branchId ?? undefined, ...(device && { fits: [{ id: device.id, label: deviceLabel(device) }], brand: device.brand }) }}
          isNew
        />
      </Card>
    </div>
  );
}
