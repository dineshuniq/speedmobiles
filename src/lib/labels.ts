/**
 * Job labels for thermal printers (built around the TSC TTP-450, 203 dpi, but any
 * TSPL printer or the browser's print dialog works).
 *
 * Pure module: the same layout feeds the HTML label page (browser print) and the
 * TSPL program (direct printing / .prn download), so both look the same.
 *
 * The layout engine never clips: it picks the largest font that fits every chosen
 * field on the label, and when even the smallest legible size does not fit it
 * carries the overflow onto continuation labels (each repeating the Job ID).
 */

export const LABEL_FIELDS = [
  { key: "jobId", label: "Job ID" },
  { key: "barcode", label: "Barcode" },
  { key: "company", label: "Company name" },
  { key: "client", label: "Client name" },
  { key: "mobile", label: "Client mobile" },
  { key: "device", label: "Device" },
  { key: "serial", label: "IMEI / serial" },
  { key: "problem", label: "Reported issue" },
  { key: "expected", label: "Expected delivery" },
  { key: "received", label: "Received on" },
  { key: "technician", label: "Technician" },
  { key: "branch", label: "Branch" },
] as const;
export type LabelField = (typeof LABEL_FIELDS)[number]["key"];
export const LABEL_FIELD_KEYS = LABEL_FIELDS.map((f) => f.key) as LabelField[];
const FIELD_LABEL = Object.fromEntries(LABEL_FIELDS.map((f) => [f.key, f.label])) as Record<LabelField, string>;

export const LABEL_PRESETS = [
  { key: "50x25", label: "50 × 25 mm", widthMm: 50, heightMm: 25 },
  { key: "50x38", label: "50 × 38 mm", widthMm: 50, heightMm: 38 },
  { key: "75x50", label: "75 × 50 mm", widthMm: 75, heightMm: 50 },
  { key: "100x50", label: "100 × 50 mm", widthMm: 100, heightMm: 50 },
  { key: "100x150", label: "100 × 150 mm (shipping)", widthMm: 100, heightMm: 150 },
] as const;

export type LabelSpec = {
  name: string;
  widthMm: number;
  heightMm: number;
  gapMm: number;
  dpi: number;
  fields: string[];
  /** auto: one label, more only when content overflows (and 2 for laptops); fixed: always `copies`. */
  multiLabel: "auto" | "fixed";
  copies: number;
  /** Sheet geometry: labels side by side (Left/Right) and stacked (Top/Bottom) on one physical sheet. */
  labelsAcross: number;
  labelsDown: number;
  /** Space between labels on a sheet. gapMm is the gap between sheets on the roll. */
  colGapMm: number;
  rowGapMm: number;
  /** Clockwise turn of the whole sheet when printing, for printers that feed or rotate the other way. */
  rotation: LabelRotation;
};

export const LABEL_ROTATIONS = [0, 90, 180, 270] as const;
export type LabelRotation = (typeof LABEL_ROTATIONS)[number];
/** A valid angle, or `fallback` for anything else. */
export const toRotation = (v: unknown, fallback: LabelRotation = 0): LabelRotation => LABEL_ROTATIONS.find((r) => String(r) === String(v)) ?? fallback;

/** Widest sheet a TSC TTP-450 class printer takes (print width 104 mm, media up to ~118 mm). */
export const MAX_SHEET_WIDTH_MM = 118;

export const SHEET_LAYOUTS = [
  { key: "1x1", label: "One label", across: 1, down: 1 },
  { key: "2x1", label: "2 side by side", across: 2, down: 1 },
  { key: "3x1", label: "3 side by side", across: 3, down: 1 },
  { key: "1x2", label: "2 stacked", across: 1, down: 2 },
  { key: "2x2", label: "2 × 2", across: 2, down: 2 },
] as const;

export const DEFAULT_LABEL: LabelSpec = {
  name: "Standard 50 × 25",
  widthMm: 50,
  heightMm: 25,
  gapMm: 2,
  dpi: 203,
  fields: ["jobId", "barcode", "client", "device", "expected"],
  multiLabel: "auto",
  copies: 1,
  labelsAcross: 1,
  labelsDown: 1,
  colGapMm: 2,
  rowGapMm: 2,
  rotation: 0,
};

