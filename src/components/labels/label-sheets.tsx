import { LABEL_LINE, turnedSheet, turnTransform, type LabelSheet, type LabelSpec } from "@/lib/labels";

const BLANK_BOXES = ["top-left", "top-center", "top-right", "bottom-left", "bottom-center", "bottom-right"].map((b) => `@${b} { content: ""; }`).join(" ");

/**
 * Print rules for label pages.
 *  - `size: auto` keeps the printer's own paper. A fixed size wider than it is tall makes the
 *    browser send a landscape job, which label printer drivers turn by 90°.
 *  - The empty margin boxes stop the browser adding its date / title / URL / page number,
 *    even when "Headers and footers" is ticked in the print dialog.
 */
export const LABEL_PRINT_CSS = `
  @media print {
    @page { size: auto; margin: 0; ${BLANK_BOXES} }
    html, body { display: block !important; height: auto !important; min-height: 0 !important; margin: 0 !important; background: #fff !important; }
    .label-sheet { break-after: page; break-inside: avoid; margin: 0 !important; box-shadow: none !important; outline: none !important; }
    .label-sheet:last-child { break-after: auto; }
  }
`;

/** The labels at real size, turned by the template's print angle. `barcode` is a stretchable SVG. */
export function LabelSheets({ spec, sheets, barcode }: { spec: LabelSpec; sheets: LabelSheet[]; barcode: string | null }) {
  const turned = turnedSheet(spec);
  return sheets.map((sh, i) => (
    <div
      key={i}
      className="label-sheet relative overflow-hidden bg-white text-black shadow-lift outline outline-1 outline-line"
      // A hair under the paper size, so rounding in the driver never spills onto an extra blank label.
      style={{ width: `${turned.widthMm - 0.2}mm`, height: `${turned.heightMm - 0.2}mm`, fontFamily: "Arial, Helvetica, sans-serif" }}
    >
      <div
        className="absolute top-0 left-0 origin-top-left"
        style={{ width: `${sh.widthMm}mm`, height: `${sh.heightMm}mm`, transform: turnTransform(spec.rotation, sh.widthMm, sh.heightMm, "mm") }}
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
    </div>
  ));
}

/** bwip-js options for the label barcode (same on the server and in the browser). */
export const barcodeOptions = (value: string) => ({ bcid: "code128", text: value, height: 10, scale: 2, includetext: false, paddingwidth: 0, paddingheight: 0 });

/** Make a bwip-js SVG stretch to its box (bars scale uniformly). */
export const stretchSvg = (svg: string) =>
  svg
    .replace(/<svg([^>]*?)\swidth="[^"]*"/, "<svg$1")
    .replace(/<svg([^>]*?)\sheight="[^"]*"/, "<svg$1")
    .replace("<svg", '<svg preserveAspectRatio="none" style="width:100%;height:100%;display:block"');

/**
 * Safety net for the no-clipping promise: if the printer font renders wider than the
 * layout engine estimated, shrink that block until every line fits its box.
 */
export function fitLabels(root: ParentNode = document) {
  root.querySelectorAll<HTMLElement>("[data-fit]").forEach((el) => {
    let size = parseFloat(getComputedStyle(el).fontSize);
    const lines = Array.from(el.children) as HTMLElement[];
    const tooWide = () => lines.some((l) => l.scrollWidth > el.clientWidth + 0.5);
    for (let i = 0; i < 30 && tooWide(); i++) {
      size *= 0.95;
      el.style.fontSize = `${size}px`;
    }
  });
}
