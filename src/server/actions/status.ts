"use server";

import { eq } from "drizzle-orm";
import { redirect } from "next/navigation";
import { db } from "@/db";
import { customers, tickets } from "@/db/schema";
import { jobSheetToSlug, normalizeMobile, parseJobSheetNo } from "@/lib/job-sheet";
import { clientIp, hashIp, rateLimit } from "@/lib/request";

export type LookupState = { message?: string; fields?: { no: string; last4: string } } | null;

const GENERIC_FAIL = "We couldn't find a job sheet matching those details. Please check the number printed on your receipt.";

/** Manual lookup: job sheet number + last 4 digits of the registered mobile. */
export async function lookupJobSheet(_prev: LookupState, form: FormData): Promise<LookupState> {
  const rawNo = String(form.get("no") ?? "");
  const last4 = normalizeMobile(String(form.get("last4") ?? ""));
  const fields = { no: rawNo, last4 };

  const jobSheetNo = parseJobSheetNo(rawNo);
  if (!jobSheetNo) return { fields, message: "Enter the job sheet number as printed, e.g. S1800002026/1767." };
  if (!/^\d{4}$/.test(last4)) return { fields, message: "Enter the last 4 digits of the mobile number you gave us." };

  const ipKey = hashIp(await clientIp());
  if (!rateLimit(`lookup:${ipKey}`, 10, 15 * 60_000).ok) {
    return { fields, message: "Too many attempts. Please wait a few minutes, or call the branch." };
  }

  const [row] = await db
    .select({ statusKey: tickets.statusKey, mobile: customers.mobile, altMobile: customers.altMobile })
    .from(tickets)
    .innerJoin(customers, eq(customers.id, tickets.customerId))
    .where(eq(tickets.jobSheetNo, jobSheetNo))
    .limit(1);

  const matches = row && (row.mobile.endsWith(last4) || row.altMobile?.endsWith(last4));
  if (!matches) return { fields, message: GENERIC_FAIL };

  redirect(`/status/${jobSheetToSlug(jobSheetNo)}?k=${row.statusKey}&src=manual`);
}
