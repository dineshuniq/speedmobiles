"use client";

import { useMemo, useState } from "react";
import { cn, formatINR } from "@/lib/utils";

type Point = { day: string; revenue: number; jobs: number };

const fmtDay = (ymd: string) => new Date(`${ymd}T00:00:00+05:30`).toLocaleDateString("en-IN", { day: "numeric", month: "short", timeZone: "Asia/Kolkata" });
const fmtMonth = (ym: string) => new Date(`${ym}-01T00:00:00+05:30`).toLocaleDateString("en-IN", { month: "short", year: "2-digit", timeZone: "Asia/Kolkata" });

/**
 * Single-series revenue bars (one hue, so no legend — the card title names it).
 * Bars grow from the baseline with 4px rounded tops and 2px gaps; every bar has a
 * hover/focus tooltip; long periods roll up to months so bars never get hair-thin.
 */
export function RevenueChart({ points }: { points: Point[] }) {
  const [hover, setHover] = useState<number | null>(null);
  const series = useMemo(() => {
    if (points.length <= 62) return points.map((p) => ({ key: p.day, label: fmtDay(p.day), revenue: p.revenue, jobs: p.jobs }));
    const m = new Map<string, { revenue: number; jobs: number }>();
    for (const p of points) {
      const k = p.day.slice(0, 7);
      const cur = m.get(k) ?? { revenue: 0, jobs: 0 };
      m.set(k, { revenue: cur.revenue + p.revenue, jobs: cur.jobs + p.jobs });
    }
    return [...m].map(([k, v]) => ({ key: k, label: fmtMonth(k), ...v }));
  }, [points]);

  const max = Math.max(1, ...series.map((s) => s.revenue));
  // Round the axis top up to a "nice" rupee figure.
  const step = 10 ** Math.max(2, Math.floor(Math.log10(max)));
  const top = Math.ceil(max / step) * step;
  const h = hover != null ? series[hover] : null;
  const labelIdx = new Set([0, Math.floor((series.length - 1) / 2), series.length - 1]);

  return (
    <div>
      <div className="mb-2 flex h-10 items-end justify-between gap-4">
        {h ? (
          <p className="text-[13px] text-muted">
            <span className="font-medium text-ink">{h.label}</span> · {formatINR(h.revenue)} · {h.jobs} job{h.jobs === 1 ? "" : "s"}
          </p>
        ) : (
          <p className="text-[13px] text-subtle">Hover a bar for the day’s figures</p>
        )}
        <p className="text-[12px] text-subtle">{series.length > 0 && points.length > 62 ? "By month" : "By day"}</p>
      </div>
      <div className="relative h-48" onMouseLeave={() => setHover(null)}>
        {/* recessive grid: top, middle, baseline */}
        {[0, 0.5, 1].map((g) => (
          <div key={g} className="pointer-events-none absolute inset-x-0 border-t border-line/70" style={{ top: `${g * 100}%` }}>
            {g < 1 && <span className="absolute -top-2.5 right-0 bg-surface pl-1 text-[11px] text-subtle tabular-nums">{formatINR(top * (1 - g))}</span>}
          </div>
        ))}
        <div className="absolute inset-0 flex items-end gap-[2px] pr-16">
          {series.map((s, i) => (
            <button
              key={s.key}
              type="button"
              aria-label={`${s.label}: ${formatINR(s.revenue)}, ${s.jobs} jobs`}
              onMouseEnter={() => setHover(i)}
              onFocus={() => setHover(i)}
              onBlur={() => setHover(null)}
              className="group relative flex h-full min-w-0 flex-1 items-end outline-none"
            >
              <span
                className={cn(
                  "block w-full rounded-t-[4px] transition-colors",
                  s.revenue === 0 ? "bg-transparent" : hover === i ? "bg-accent" : "bg-ink group-focus-visible:bg-accent",
                )}
                style={{ height: s.revenue ? `max(${(s.revenue / top) * 100}%, 3px)` : 0 }}
              />
            </button>
          ))}
        </div>
      </div>
      <div className="relative mt-2 flex h-4 pr-16 text-[11px] text-subtle">
        {series.map((s, i) => (
          <span key={s.key} className="min-w-0 flex-1 text-center">
            {labelIdx.has(i) ? <span className="whitespace-nowrap">{s.label}</span> : null}
          </span>
        ))}
      </div>
      <table className="sr-only">
        <caption>Revenue by {points.length > 62 ? "month" : "day"}</caption>
        <tbody>
          {series.map((s) => (
            <tr key={s.key}>
              <th>{s.label}</th>
              <td>{formatINR(s.revenue)}</td>
              <td>{s.jobs} jobs</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
