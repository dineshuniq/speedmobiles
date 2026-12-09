/**
 * Read the first sheet of an .xlsx, or a .csv, in the browser — no library.
 * An .xlsx is a zip of XML parts: we read the zip directory, inflate the parts with the
 * platform's DecompressionStream, and walk the sheet XML with DOMParser.
 * Returns rows as objects keyed by the header row (first non-empty row).
 */

export type SheetRow = Record<string, string>;

export async function parseSpreadsheet(file: File): Promise<SheetRow[]> {
  const name = file.name.toLowerCase();
  if (name.endsWith(".csv") || file.type === "text/csv") return toObjects(parseCsv(await file.text()));
  if (name.endsWith(".xlsx")) return toObjects(await parseXlsx(await file.arrayBuffer()));
  throw new Error("Choose an .xlsx or .csv file. Old .xls files: open in Excel and “Save as” .xlsx first.");
}

function toObjects(grid: string[][]): SheetRow[] {
  const rows = grid.filter((r) => r.some((c) => c.trim() !== ""));
  if (rows.length < 2) return [];
  const head = rows[0].map((h) => h.trim());
  return rows.slice(1).map((r) => Object.fromEntries(head.map((h, i) => [h || `col_${i + 1}`, (r[i] ?? "").trim()])));
}

/* ── CSV (RFC 4180: quotes, escaped quotes, newlines in quotes) ── */

export function parseCsv(text: string): string[][] {
  const src = text.replace(/^﻿/, "");
  const delim = (src.split("\n")[0].match(/;/g)?.length ?? 0) > (src.split("\n")[0].match(/,/g)?.length ?? 0) ? ";" : ",";
  const out: string[][] = [];
  let row: string[] = [];
  let cell = "";
  let q = false;
  for (let i = 0; i < src.length; i++) {
    const c = src[i];
    if (q) {
      if (c === '"' && src[i + 1] === '"') { cell += '"'; i++; }
      else if (c === '"') q = false;
      else cell += c;
    } else if (c === '"') q = true;
    else if (c === delim) { row.push(cell); cell = ""; }
    else if (c === "\n" || c === "\r") {
      if (c === "\r" && src[i + 1] === "\n") i++;
      row.push(cell); out.push(row); row = []; cell = "";
    } else cell += c;
  }
  if (cell !== "" || row.length) { row.push(cell); out.push(row); }
  return out;
}

/* ── XLSX ── */

async function unzip(buf: ArrayBuffer): Promise<Map<string, Uint8Array>> {
  const v = new DataView(buf);
  const u8 = new Uint8Array(buf);
  let eocd = -1;
  for (let i = buf.byteLength - 22; i >= Math.max(0, buf.byteLength - 65_557); i--) {
    if (v.getUint32(i, true) === 0x06054b50) { eocd = i; break; }
  }
  if (eocd < 0) throw new Error("This file isn’t a valid .xlsx.");
  const count = v.getUint16(eocd + 10, true);
  let p = v.getUint32(eocd + 16, true);
  const files = new Map<string, Uint8Array>();
  const dec = new TextDecoder();
  for (let n = 0; n < count; n++) {
    if (v.getUint32(p, true) !== 0x02014b50) break;
    const method = v.getUint16(p + 10, true);
    const size = v.getUint32(p + 20, true);
    const nameLen = v.getUint16(p + 28, true);
    const extraLen = v.getUint16(p + 30, true);
    const commentLen = v.getUint16(p + 32, true);
    const local = v.getUint32(p + 42, true);
    const name = dec.decode(u8.subarray(p + 46, p + 46 + nameLen));
    p += 46 + nameLen + extraLen + commentLen;
    if (!/^xl\/(workbook\.xml|sharedStrings\.xml|_rels\/workbook\.xml\.rels|worksheets\/[^/]+\.xml)$/.test(name)) continue;
    const start = local + 30 + v.getUint16(local + 26, true) + v.getUint16(local + 28, true);
    const raw = u8.slice(start, start + size);
    if (method === 0) files.set(name, raw);
    else if (method === 8) {
      const stream = new Blob([raw]).stream().pipeThrough(new DecompressionStream("deflate-raw"));
      files.set(name, new Uint8Array(await new Response(stream).arrayBuffer()));
    }
  }
  return files;
}

const colIndex = (ref: string) => {
  const letters = ref.replace(/\d+/g, "");
  let n = 0;
  for (const ch of letters) n = n * 26 + (ch.charCodeAt(0) - 64);
  return n - 1;
};

async function parseXlsx(buf: ArrayBuffer): Promise<string[][]> {
  const files = await unzip(buf);
  const dec = new TextDecoder();
  const xml = (path: string) => {
    const f = files.get(path);
    return f ? new DOMParser().parseFromString(dec.decode(f), "application/xml") : null;
  };
  const strings = Array.from(xml("xl/sharedStrings.xml")?.getElementsByTagName("si") ?? []).map((si) =>
    Array.from(si.getElementsByTagName("t")).map((t) => t.textContent ?? "").join(""),
  );

  // First sheet in workbook order, via the relationship file.
  let sheetPath = "xl/worksheets/sheet1.xml";
  const firstSheet = xml("xl/workbook.xml")?.getElementsByTagName("sheet")[0];
  const rid = firstSheet?.getAttribute("r:id") ?? firstSheet?.getAttributeNS("http://schemas.openxmlformats.org/officeDocument/2006/relationships", "id");
  if (rid) {
    const rel = Array.from(xml("xl/_rels/workbook.xml.rels")?.getElementsByTagName("Relationship") ?? []).find((r) => r.getAttribute("Id") === rid);
    const target = rel?.getAttribute("Target");
    if (target) sheetPath = target.startsWith("/") ? target.slice(1) : `xl/${target.replace(/^\.\//, "")}`;
  }
  const sheet = xml(sheetPath);
  if (!sheet) throw new Error("Couldn’t find a worksheet in this file.");

  const grid: string[][] = [];
  for (const row of Array.from(sheet.getElementsByTagName("row"))) {
    const out: string[] = [];
    for (const c of Array.from(row.getElementsByTagName("c"))) {
      const i = colIndex(c.getAttribute("r") ?? "A1");
      const t = c.getAttribute("t");
      const val = c.getElementsByTagName("v")[0]?.textContent ?? "";
      out[i] =
        t === "s" ? (strings[Number(val)] ?? "")
        : t === "inlineStr" ? Array.from(c.getElementsByTagName("t")).map((x) => x.textContent ?? "").join("")
        : t === "b" ? (val === "1" ? "TRUE" : "FALSE")
        : val;
    }
    grid[Number(row.getAttribute("r") ?? grid.length + 1) - 1] = Array.from(out, (x) => x ?? "");
  }
  return Array.from(grid, (r) => r ?? []);
}

/** Excel stores dates as day serials; turn one into yyyy-mm-dd (or return the input). */
export function excelDate(v: string) {
  if (!/^\d{4,5}(\.\d+)?$/.test(v)) return v;
  const d = new Date(Math.round((Number(v) - 25569) * 86_400_000));
  return Number.isNaN(d.getTime()) ? v : d.toISOString().slice(0, 10);
}
