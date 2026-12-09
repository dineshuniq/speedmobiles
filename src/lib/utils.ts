import { clsx, type ClassValue } from "clsx";
import { twMerge } from "tailwind-merge";

export function cn(...inputs: ClassValue[]) {
  return twMerge(clsx(inputs));
}

const TZ = "Asia/Kolkata";

/** Amounts are stored in paise. ₹3,800.00 */
export function formatINR(paise: number | null | undefined, opts: { decimals?: boolean } = {}) {
  if (paise == null) return "—";
  return new Intl.NumberFormat("en-IN", {
    style: "currency",
    currency: "INR",
    minimumFractionDigits: opts.decimals ? 2 : 0,
    maximumFractionDigits: opts.decimals ? 2 : 0,
  }).format(paise / 100);
}

/** "3800" / "3,800.50" → 380050 paise. Empty → null. */
export function rupeesToPaise(v: FormDataEntryValue | null | undefined): number | null {
  const s = String(v ?? "").replace(/[,₹\s]/g, "");
  if (!s) return null;
  const n = Number(s);
  return Number.isFinite(n) && n >= 0 ? Math.round(n * 100) : null;
}

export const paiseToRupeesInput = (p: number | null | undefined) => (p == null ? "" : String(p / 100));

function parts(d: Date) {
  const f = new Intl.DateTimeFormat("en-GB", {
    timeZone: TZ,
    day: "2-digit",
    month: "2-digit",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit",
    hour12: false,
  }).formatToParts(d);
  const g = (t: string) => f.find((p) => p.type === t)?.value ?? "";
  return { dd: g("day"), mm: g("month"), yyyy: g("year"), HH: g("hour"), MM: g("minute") };
}

/** "17-11-2026 11:23" — the format printed on the paper job sheet. */
export function fmtDateTime(d: Date | null | undefined) {
  if (!d) return "—";
  const p = parts(d);
  return `${p.dd}-${p.mm}-${p.yyyy} ${p.HH}:${p.MM}`;
}

export function fmtDate(d: Date | null | undefined) {
  if (!d) return "—";
  const p = parts(d);
  return `${p.dd}-${p.mm}-${p.yyyy}`;
}

/** "Tue, 18 Nov" */
export function fmtDay(d: Date | null | undefined) {
  if (!d) return "—";
  return new Intl.DateTimeFormat("en-IN", { timeZone: TZ, weekday: "short", day: "numeric", month: "short" }).format(d);
}

/** yyyy-mm-dd in IST, for <input type="date"> */
export function toDateInput(d: Date | null | undefined) {
  if (!d) return "";
  const p = parts(d);
  return `${p.yyyy}-${p.mm}-${p.dd}`;
}

/** HH:MM in IST, for <input type="time"> */
export function toTimeInput(d: Date | null | undefined) {
  if (!d) return "";
  const p = parts(d);
  return `${p.HH === "24" ? "00" : p.HH}:${p.MM}`;
}

/** <input type="date"> value → Date at 18:00 IST that day (typical pickup time). */
export function fromDateInput(v: FormDataEntryValue | null | undefined): Date | null {
  const s = String(v ?? "");
  if (!/^\d{4}-\d{2}-\d{2}$/.test(s)) return null;
  return new Date(`${s}T18:00:00+05:30`);
}

export function timeAgo(d: Date | null | undefined, now = new Date()) {
  if (!d) return "—";
  const s = Math.round((now.getTime() - d.getTime()) / 1000);
  if (s < 60) return "just now";
  const m = Math.round(s / 60);
  if (m < 60) return `${m} min ago`;
  const h = Math.round(m / 60);
  if (h < 24) return `${h} hr ago`;
  const days = Math.round(h / 24);
  if (days < 30) return `${days} day${days === 1 ? "" : "s"} ago`;
  return fmtDate(d);
}

export function daysBetween(a: Date, b = new Date()) {
  return Math.floor((b.getTime() - a.getTime()) / 86_400_000);
}

export const initials = (name: string) =>
  name
    .replace(/^(mr|mrs|ms|dr)\.?\s+/i, "")
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((w) => w[0]!.toUpperCase())
    .join("");