/** Laptops (device + charger) get two labels when the template is in auto mode. */
export const MULTI_LABEL_DEVICES = ["laptop", "macbook", "notebook"];

export type LabelData = Partial<Record<LabelField, string | null | undefined>>;

// ---------------------------------------------------------------------------
// Layout engine
// ---------------------------------------------------------------------------

export type LabelText = { kind: "text"; x: number; y: number; w: number; fontMm: number; bold: boolean; lines: string[] };
export type LabelBarcode = { kind: "barcode"; x: number; y: number; w: number; h: number; value: string };
export type LabelElement = LabelText | LabelBarcode;
export type LabelPage = { index: number; of: number; elements: LabelElement[] };

/** Edge margin scales with the label: 1.5 mm on a 50 × 25, less on tiny labels, never under 0.8 mm. */
const marginFor = (spec: Pick<LabelSpec, "widthMm" | "heightMm">) => Math.min(2, Math.max(0.8, Math.min(spec.widthMm, spec.heightMm) * 0.06));
/** Largest font scales with label height so short labels don't get one giant line. */
const maxFontFor = (spec: Pick<LabelSpec, "heightMm">) => Math.min(MAX_FONT, Math.max(MIN_FONT, spec.heightMm * 0.28));
/** Line height factor (shared with the HTML renderer). */
export const LABEL_LINE = 1.18;
const LINE = LABEL_LINE;
const CHAR = 0.6; //  average glyph width / font size (Arial-ish, mixed case + digits; errs wide)
const MIN_FONT = 1.9; // mm ≈ 5.4 pt: smallest still readable on 203 dpi
const MAX_FONT = 7; // mm
const HEAD_SCALE = 1.45; // Job ID is bigger than the other rows
const MAX_ROW_LINES = 3;

type Row = { key: LabelField; text: string; bold: boolean; head: boolean };

/** Greedy word wrap with hard breaks for long tokens (IMEIs, codes). */
export function wrapText(text: string, maxChars: number): string[] {
  const max = Math.max(1, maxChars);
  const words = text.replace(/\s+/g, " ").trim().split(" ");
  const lines: string[] = [];
  let cur = "";
  for (let w of words) {
    while (w.length > max) {
      if (cur) { lines.push(cur); cur = ""; }
      lines.push(w.slice(0, max));
      w = w.slice(max);
    }
    if (!w) continue;
    if (!cur) cur = w;
    else if (cur.length + 1 + w.length <= max) cur += " " + w;
    else { lines.push(cur); cur = w; }
  }
  if (cur) lines.push(cur);
  return lines.length ? lines : [""];
}

const charsFor = (widthMm: number, fontMm: number) => Math.floor(widthMm / (fontMm * CHAR));

function buildRows(spec: LabelSpec, data: LabelData): Row[] {
  const rows: Row[] = [];
  for (const key of spec.fields as LabelField[]) {
    if (key === "barcode") continue;
    const v = data[key]?.toString().trim();
    if (!v) continue;
    if (key === "jobId") rows.unshift({ key, text: v, bold: true, head: true });
    else if (key === "company") rows.push({ key, text: v, bold: true, head: false });
    else if (key === "client" || key === "device") rows.push({ key, text: v, bold: key === "client", head: false });
    else rows.push({ key, text: `${FIELD_LABEL[key].replace(/ \/.*$/, "")}: ${v}`, bold: false, head: false });
  }
  return rows;
}

function rowLines(r: Row, w: number, f: number) {
  const size = r.head ? f * HEAD_SCALE : f;
  const lines = wrapText(r.text, charsFor(w, size));
  return { size, lines: r.head ? lines : lines.slice(0, MAX_ROW_LINES), clipped: !r.head && lines.length > MAX_ROW_LINES };
}

/** Height (mm) the rows need at base font `f`, or Infinity when a row would be cut. */
function rowsHeight(rows: Row[], w: number, f: number) {
  let h = 0;
  for (const r of rows) {
    const { size, lines, clipped } = rowLines(r, w, f);
    if (clipped) return Infinity;
    h += lines.length * size * LINE;
  }
  return h;
}

