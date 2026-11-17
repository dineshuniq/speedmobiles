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
/** Stages a technician may move a job to. Handover/closing is Front Desk's job. */
export const TECH_STAGES: TicketStage[] = OPEN_STAGES;
export const ALL_STAGES: TicketStage[] = [...OPEN_STAGES, ...CLOSED_STAGES];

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
 * Accepts what a customer might type: "s1800002026/1767", "S1800002026-1767",
 * "S1800002026 1767". Returns canonical "S1800002026/1767" or null.
 */
export function parseJobSheetNo(input: string): string | null {
  const m = input.trim().toUpperCase().match(/^([A-Z0-9]{2,20})\s*[/\-\s]\s*(\d{1,7})$/);
  return m ? formatJobSheetNo(m[1], Number(m[2])) : null;
}

/** Normalize Indian mobile to 10 digits ("+91 99401-66443" → "9940166443"). */
export function normalizeMobile(input: string): string {
  const d = input.replace(/\D/g, "");
  return d.length > 10 ? d.slice(-10) : d;
}
