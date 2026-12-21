/**
 * Job-sheet domain constants & helpers. Pure (no Node/DB imports) so it can be
 * shared by server code, client forms, the schema and scripts.
 */

/* ── Pre-repair checklist ──────────────────────────────────────────────── */

/** Mirrors the printed checklist, in printed order. */
export const PRE_REPAIR_CHECKS = [
  { key: "touch", label: "Touch" },
  { key: "face_id", label: "Face ID" },
  { key: "main_camera", label: "Main Camera" },
  { key: "front_camera", label: "Front Camera" },
  { key: "speaker", label: "Speaker" },
  { key: "mic", label: "Mic" },
  { key: "charging", label: "Charging" },
  { key: "receiver", label: "Receiver" },
] as const;

/**
 * "working" / "not_working" / "not_tested". Paper only has a tick box, but a
 * dead phone can't be tested — a third state stops "unticked" being read as
 * "customer's camera was already broken".
 */
export type CheckResult = "working" | "not_working" | "not_tested";
export type ChecklistEntry = { key: string; label: string; result: CheckResult };

export function emptyChecklist(): ChecklistEntry[] {
  return PRE_REPAIR_CHECKS.map((c) => ({ ...c, result: "not_tested" as const }));
}

/* ── Stages → customer-facing status ───────────────────────────────────── */

export type TicketStage =
  | "received"
  | "diagnosing"
  | "awaiting_approval"
  | "awaiting_parts"
  | "in_repair"
  | "quality_check"
  | "done"
  | "delivered"
  | "returned"
  | "cancelled";

export type PublicStatus = "received" | "in_process" | "awaiting_approval" | "done" | "delivered" | "returned" | "cancelled";

export const STAGE_TO_PUBLIC: Record<TicketStage, PublicStatus> = {
  received: "received",
  diagnosing: "in_process",
  awaiting_approval: "awaiting_approval",
  awaiting_parts: "in_process",
  in_repair: "in_process",
  quality_check: "in_process",
  done: "done",
  delivered: "delivered",
  returned: "returned",
  cancelled: "cancelled",
};

export const PUBLIC_STATUS_LABEL: Record<PublicStatus, string> = {
  received: "Received",
  in_process: "In Process",
  awaiting_approval: "Awaiting your approval",
  done: "Done — ready for pickup",
  delivered: "Delivered",
  returned: "Returned without repair",
  cancelled: "Cancelled",
};

export const STAGE_LABEL: Record<TicketStage, string> = {
  received: "Received",
  diagnosing: "Diagnosing",
  awaiting_approval: "Awaiting approval",
  awaiting_parts: "Awaiting parts",
  in_repair: "In repair",
  quality_check: "Quality check",
  done: "Done",
  delivered: "Delivered",
  returned: "Returned",
  cancelled: "Cancelled",
};

export const SERVICE_TYPE_LABEL = {
  carry_in: "Carry in",
  pickup: "Pickup",
  courier: "Courier",
  onsite: "On-site",
} as const;

export const CLOSED_STAGES: TicketStage[] = ["delivered", "returned", "cancelled"];
export const OPEN_STAGES: TicketStage[] = [
  "received",
  "diagnosing",
  "awaiting_approval",
  "awaiting_parts",
  "in_repair",
  "quality_check",
  "done",
];
export const ALL_STAGES: TicketStage[] = [...OPEN_STAGES, ...CLOSED_STAGES];

/**
 * Proof-gated technician workflow: from each stage, the only moves a technician may
 * make (each needs an Action & Proof log entry). "Quality check" hands the job to the
 * QA desk and locks it for the technician; only a QA approval can mark it Done.
 */
export const TECH_TRANSITIONS: Record<TicketStage, TicketStage[]> = {
  received: ["diagnosing"],
  diagnosing: ["awaiting_approval", "awaiting_parts", "in_repair"],
  awaiting_approval: ["in_repair"],
  awaiting_parts: ["in_repair"],
  in_repair: ["awaiting_parts", "quality_check"],
  quality_check: [],
  done: [],
  delivered: [],
  returned: [],
  cancelled: [],
};