/** Largest base font (0.1 mm steps, up to `max`) at which `rows` fit in `w × h`, or null. */
function fitFont(rows: Row[], w: number, h: number, max = MAX_FONT): number | null {
  if (!rows.length) return max;
  let lo = MIN_FONT;
  if (rowsHeight(rows, w, lo) > h) return null;
  let hi = max;
  while (hi - lo > 0.05) {
    const mid = (lo + hi) / 2;
    if (rowsHeight(rows, w, mid) <= h) lo = mid;
    else hi = mid;
  }
  return Math.floor(lo * 10) / 10;
}

function barcodeHeight(spec: LabelSpec) {
  return Math.min(14, Math.max(4, (spec.heightMm - 2 * marginFor(spec)) * 0.3));
}

function placeRows(rows: Row[], x: number, y: number, w: number, f: number): LabelText[] {
  const out: LabelText[] = [];
  let cy = y;
  for (const r of rows) {
    const { size, lines } = rowLines(r, w, f);
    out.push({ kind: "text", x, y: cy, w, fontMm: size, bold: r.bold, lines });
    cy += lines.length * size * LINE;
  }
  return out;
}

/** How many physical copies of the label set to print. */
export function labelCopies(spec: LabelSpec, deviceType?: string | null) {
  if (spec.multiLabel === "fixed") return Math.min(6, Math.max(1, spec.copies));
  const t = (deviceType ?? "").toLowerCase();
  return MULTI_LABEL_DEVICES.some((d) => t.includes(d)) ? 2 : 1;
}

/**
 * Lay out one job onto as many labels as it needs (without copies).
 * Label 1 carries the barcode; continuation labels repeat the Job ID heading.
 */
export function layoutLabels(spec: LabelSpec, data: LabelData): LabelPage[] {
  const MARGIN = marginFor(spec);
  const maxFont = maxFontFor(spec);
  const w = spec.widthMm - 2 * MARGIN;
  const inner = spec.heightMm - 2 * MARGIN;
  const wantBarcode = spec.fields.includes("barcode") && !!data.jobId;
  const bh = wantBarcode ? barcodeHeight(spec) : 0;
  const all = buildRows(spec, data);
  const head = all.find((r) => r.head);
  const body = all.filter((r) => !r.head);

  const pages: LabelElement[][] = [];
  let queue = body;
  let first = true;
  while (first || queue.length) {
    const top = first && wantBarcode ? bh + 0.8 : 0;
    const avail = inner - top;
    // take as many rows as still fit at the minimum size
    let take = queue.length;
    const withHead = (n: number) => (head ? [head, ...queue.slice(0, n)] : queue.slice(0, n));
    while (take > 0 && fitFont(withHead(take), w, avail, maxFont) === null) take--;
    if (take === 0 && queue.length && !first) take = 1; // never loop forever: force one row (it is wrapped to 3 lines max)
    const rows = withHead(take);
    const f = fitFont(rows, w, avail, maxFont) ?? MIN_FONT;
    const els: LabelElement[] = [];
    if (first && wantBarcode) els.push({ kind: "barcode", x: MARGIN, y: MARGIN, w, h: bh, value: data.jobId! });
    // centre the text block vertically in what is left
    const used = Number.isFinite(rowsHeight(rows, w, f)) ? rowsHeight(rows, w, f) : avail;
    const y0 = MARGIN + top + Math.max(0, (avail - used) / 2);
    els.push(...placeRows(rows, MARGIN, y0, w, f));
    pages.push(els);
    queue = queue.slice(take);
    first = false;
    if (pages.length >= 6) break; // hard stop: a label set never runs past six
  }
  return pages.map((elements, i) => ({ index: i + 1, of: pages.length, elements }));
}

// ---------------------------------------------------------------------------
// Sheets: several labels per physical sheet (side by side and/or stacked)
// ---------------------------------------------------------------------------

