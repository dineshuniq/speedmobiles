"use client";

import { CheckCircle2, Download, FileSpreadsheet, TriangleAlert } from "lucide-react";
import Link from "next/link";
import { useState, useTransition } from "react";
import { Button } from "@/components/ui/button";
import { Select } from "@/components/ui/form";
import { IMPORT_COLUMNS } from "@/lib/inventory";
import { excelDate, parseSpreadsheet, type SheetRow } from "@/lib/sheet-parse";
import { cn } from "@/lib/utils";
import { importInventory } from "@/server/actions/inventory";
import type { ImportResult } from "@/server/services/inventory";

const EXAMPLE = [
  ["Battery", "Apple", "iPhone", "13", "iPhone 13 battery", "OEM", "BAT-IP13", "Drawer B1", "1450", "2600", "2", "5", "B-2612-01", "", "Mobile Parts Co.", "2026-12-01", "6", ""],
  ["Display", "Samsung", "Phone", "Galaxy A54", "Galaxy A54 display", "Original", "DSP-A54", "Drawer A2", "5200", "7800", "1", "2", "B-2612-02", "SM-A54-0001;SM-A54-0002", "Samsung Service", "2026-12-03", "3", ""],
];

function templateHref() {
  const esc = (s: string) => (/[",\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s);
  const csv = [IMPORT_COLUMNS.join(","), ...EXAMPLE.map((r) => r.map(esc).join(","))].join("\r\n");
  return `data:text/csv;charset=utf-8,${encodeURIComponent("\uFEFF" + csv)}`;
}

export function ImportForm({ branches, defaultBranchId }: { branches: { id: string; name: string }[]; defaultBranchId: string | null }) {
  const [rows, setRows] = useState<SheetRow[]>([]);
  const [file, setFile] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [branchId, setBranchId] = useState(defaultBranchId ?? branches[0]?.id ?? "");
  const [result, setResult] = useState<ImportResult | null>(null);
  const [pending, start] = useTransition();
  const headers = rows.length ? Object.keys(rows[0]) : [];

  const onFile = async (f: File | undefined) => {
    setResult(null);
    setError(null);
    setRows([]);
    if (!f) return;
    setFile(f.name);
    try {
      const parsed = await parseSpreadsheet(f);
      if (!parsed.length) throw new Error("No rows found below the header row.");
      if (parsed.length > 2000) throw new Error("Up to 2,000 rows per import — split the file.");
      // Excel stores dates as numbers.
      setRows(parsed.map((r) => Object.fromEntries(Object.entries(r).map(([k, v]) => [k, /purchase/i.test(k) ? excelDate(v) : v]))));
    } catch (e) {
      setError(e instanceof Error ? e.message : "Couldn’t read that file.");
    }
  };

  return (
    <div className="flex flex-col gap-6">
      <div className="flex flex-wrap items-center gap-3">
        <label className="inline-flex h-11 cursor-pointer items-center gap-2 rounded-full bg-ink px-5 text-[14px] font-medium text-white hover:bg-black">
          <FileSpreadsheet className="size-4" /> {file ? "Choose another file" : "Choose .xlsx or .csv"}
          <input type="file" accept=".xlsx,.csv,text/csv,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet" className="sr-only" onChange={(e) => onFile(e.target.files?.[0])} />
        </label>
        <a href={templateHref()} download="inventory-template.csv" className="inline-flex items-center gap-1.5 text-[13px] font-medium text-ink-2 hover:text-ink">
          <Download className="size-4" /> Download template
        </a>
        {branches.length > 1 && (
          <label className="ml-auto flex items-center gap-2 text-[13px]">
            <span className="text-muted">Rows without a branch go to</span>
            <Select value={branchId} onChange={(e) => setBranchId(e.target.value)} className="h-9 w-48">
              {branches.map((b) => (
                <option key={b.id} value={b.id}>{b.name}</option>
              ))}
            </Select>
          </label>
        )}
      </div>

      <p className="text-[13px] text-muted">
        Columns: <span className="font-mono text-[12px]">{IMPORT_COLUMNS.join(", ")}</span>. Every row needs a category, name and — when quantity is above 0 — a
        batch number. Product codes are optional (separate with “;”); missing ones are generated. The whole file is checked first; nothing is saved if any row is wrong.
      </p>

      {error && <p className="rounded-xl bg-bad-soft px-4 py-3 text-[13px] text-bad">{error}</p>}

      {rows.length > 0 && !result?.ok && (
        <div className="overflow-hidden rounded-2xl border border-line">
          <div className="flex items-center justify-between gap-3 bg-canvas px-4 py-2.5 text-[13px]">
            <span>
              <span className="font-medium">{file}</span> · {rows.length} row{rows.length === 1 ? "" : "s"}
              {rows.length > 15 ? " · first 15 shown" : ""}
            </span>
            <Button
              size="sm"
              disabled={pending || !branchId}
              onClick={() => start(async () => setResult(await importInventory(rows, branchId || null)))}
            >
              {pending ? "Importing…" : `Import ${rows.length} row${rows.length === 1 ? "" : "s"}`}
            </Button>
          </div>
          <div className="max-h-96 overflow-auto">
            <table className="w-full text-[12px]">
              <thead className="sticky top-0 bg-surface text-left text-muted">
                <tr>
                  <th className="px-3 py-2 font-medium">#</th>
                  {headers.map((h) => (
                    <th key={h} className="whitespace-nowrap px-3 py-2 font-medium">{h}</th>
                  ))}
                </tr>
              </thead>
              <tbody className="divide-y divide-line">
                {rows.slice(0, 15).map((r, i) => {
                  const bad = result?.errors.find((e) => e.row === i + 2);
                  return (
                    <tr key={i} className={cn(bad && "bg-bad-soft")}>
                      <td className="px-3 py-1.5 text-muted">{i + 2}</td>
                      {headers.map((h) => (
                        <td key={h} className="max-w-48 truncate whitespace-nowrap px-3 py-1.5">{r[h]}</td>
                      ))}
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {result && (
        <div className={cn("rounded-2xl px-5 py-4 text-[14px]", result.ok ? "bg-ok-soft text-ok" : "bg-bad-soft text-bad")}>
          <p className="flex items-center gap-2 font-medium">
            {result.ok ? <CheckCircle2 className="size-4" /> : <TriangleAlert className="size-4" />}
            {result.message}
          </p>
          {result.ok && (
            <p className="mt-1 text-[13px]">
              {result.created} new item{result.created === 1 ? "" : "s"}, {result.updated} updated, {result.units} unit{result.units === 1 ? "" : "s"} received.{" "}
              <Link href="/manage/inventory" className="underline">Back to inventory</Link>
            </p>
          )}
          {result.errors.length > 0 && (
            <ul className="mt-2 list-disc pl-5 text-[13px]">
              {result.errors.slice(0, 30).map((e, i) => (
                <li key={i}>Row {e.row}: {e.message}</li>
              ))}
              {result.errors.length > 30 && <li>…and {result.errors.length - 30} more</li>}
            </ul>
          )}
        </div>
      )}
    </div>
  );
}
