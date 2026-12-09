import { connection } from "next/server";
import { getSession } from "@/lib/auth";
import { resolvePeriod } from "@/lib/period";
import { listFinanceJobs } from "@/server/queries/finance";

/** CSV of delivered jobs for the chosen filters (opens in Excel / Sheets). */
export async function GET(req: Request) {
  await connection();
  const session = await getSession();
  if (!session || session.user.role !== "admin" || session.user.banned) return new Response("Forbidden", { status: 403 });
  const sp = new URL(req.url).searchParams;
  const period = resolvePeriod(sp.get("period"), sp.get("from"), sp.get("to"));
  const rows = await listFinanceJobs({ period, branchIds: sp.get("branch")?.split(",").filter((id) => /^[0-9a-f-]{36}$/i.test(id)) ?? null, technicianId: sp.get("tech"), q: sp.get("q") ?? "" }, 10_000);

  const rupees = (p: number) => (p / 100).toFixed(2);
  const cell = (v: unknown) => {
    const s = v == null ? "" : String(v);
    // Quote everything; neutralise spreadsheet formula injection (=, +, -, @ at the start).
    return `"${(/^[=+\-@]/.test(s) ? `'${s}` : s).replace(/"/g, '""')}"`;
  };
  const header = ["Job sheet", "Invoice", "Delivered", "Received", "Customer", "Mobile", "Device", "Branch", "Specialist", "Billed (INR)", "Advance (INR)", "Parts cost (INR)", "Margin (INR)"];
  const lines = rows.map((r) =>
    [
      r.jobSheetNo,
      r.invoiceNo,
      r.deliveredAt?.toISOString().slice(0, 10),
      r.receivedAt.toISOString().slice(0, 10),
      r.customerName,
      r.customerMobile,
      r.device,
      r.branchName,
      r.techName,
      rupees(r.amount),
      rupees(r.advance),
      rupees(r.partsCost),
      rupees(r.amount - r.partsCost),
    ]
      .map(cell)
      .join(","),
  );
  const csv = "﻿" + [header.map(cell).join(","), ...lines].join("\r\n");
  return new Response(csv, {
    headers: {
      "Content-Type": "text/csv; charset=utf-8",
      "Content-Disposition": `attachment; filename="speed-mobiles-finance-${period.fromYmd}-to-${period.toYmd}.csv"`,
      "Cache-Control": "no-store",
    },
  });
}