/** One physical sheet: the label grid plus the gaps between labels. */
export function sheetSize(spec: LabelSpec) {
  return {
    widthMm: spec.labelsAcross * spec.widthMm + (spec.labelsAcross - 1) * spec.colGapMm,
    heightMm: spec.labelsDown * spec.heightMm + (spec.labelsDown - 1) * spec.rowGapMm,
  };
}

/** Sheet size after the print angle: a quarter turn swaps width and height. */
export function turnedSheet(spec: LabelSpec) {
  const { widthMm, heightMm } = sheetSize(spec);
  return spec.rotation % 180 ? { widthMm: heightMm, heightMm: widthMm } : { widthMm, heightMm };
}

/** CSS transform (origin top left) that turns a w × h box and keeps it at the top left of the turned sheet. */
export function turnTransform(rotation: LabelRotation, w: number, h: number, unit: "mm" | "px") {
  if (rotation === 0) return undefined;
  const [x, y] = rotation === 90 ? [h, 0] : rotation === 180 ? [w, h] : [0, w];
  return `translate(${x}${unit}, ${y}${unit}) rotate(${rotation}deg)`;
}

export type SheetSlot = { x: number; y: number; page: LabelPage; copy: number };
export type LabelSheet = { widthMm: number; heightMm: number; slots: SheetSlot[] };

/**
 * Put every label (all pages × copies) onto sheets, left→right then top→bottom.
 * Positions come straight from the template's sheet dimensions, so nothing drifts;
 * unused slots on the last sheet stay blank.
 */
export function packSheets(spec: LabelSpec, pages: LabelPage[], copies: number): LabelSheet[] {
  const { widthMm, heightMm } = sheetSize(spec);
  const per = spec.labelsAcross * spec.labelsDown;
  const all: { page: LabelPage; copy: number }[] = [];
  for (let c = 1; c <= copies; c++) for (const page of pages) all.push({ page, copy: c });
  const sheets: LabelSheet[] = [];
  all.forEach((l, i) => {
    const n = i % per;
    if (n === 0) sheets.push({ widthMm, heightMm, slots: [] });
    const col = n % spec.labelsAcross;
    const row = Math.floor(n / spec.labelsAcross);
    sheets[sheets.length - 1].slots.push({ ...l, x: col * (spec.widthMm + spec.colGapMm), y: row * (spec.heightMm + spec.rowGapMm) });
  });
  return sheets;
}

// ---------------------------------------------------------------------------
// TSPL (TSC printers)
// ---------------------------------------------------------------------------

const dots = (mm: number, dpi: number) => Math.round((mm * dpi) / 25.4);
/** TSPL strings: ASCII only, double quotes escaped as \["]. */
const tsplStr = (s: string) =>
  s.replace(/₹/g, "Rs.").normalize("NFKD").replace(/[^\x20-\x7e]/g, "").replace(/"/g, '\\["]');

/**
 * A complete TSPL program printing `copies` sets of the job's labels.
 * Send it raw to the printer (Windows: copy /b file.prn \\host\TSC; or a raw socket on port 9100).
 */
