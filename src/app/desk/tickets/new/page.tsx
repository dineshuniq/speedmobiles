import type { Metadata } from "next";
import { IntakeForm } from "@/components/desk/intake-form";
import { PageHeader } from "@/components/ui/card";
import { createTicket } from "@/server/actions/tickets";
import { getActor } from "@/server/access";
import { DESK_ROLES } from "@/lib/permissions";
import { intakeOptions } from "@/server/queries/intake";

export const metadata: Metadata = { title: "New job sheet" };

export default async function NewTicketPage({ searchParams }: PageProps<"/desk/tickets/new">) {
  const actor = await getActor(...DESK_ROLES);
  const opts = await intakeOptions(actor);
  const sp = await searchParams;

  if (!opts.branches.length) {
    return <PageHeader title="New job sheet" description="No active branch is available. Ask an administrator to set one up." />;
  }

  return (
    <>
      <PageHeader eyebrow="Front desk" title="New job sheet" description="Check the device in with the customer at the counter." />
      <IntakeForm
        mode="create"
        action={createTicket}
        branches={opts.branches}
        branchLocked={opts.branchLocked}
        technicians={opts.technicians}
        defaults={{ branchId: opts.defaultBranchId, mobile: typeof sp.mobile === "string" ? sp.mobile : undefined }}
      />
    </>
  );
}
