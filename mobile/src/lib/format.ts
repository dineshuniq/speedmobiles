export const inr = (paise: number | null | undefined) =>
  paise == null
    ? "—"
    : new Intl.NumberFormat("en-IN", { style: "currency", currency: "INR", maximumFractionDigits: 0 }).format(paise / 100);

export const rupeesToPaise = (s: string) => {
  const n = Number(s.replace(/[,₹\s]/g, ""));
  return s.trim() && Number.isFinite(n) ? Math.round(n * 100) : null;
};

const toDate = (d: string | Date | null | undefined) => (d ? new Date(d) : null);

export function timeAgo(d: string | Date | null | undefined) {
  const x = toDate(d);
  if (!x) return "—";
  const s = Math.round((Date.now() - x.getTime()) / 1000);
  if (s < 60) return "just now";
  const m = Math.round(s / 60);
  if (m < 60) return `${m} min ago`;
  const h = Math.round(m / 60);
  if (h < 24) return `${h} hr ago`;
  const days = Math.round(h / 24);
  return `${days} day${days === 1 ? "" : "s"} ago`;
}

export function dayLabel(d: string | Date | null | undefined) {
  const x = toDate(d);
  if (!x) return null;
  const start = (v: Date) => new Date(v.getFullYear(), v.getMonth(), v.getDate()).getTime();
  const diff = Math.round((start(x) - start(new Date())) / 86_400_000);
  if (diff === 0) return "Today";
  if (diff === 1) return "Tomorrow";
  if (diff === -1) return "Yesterday";
  return x.toLocaleDateString("en-IN", { weekday: "short", day: "numeric", month: "short" });
}

export function dateTime(d: string | Date | null | undefined) {
  const x = toDate(d);
  return x
    ? x.toLocaleString("en-IN", { day: "2-digit", month: "short", hour: "2-digit", minute: "2-digit", hour12: false })
    : "—";
}

/** yyyy-mm-dd, n days from today (local). */
export function isoDay(offsetDays: number) {
  const d = new Date();
  d.setDate(d.getDate() + offsetDays);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
}

/** "iPhone 13", "MacBook Air M1", "Samsung Galaxy S21" — Apple product names stand alone; generic types use the brand. */
export function deviceTitle(t: { brand: string; deviceType: string; model: string }) {
  const generic = ["Phone", "Tablet", "Laptop", "Watch"].includes(t.deviceType);
  return `${generic ? t.brand : t.deviceType} ${t.model}`.trim();
}

export const firstName =(name: string) => name.replace(/^(mr|mrs|ms|dr)\.?\s+/i, "").split(/\s+/)[0];

export const telUrl = (mobile: string) => `tel:+91${mobile.replace(/\D/g, "").slice(-10)}`;
export const whatsappUrl = (mobile: string, text: string) =>
  `https://wa.me/91${mobile.replace(/\D/g, "").slice(-10)}?text=${encodeURIComponent(text)}`;

/** Readable temporary password (no 0/O/1/l look-alikes). */
export function makePassword(len = 10) {
  const chars = "ABCDEFGHJKMNPQRSTUVWXYZabcdefghjkmnpqrstuvwxyz23456789";
  return Array.from({ length: len }, () => chars[Math.floor(Math.random() * chars.length)]).join("");
}

/** The shop works in IST: split an instant into its IST date (yyyy-mm-dd) and time (HH:MM). */
export function istParts(d: string | Date | null | undefined) {
  if (!d) return { ymd: "", hm: "" };
  const iso = new Date(new Date(d).getTime() + 330 * 60_000).toISOString();
  return { ymd: iso.slice(0, 10), hm: iso.slice(11, 16) };
}

/** Exact timestamp for audit trails: "08 Dec 2026, 14:05". */
export function exactTime(d: string | Date | null | undefined) {
  if (!d) return "—";
  return new Date(d).toLocaleString("en-IN", { day: "2-digit", month: "short", year: "numeric", hour: "2-digit", minute: "2-digit", hour12: false, timeZone: "Asia/Kolkata" });
}
