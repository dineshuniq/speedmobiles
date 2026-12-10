import type { Metadata } from "next";
import { toSVG } from "bwip-js/node";
import { notFound } from "next/navigation";
import { LabelToolbar } from "@/components/desk/label-toolbar";
import { barcodeOptions, LABEL_PRINT_CSS, LabelSheets, stretchSvg } from "@/components/labels/label-sheets";
import { labelCopies, layoutLabels, packSheets, toRotation } from "@/lib/labels";
import { DESK_ROLES } from "@/lib/permissions";
import { getActor, scopeOf, ticketCaps } from "@/server/access";
import { labelDataFor, labelSpecFor, listLabelTemplates } from "@/server/queries/labels";
import { getTicketDetail } from "@/server/queries/tickets";

// Reads the session / request on every load, so this segment renders per request.
export const instant = false;
export const metadata: Metadata = { title: "Print label", robots: { index: false } };

export default async function LabelPrintPage({ params, searchParams }: PageProps<"/print/label/[id]">) {
  const actor = await getActor(...DESK_ROLES);
  const { id } = await params;
  const sp = await searchParams;
  if (!/^[0-9a-f-]{36}$/i.test(id)) notFound();
  const t = await getTicketDetail(id);
  if (!t) notFound();
  if (!(await ticketCaps(actor, t)).print) notFound();

  const scope = scopeOf(actor);
  const templateId = typeof sp.template === "string" ? sp.template : null;
  const [saved, templates] = await Promise.all([labelSpecFor(t.branchId, templateId, scope), listLabelTemplates(scope)]);
  const spec = { ...saved, rotation: toRotation(sp.angle, saved.rotation) };
  const data = labelDataFor(t);
  const auto = labelCopies(spec, t.deviceType);
  const requested = Number(sp.copies);
  const copies = Number.isInteger(requested) && requested >= 1 && requested <= 6 ? requested : auto;
  const pages = layoutLabels(spec, data);
  // Positions come from the template's own sheet geometry, so print never drifts.
  const sheets = packSheets(spec, pages, copies);
  const barcode = data.jobId && spec.fields.includes("barcode") ? stretchSvg(toSVG(barcodeOptions(data.jobId))) : null;

  return (
    <div className="min-h-full bg-canvas py-8 print:bg-white print:py-0">
      <style>{LABEL_PRINT_CSS}</style>
      <LabelToolbar
        ticketId={t.id}
        jobSheetNo={t.jobSheetNo}
        auto={sp.auto === "1"}
        spec={spec}
        savedRotation={saved.rotation}
        copies={copies}
        autoCopies={auto}
        labelsPerSet={pages.length}
        canConfigure={actor.role === "manager" || actor.role === "admin"}
        templates={templates.filter((x) => x.branchId === null || x.branchId === t.branchId).map((x) => ({ id: x.id, name: x.name, size: `${x.widthMm}×${x.heightMm} mm` }))}
      />
      <div className="flex flex-col items-center gap-4 print:block">
        <LabelSheets spec={spec} sheets={sheets} barcode={barcode} />
      </div>
    </div>
  );
}
