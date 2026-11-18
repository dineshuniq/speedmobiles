/** Reporting periods in shop time (IST). Pure module: shared by server, web filters and API. */

export const PERIODS = [
  { key: "today", label: "Today" },
  { key: "7d", label: "Last 7 days" },
  { key: "month", label: "This month" },
  { key: "last_month", label: "Last month" },
  { key: "year", label: "This year" },
  { key: "custom", label: "Custom" },
] as const;
export type PeriodKey = (typeof PERIODS)[number]["key"];

const TZ = "Asia/Kolkata";
const istDay = (d: Date) => d.toLocaleDateString("en-CA", { timeZone: TZ }); // yyyy-mm-dd
const at = (ymd: string) => new Date(`${ymd}T00:00:00+05:30`);
const addDays = (ymd: string, n: number) => istDay(new Date(at(ymd).getTime() + n * 86_400_000 + 3_600_000));
const isYmd = (s?: string | null): s is string => !!s && /^\d{4}-\d{2}-\d{2}$/.test(s);

export type Period = { key: PeriodKey; from: Date; to: Date; fromYmd: string; toYmd: string; label: string; days: number };

/** Half-open range [from, to). `toYmd` is the last included day (for display / inputs). */
export function resolvePeriod(key?: string | null, fromStr?: string | null, toStr?: string | null, now = new Date()): Period {
  const today = istDay(now);
  const [y, m] = today.split("-").map(Number);
  const ym = (yy: number, mm: number) => `${yy}-${String(mm).padStart(2, "0")}-01`;
  let k = (PERIODS.find((p) => p.key === key)?.key ?? "month") as PeriodKey;
  let from: string;
  let toIncl: string;
  switch (k) {
    case "today":
      from = toIncl = today;
      break;
    case "7d":
      from = addDays(today, -6);
      toIncl = today;
      break;
    case "last_month": {
      from = m === 1 ? ym(y - 1, 12) : ym(y, m - 1);
      toIncl = addDays(ym(y, m), -1);
      break;
    }
    case "year":
      from = `${y}-01-01`;
      toIncl = today;
      break;
    case "custom":
      if (isYmd(fromStr) && isYmd(toStr) && fromStr <= toStr) {
        from = fromStr;
        toIncl = toStr;
        break;
      }
      k = "month";
      from = ym(y, m);
      toIncl = today;
      break;
    default:
      from = ym(y, m);
      toIncl = today;
  }
  const days = Math.round((at(toIncl).getTime() - at(from).getTime()) / 86_400_000) + 1;
  const fmt = (s: string) => at(s).toLocaleDateString("en-IN", { timeZone: TZ, day: "numeric", month: "short" });
  const label = from === toIncl ? fmt(from) : `${fmt(from)} – ${fmt(toIncl)}`;
  return { key: k, from: at(from), to: at(addDays(toIncl, 1)), fromYmd: from, toYmd: toIncl, label, days };
}
