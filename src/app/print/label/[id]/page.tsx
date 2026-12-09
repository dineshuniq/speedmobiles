import type { Metadata } from "next";
import { toSVG } from "bwip-js/node";
import { notFound } from "next/navigation";
import { LabelToolbar } from "@/components/desk/label-toolbar";
import { labelCopies, layoutLabels, LABEL_LINE, packSheets, sheetSize } from "@/lib/labels";
import { DESK_ROLES } from "@/lib/permissions";
import { getActor, scopeOf, ticketCaps } from "@/server/access";
import { labelDataFor, labelSpecFor, listLabelTemplates } from "@/server/queries/labels";
import { getTicketDetail } from "@/server/queries/tickets";

// Reads the session / request on every load, so this segment renders per request.
export const instant = false;
export const metadata: Metadata = { title: "Print label", robots: { index: false } };

/** Code 128 as a bare SVG that stretches to its box (bars scale uniformly). */
function barcodeSvg(value: string) {
  return toSVG({ bcid: "code128", text: value, height: 10, scale: 2, includetext: false, paddingwidth: 0, paddingheight: 0 })
    .replace(/<svg([^>]*?)\swidth="[^"]*"/, "<svg$1")
    .replace(/<svg([^>]*?)\sheight="[^"]*"/, "<svg$1")
    .replace("<svg", '<svg preserveAspectRatio="none" style="width:100%;height:100%;display:block"');
}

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
  const [spec, templates] = await Promise.all([labelSpecFor(t.branchId, templateId, scope), listLabelTemplates(scope)]);
  const data = labelDataFor(t);
  const auto = labelCopies(spec, t.deviceType);
  const requested = Number(sp.copies);
  const copies = Number.isInteger(requested) && requested >= 1 && requested <= 6 ? requested : auto;
  const pages = layoutLabels(spec, data);
  // Positions come from the template's own sheet geometry, so print never drifts.
  const sheets = packSheets(spec, pages, copies);
  const sheet = sheetSize(spec);
  const barcode = data.jobId && spec.fields.includes("barcode") ? barcodeSvg(data.jobId) : null;

  return (
    <div className="min-h-full bg-canvas py-8 print:bg-white print:py-0">
      <style>{`
        @page label { size: ${sheet.widthMm}mm ${sheet.heightMm}mm; margin: 0; }
        @media print {
          @page { size: ${sheet.widthMm}mm ${sheet.heightMm}mm; margin: 0; }
          html, body { background: #fff !important; }
          .label-sheet { page: label; break-after: page; margin: 0 !important; box-shadow: none !important; outline: none !important; }
          .label-sheet:last-child { break-after: auto; }
        }
      `}</style>
      <LabelToolbar
        ticketId={t.id}
        jobSheetNo={t.jobSheetNo}
        auto={sp.auto === "1"}
        spec={spec}
        copies={copies}
        autoCopies={auto}
        labelsPerSet={pages.length}
        canConfigure={actor.role === "manager" || actor.role === "admin"}
        templates={templates.filter((x) => x.branchId === null || x.branchId === t.branchId).map((x) => ({ id: x.id, name: x.name, size: `${x.widthMm}×${x.heightMm} mm` }))}
      />
      <div className="flex flex-col items-center gap-4 print:block">
        {sheets.map((sh, i) => (
          <div
            key={i}
            className="label-sheet relative overflow-hidden bg-white text-black shadow-lift outline outline-1 outline-line"
            style={{ width: `${sh.widthMm}mm`, height: `${sh.heightMm}mm`, fontFamily: "Arial, Helvetica, sans-serif" }}
          >
            {sh.slots.map((slot, k) => (
              <div key={k} className="absolute overflow-hidden" style={{ left: `${slot.x}mm`, top: `${slot.y}mm`, width: `${spec.widthMm}mm`, height: `${spec.heightMm}mm` }}>
                {slot.page.elements.map((el, j) =>
                  el.kind === "barcode" ? (
                    barcode && (
                      <div
                        key={j}
                        className="absolute"
                        style={{ left: `${el.x}mm`, top: `${el.y}mm`, width: `${el.w}mm`, height: `${el.h}mm` }}
                        dangerouslySetInnerHTML={{ __html: barcode }}
                      />
                    )
                  ) : (
                    <div
                      key={j}
                      data-fit
                      className="absolute"
                      style={{ left: `${el.x}mm`, top: `${el.y}mm`, width: `${el.w}mm`, fontSize: `${el.fontMm}mm`, lineHeight: LABEL_LINE, fontWeight: el.bold ? 700 : 400 }}
                    >
                      {el.lines.map((line, n) => (
                        <div key={n} className="overflow-visible whitespace-nowrap">
                          {line}
                        </div>
                      ))}
                    </div>
                  ),
                )}
                {slot.page.of > 1 && (
                  <span className="absolute right-[1mm] bottom-[0.6mm] text-[1.8mm] leading-none">
                    {slot.page.index}/{slot.page.of}
                  </span>
                )}
              </div>
            ))}
          </div>
        ))}
      </div>
    </div>
  );
}
