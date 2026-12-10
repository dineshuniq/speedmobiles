"use client";

import { Printer } from "lucide-react";
import { useEffect, useMemo, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { Button } from "@/components/ui/button";
import { layoutLabels, packSheets, type LabelData, type LabelSpec } from "@/lib/labels";
import { barcodeOptions, fitLabels, LABEL_PRINT_CSS, LabelSheets, stretchSvg } from "./label-sheets";

/** Prints one set of the sample label with the settings on screen, saved or not. */
export function TestPrintButton({ spec, data }: { spec: LabelSpec; data: LabelData }) {
  const sheets = useMemo(() => packSheets(spec, layoutLabels(spec, data), 1), [spec, data]);
  const [barcode, setBarcode] = useState<string | null>(null); // set while printing
  const [failed, setFailed] = useState(false);
  const root = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (barcode === null) return;
    if (root.current) fitLabels(root.current);
    const done = () => setBarcode(null);
    window.addEventListener("afterprint", done);
    const t = setTimeout(() => window.print(), 100);
    return () => {
      clearTimeout(t);
      window.removeEventListener("afterprint", done);
    };
  }, [barcode]);

  const start = async () => {
    setFailed(false);
    try {
      const { toSVG } = await import("bwip-js/browser");
      setBarcode(stretchSvg(toSVG(barcodeOptions(data.jobId ?? "TEST"))));
    } catch {
      setFailed(true);
    }
  };

  return (
    <>
      <Button type="button" size="sm" onClick={start} disabled={barcode !== null}>
        <Printer className="size-4" /> Print test label
      </Button>
      {failed && <p className="text-[12px] text-bad">Could not prepare the test label. Check the connection and try again.</p>}
      {barcode !== null &&
        createPortal(
          <div ref={root} data-label-print aria-hidden className="fixed top-0 left-[-10000px] print:static">
            <style>{`${LABEL_PRINT_CSS} @media print { body > :not([data-label-print]) { display: none !important; } }`}</style>
            <div>
              <LabelSheets spec={spec} sheets={sheets} barcode={barcode} />
            </div>
          </div>,
          document.body,
        )}
    </>
  );
}