/** Desk / manager / admin may set any stage except Done, which only QA approval grants. */
export const DESK_STAGES: TicketStage[] = ALL_STAGES.filter((s) => s !== "done");

/** Post-repair QA checklist: the intake checks again, plus the repair itself. */
export const QA_CHECKS = [{ key: "repair_verified", label: "Reported problem fixed" }, ...PRE_REPAIR_CHECKS, { key: "cleaned", label: "Device cleaned, screws & trays in" }] as const;

/** Cash counter notes (₹). Coins are entered as a total. */
export const CASH_NOTES = [500, 200, 100, 50, 20, 10] as const;
/** Collected totals can include older advances with no method. */
export const COLLECTED_MODE_LABEL = { upi: "UPI", cash: "Cash", unknown: "Not recorded" } as const;
export const PAYMENT_MODE_LABEL = { upi: "UPI", cash: "Cash" } as const;

/** Device password / pattern are erased this many days after the job closes. */
export const CREDENTIAL_RETENTION_DAYS = 5;

export const WARRANTY_OPTIONS = [0, 1, 3, 6, 12] as const;

export const BRAND_SUGGESTIONS = ["Apple", "Samsung", "OnePlus", "Xiaomi", "Vivo", "Oppo", "Realme", "Google", "Motorola", "Nothing", "iQOO", "Poco"];
export const DEVICE_SUGGESTIONS = ["iPhone", "iPad", "MacBook", "Apple Watch", "Phone", "Tablet", "Laptop", "Watch"];

/* ── Job sheet numbers ─────────────────────────────────────────────────── */

/** "S1800002026" + 1767 → "S1800002026/1767" (as printed). */
export const formatJobSheetNo = (prefix: string, seq: number) => `${prefix}/${seq}`;

/** URL-safe form used in links and the QR: "S1800002026-1767". */
export const jobSheetToSlug = (no: string) => no.replace("/", "-");

/**
 * Job ID [LOCATION_ID]-[MM]-[YYYY]-[SEQUENCE] → "TBM-12-2026-0007".
 * Month and year are taken in IST; the sequence is zero-padded to 4 digits.
 */
export function formatJobId(locationCode: string, at: Date, seq: number) {
  const [yyyy, mm] = new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Kolkata", year: "numeric", month: "2-digit" }).format(at).split("-");
  return `${locationCode}-${mm}-${yyyy}-${String(seq).padStart(4, "0")}`;
}

/** Counter period for the Job ID sequence. */
export function jobIdPeriod(reset: "monthly" | "yearly" | "never", at: Date) {
  const ym = new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Kolkata", year: "numeric", month: "2-digit" }).format(at).slice(0, 7);
  return reset === "monthly" ? ym : reset === "yearly" ? ym.slice(0, 4) : "all";
}

/**
 * Accepts what a customer might type and returns the canonical number or null:
 *  - Job ID: "tbm-12-2026-7", "TBM 12 2026 0007"  → "TBM-12-2026-0007"
 *  - Legacy: "s1800002026/1767", "S1800002026-1767" → "S1800002026/1767"
 */
export function parseJobSheetNo(input: string): string | null {
  const s = input.trim().toUpperCase();
  const j = s.match(/^([A-Z][A-Z0-9]{1,9})\s*[-/\s]\s*(\d{1,2})\s*[-/\s]\s*(\d{4})\s*[-/\s]\s*(\d{1,7})$/);
  if (j) return `${j[1]}-${j[2].padStart(2, "0")}-${j[3]}-${j[4].padStart(4, "0")}`;
  const m = s.match(/^([A-Z0-9]{2,20})\s*[/\-\s]\s*(\d{1,7})$/);
  return m ? formatJobSheetNo(m[1], Number(m[2])) : null;
}

/** Normalize Indian mobile to 10 digits ("+91 99401-66443" → "9940166443"). */
export function normalizeMobile(input: string): string {
  // Drop only a real country code or leading 0; an extra digit stays, so it is caught as a typo.
  return input.replace(/\D/g, "").replace(/^(?:0{0,2}91|0)(?=\d{10}$)/, "");
}

/** What gets recorded when staff leave a text field blank. Buttons never wait for optional text. */
export const NO_INFO = "No information";
