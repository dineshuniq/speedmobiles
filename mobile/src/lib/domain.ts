/** Mirrors the web app's src/lib/job-sheet.ts (kept in sync by hand; tiny and stable). */
import { C } from "./theme";

export type Stage =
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

export const STAGE_LABEL: Record<Stage, string> = {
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

/** The one obvious next move from each stage (drives the big "Next" button). */
export const NEXT_STAGE: Partial<Record<Stage, Stage>> = {
  received: "diagnosing",
  diagnosing: "in_repair",
  awaiting_approval: "in_repair",
  awaiting_parts: "in_repair",
  in_repair: "quality_check",
  quality_check: "done",
  done: "delivered",
};

export const STAGE_TONE: Record<Stage, { fg: string; bg: string }> = {
  received: { fg: C.ink2, bg: "#EEEEEB" },
  diagnosing: { fg: C.info, bg: C.infoSoft },
  awaiting_approval: { fg: C.warn, bg: C.warnSoft },
  awaiting_parts: { fg: C.warn, bg: C.warnSoft },
  in_repair: { fg: C.info, bg: C.infoSoft },
  quality_check: { fg: C.info, bg: C.infoSoft },
  done: { fg: C.ok, bg: C.okSoft },
  delivered: { fg: "#FFFFFF", bg: C.ink },
  returned: { fg: C.muted, bg: "#EEEEEB" },
  cancelled: { fg: C.muted, bg: "#EEEEEB" },
};

/** Ordered workflow used for the progress rail. */
export const RAIL: Stage[] = ["received", "diagnosing", "in_repair", "quality_check", "done", "delivered"];

export const CHECKS = [
  { key: "touch", label: "Touch" },
  { key: "face_id", label: "Face ID" },
  { key: "main_camera", label: "Main cam" },
  { key: "front_camera", label: "Front cam" },
  { key: "speaker", label: "Speaker" },
  { key: "mic", label: "Mic" },
  { key: "charging", label: "Charging" },
  { key: "receiver", label: "Earpiece" },
] as const;
export type CheckResult = "working" | "not_working" | "not_tested";

export const BRANDS = ["Apple", "Samsung", "OnePlus", "Xiaomi", "Vivo", "Oppo", "Realme", "Google"];
export const DEVICES = ["iPhone", "iPad", "MacBook", "Apple Watch", "Phone", "Tablet", "Laptop"];
export const CONDITIONS = ["On condition", "Minor scratches", "Cracked back", "Dented frame", "Screen cracked"];
export const PROBLEMS = ["Screen broken", "Battery draining", "Not charging", "Speaker issue", "Water damage", "Camera issue", "Face ID", "No power", "Software issue"];
export const WARRANTY = [0, 1, 3, 6, 12];

/** Proof-gated technician moves (mirror of TECH_TRANSITIONS on the web). Done is only granted by QA. */
export const TECH_TRANSITIONS: Record<Stage, Stage[]> = {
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

/** Post-repair QA checklist: the intake checks again, plus the repair itself. */
export const QA_CHECKS = [{ key: "repair_verified", label: "Problem fixed" }, ...CHECKS, { key: "cleaned", label: "Cleaned, screws in" }] as const;

/** Cash counter notes (₹). Coins are entered as a total. */
export const CASH_NOTES = [500, 200, 100, 50, 20, 10] as const;

export const UPI_REF = /^[A-Za-z0-9]{6,35}$/;
