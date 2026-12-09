import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { IntakeForm } from "@/components/desk/intake-form";
import { ButtonLink } from "@/components/ui/button";
import { PageHeader } from "@/components/ui/card";
import { paiseToRupeesInput, toDateInput, toTimeInput } from "@/lib/utils";
import { updateIntake } from "@/server/actions/tickets";
import { getActor, ticketCaps } from "@/server/access";
import { DESK_ROLES } from "@/lib/permissions";
import { intakeOptions } from "@/server/queries/intake";
import { getTicketDetail } from "@/server/queries/tickets";

export const metadata: Metadata = { title: "Edit job sheet" };

export default async function EditTicketPage({ params }: PageProps<"/desk/tickets/[id]/edit">) {
  const { id } = await params;
  const actor = await getActor(...DESK_ROLES);
  const t = await getTicketDetail(id);
  if (!t) notFound();
  const caps = await ticketCaps(actor, t);
  if (!caps.editIntake) notFound();
  const opts = await intakeOptions(actor);
  const branches = opts.branches.some((b) => b.id === t.branchId)
    ? opts.branches
    : [{ id: t.branch.id, name: t.branch.name, nextJobSheetNo: t.jobSheetNo }];

  return (
    <>
      <PageHeader
        eyebrow={<span className="font-mono normal-case tracking-normal">{t.jobSheetNo}</span>}
        title="Edit intake details"
        actions={<ButtonLink href={`/desk/tickets/${t.id}`} variant="secondary">Cancel</ButtonLink>}
      />
      <IntakeForm
        mode="edit"
        action={updateIntake.bind(null, t.id)}
        branches={branches}
        branchLocked
        technicians={opts.technicians}
        jobSheetNo={t.jobSheetNo}
        hasCredentials={!!(t.devicePasswordEnc || t.securityPatternEnc || t.deviceAccountEnc)}
        defaults={{
          branchId: t.branchId,
          serviceType: t.serviceType,
          mobile: t.customer.mobile,
          altMobile: t.customer.altMobile,
          customerName: t.customer.name,
          brand: t.brand,
          deviceType: t.deviceType,
          model: t.model,
          serialNumber: t.serialNumber,
          productConfiguration: t.productConfiguration,
          condition: t.condition,
          problemReported: t.problemReported,
          checklist: t.preRepairChecklist,
          estimatedCost: paiseToRupeesInput(t.estimatedCost),
          advancePaid: t.advancePaid ? paiseToRupeesInput(t.advancePaid) : "",
          expectedDelivery: toDateInput(t.expectedDeliveryAt),
          expectedDeliveryTime: toTimeInput(t.expectedDeliveryAt),
          deviceModelId: t.deviceModelId,
        }}
      />
    </>
  );
}