export function toTspl(spec: LabelSpec, data: LabelData, copies = 1): string {
  const pages = layoutLabels(spec, data);
  const sheets = packSheets(spec, pages, Math.min(6, Math.max(1, copies)));
  const sheet = sheetSize(spec);
  const turned = turnedSheet(spec);
  const r = spec.rotation;
  const d = (mm: number) => dots(mm, spec.dpi);
  /** "x,y" in dots on the turned sheet. TSPL turns text and barcodes clockwise about this point. */
  const at = (x: number, y: number) =>
    r === 90 ? `${d(sheet.heightMm) - y},${x}` : r === 180 ? `${d(sheet.widthMm) - x},${d(sheet.heightMm) - y}` : r === 270 ? `${y},${d(sheet.widthMm) - x}` : `${x},${y}`;
  const out = [
    `SIZE ${turned.widthMm} mm, ${turned.heightMm} mm`,
    `GAP ${spec.gapMm} mm, 0 mm`,
    "DIRECTION 1,0",
    "REFERENCE 0,0",
    "OFFSET 0 mm",
    "SET TEAR ON",
    "CODEPAGE 1252",
  ];
  for (const sh of sheets) {
    out.push("CLS");
    for (const slot of sh.slots) {
      for (const el of slot.page.elements) {
        const x0 = el.x + slot.x;
        const y0 = el.y + slot.y;
        if (el.kind === "barcode") {
          const modules = 11 * el.value.length + 35; // code128 B, quiet zones excluded
          const narrow = Math.max(1, Math.floor(d(el.w) / modules));
          const x = d(x0) + Math.max(0, Math.floor((d(el.w) - modules * narrow) / 2));
          out.push(`BARCODE ${at(x, d(y0))},"128",${d(el.h)},0,${r},${narrow},${narrow},"${tsplStr(el.value)}"`);
        } else {
          // Font "0" is the scalable font; its size arguments are in points.
          const pt = Math.max(5, Math.round((el.fontMm * 72) / 25.4));
          el.lines.forEach((line, i) => {
            const y = d(y0 + i * el.fontMm * LINE);
            out.push(`TEXT ${at(d(x0), y)},"0",${r},${pt},${pt},"${tsplStr(line)}"`);
            if (el.bold) out.push(`TEXT ${at(d(x0) + 1, y)},"0",${r},${pt},${pt},"${tsplStr(line)}"`); // faux bold
          });
        }
      }
      if (slot.page.of > 1) {
        const pt = 5;
        out.push(`TEXT ${at(d(slot.x + spec.widthMm - 5), d(slot.y + spec.heightMm - 2.4))},"0",${r},${pt},${pt},"${slot.page.index}/${slot.page.of}"`);
      }
    }
    out.push("PRINT 1,1");
  }
  return out.join("\r\n") + "\r\n";
}

/** Validate a template coming from a form or API. */
export function cleanSpec(s: Partial<LabelSpec>): LabelSpec {
  const n = (v: unknown, lo: number, hi: number, dflt: number) => {
    const x = Number(v);
    return Number.isFinite(x) ? Math.min(hi, Math.max(lo, x)) : dflt;
  };
  const fields = (s.fields ?? DEFAULT_LABEL.fields).filter((f): f is LabelField => LABEL_FIELD_KEYS.includes(f as LabelField));
  return {
    name: (s.name ?? DEFAULT_LABEL.name).trim().slice(0, 60) || DEFAULT_LABEL.name,
    widthMm: n(s.widthMm, 10, 120, DEFAULT_LABEL.widthMm),
    heightMm: n(s.heightMm, 10, 300, DEFAULT_LABEL.heightMm),
    gapMm: n(s.gapMm, 0, 10, DEFAULT_LABEL.gapMm),
    dpi: [203, 300].includes(Number(s.dpi)) ? Number(s.dpi) : 203,
    fields: fields.length ? fields : DEFAULT_LABEL.fields,
    multiLabel: s.multiLabel === "fixed" ? "fixed" : "auto",
    copies: Math.round(n(s.copies, 1, 6, 1)),
    rotation: toRotation(s.rotation),
    ...fitGrid({
      widthMm: n(s.widthMm, 10, 120, DEFAULT_LABEL.widthMm),
      labelsAcross: Math.round(n(s.labelsAcross, 1, 4, 1)),
      labelsDown: Math.round(n(s.labelsDown, 1, 6, 1)),
      colGapMm: n(s.colGapMm, 0, 10, DEFAULT_LABEL.colGapMm),
      rowGapMm: n(s.rowGapMm, 0, 10, DEFAULT_LABEL.rowGapMm),
    }),
  };
}

/** Fewer labels across when the row would be wider than the printer takes. */
function fitGrid(g: { widthMm: number; labelsAcross: number; labelsDown: number; colGapMm: number; rowGapMm: number }) {
  let across = g.labelsAcross;
  while (across > 1 && across * g.widthMm + (across - 1) * g.colGapMm > MAX_SHEET_WIDTH_MM) across--;
  return { labelsAcross: across, labelsDown: g.labelsDown, colGapMm: g.colGapMm, rowGapMm: g.rowGapMm };
}
