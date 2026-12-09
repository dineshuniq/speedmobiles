import type { Metadata } from "next";
import { DeviceAdmin } from "@/components/devices/device-admin";
import { PageHeader } from "@/components/ui/card";
import { LiveFilters, LiveSearch } from "@/components/ui/live-filters";
import { getActor } from "@/server/access";
import { listDeviceModels } from "@/server/services/devices";

export const metadata: Metadata = { title: "Device models" };

export default async function DeviceModelsPage({ searchParams }: PageProps<"/settings/devices">) {
  await getActor("manager", "admin");
  const sp = await searchParams;
  const q = typeof sp.q === "string" ? sp.q : "";
  const [rows, all] = await Promise.all([listDeviceModels(q), q ? listDeviceModels() : null]);
  const everything = all ?? rows;

  return (
    <>
      <PageHeader
        eyebrow="Settings"
        title="Device models"
        description="The one device list behind intake, inventory and job sheets. Names are matched ignoring capitals and spaces, so a model can only be added once."
      />
      <LiveFilters className="mb-5">
        <LiveSearch placeholder={`Search ${everything.length} devices: iphone 13, a54, macbook…`} />
      </LiveFilters>
      <DeviceAdmin rows={rows} all={everything.map((d) => ({ id: d.id, label: d.label }))} filtered={!!q} />
    </>
  );
}
