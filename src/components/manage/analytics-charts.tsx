"use client";

import { useMemo, useState } from "react";
import { cn, formatINR } from "@/lib/utils";

/*
 * Analytics charts. Categorical slots 1–2 of the validated reference palette (blue, orange);
 * every chart is single-hue unless it compares exactly two series, which then get a legend
 * plus direct labels. Text stays in the text tokens; marks carry identity.
 */
const S1 = "#257de0"; // series 1 — blue
const S2 = "#f47230"; // series 2 — orange

const fmtDay = (ymd: string) => new Date(`${ymd}T00:00:00+05:30`).toLocaleDateString("en-IN", { day: "numeric", month: "short", timeZone: "Asia/Kolkata" });

function Legend({ items }: { items: { label: string; color: string }[] }) {
  return (
    <div className="flex flex-wrap gap-4 text-[12px] text-ink-2">
      {items.map((i) => (
        <span key={i.label} className="inline-flex items-center gap-1.5">
          <span className="inline-block h-2 w-3 rounded-[2px]" style={{ background: i.color }} />
          {i.label}
        </span>
      ))}
    </div>
  );
}

/* ── Job volumes: received vs delivered per day (two lines, one axis) ── */

export function VolumeChart({ points }: { points: { day: string; received: number; delivered: number }[] }) {
  const [hover, setHover] = useState<number | null>(null);
  const W = 640;
  const H = 200;
  const PAD = { l: 8, r: 72, t: 10, b: 22 };
  const max = Math.max(4, ...points.flatMap((p) => [p.received, p.delivered]));
  const top = Math.ceil(max / 4) * 4;
  const x = (i: number) => PAD.l + (points.length <= 1 ? 0 : (i / (points.length - 1)) * (W - PAD.l - PAD.r));
  const y = (v: number) => PAD.t + (1 - v / top) * (H - PAD.t - PAD.b);
  const path = (k: "received" | "delivered") => points.map((p, i) => `${i ? "L" : "M"}${x(i).toFixed(1)},${y(p[k]).toFixed(1)}`).join("");
  const last = points.length - 1;
  const h = hover != null ? points[hover] : null;
  const ticks = new Set([0, Math.floor(last / 2), last]);

  if (!points.length) return <p className="py-10 text-center text-[13px] text-muted">No data for this period.</p>;

  // Keep the two end labels from colliding.
  const endY = { received: y(points[last].received), delivered: y(points[last].delivered) };
  if (Math.abs(endY.received - endY.delivered) < 13) {
    const mid = (endY.received + endY.delivered) / 2;
    const up = points[last].received >= points[last].delivered ? "received" : "delivered";
    endY[up] = mid - 7;
    endY[up === "received" ? "delivered" : "received"] = mid + 7;
  }

  return (
    <div>
      <div className="mb-2 flex min-h-8 flex-wrap items-end justify-between gap-3">
        <Legend items={[{ label: "Received", color: S1 }, { label: "Delivered", color: S2 }]} />
        <p className="text-[13px] text-muted">
          {h ? (
            <>
              <span className="font-medium text-ink">{fmtDay(h.day)}</span> · received {h.received} · delivered {h.delivered}
            </>
          ) : (
            <span className="text-subtle">Hover the chart for a day’s figures</span>
          )}
        </p>
      </div>
      <svg viewBox={`0 0 ${W} ${H}`} className="h-52 w-full overflow-visible" role="img" aria-label="Jobs received and delivered per day" onMouseLeave={() => setHover(null)}>
        {[0, 0.5, 1].map((g) => (
          <g key={g}>
            <line x1={PAD.l} x2={W - PAD.r} y1={y(top * g)} y2={y(top * g)} stroke="var(--color-line)" strokeWidth={1} />
            {g > 0 && (
              <text x={W - PAD.r + 4} y={y(top * g) + 4} fontSize={11} fill="var(--color-subtle)">
                {top * g}
              </text>
            )}
          </g>
        ))}
        {hover != null && <line x1={x(hover)} x2={x(hover)} y1={PAD.t} y2={H - PAD.b} stroke="var(--color-line-strong)" strokeWidth={1} />}
        <path d={path("received")} fill="none" stroke={S1} strokeWidth={2} strokeLinejoin="round" strokeLinecap="round" />
        <path d={path("delivered")} fill="none" stroke={S2} strokeWidth={2} strokeLinejoin="round" strokeLinecap="round" />
        {hover != null &&
          (["received", "delivered"] as const).map((k) => (
            <circle key={k} cx={x(hover)} cy={y(points[hover][k])} r={4} fill={k === "received" ? S1 : S2} stroke="var(--color-surface)" strokeWidth={2} />
          ))}
        <text x={x(last) + 6} y={endY.received + 4} fontSize={11} fill="var(--color-ink-2)">Received</text>
        <text x={x(last) + 6} y={endY.delivered + 4} fontSize={11} fill="var(--color-ink-2)">Delivered</text>
        {points.map((p, i) =>
          ticks.has(i) ? (
            <text key={p.day} x={x(i)} y={H - 4} fontSize={11} fill="var(--color-subtle)" textAnchor={i === 0 ? "start" : i === last ? "end" : "middle"}>
              {fmtDay(p.day)}
            </text>
          ) : null,
        )}
        {/* hit targets wider than the marks */}
        {points.map((p, i) => {
          const w = (W - PAD.l - PAD.r) / Math.max(1, points.length - 1);
          return <rect key={p.day} x={x(i) - w / 2} y={0} width={w} height={H - PAD.b} fill="transparent" onMouseEnter={() => setHover(i)} />;
        })}
      </svg>
      <table className="sr-only">
        <caption>Jobs per day</caption>
        <thead><tr><th>Day</th><th>Received</th><th>Delivered</th></tr></thead>
        <tbody>
          {points.map((p) => (
            <tr key={p.day}><th>{p.day}</th><td>{p.received}</td><td>{p.delivered}</td></tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

/* ── Horizontal bars (single series) ── */

export function BarList({ rows, money = false, empty = "No data." }: { rows: { key: string; label: string; value: number; sub?: string }[]; money?: boolean; empty?: string }) {
  const format = (v: number) => (money ? formatINR(v) : String(v));
  const [hover, setHover] = useState<string | null>(null);
  const max = Math.max(1, ...rows.map((r) => r.value));
  if (!rows.length || rows.every((r) => !r.value)) return <p className="py-6 text-center text-[13px] text-muted">{empty}</p>;
  return (
    <ul className="flex flex-col gap-2.5" onMouseLeave={() => setHover(null)}>
      {rows.map((r) => (
        <li key={r.key} onMouseEnter={() => setHover(r.key)} className={cn("grid grid-cols-[minmax(90px,140px)_1fr_auto] items-center gap-3 rounded-lg px-1 py-0.5", hover === r.key && "bg-canvas")}>
          <span className="truncate text-[13px] text-ink-2" title={r.label}>{r.label}</span>
          <span className="relative h-4">
            <span
              className="absolute inset-y-0 left-0 rounded-r-[4px]"
              style={{ width: r.value ? `max(${(r.value / max) * 100}%, 3px)` : 0, background: S1, opacity: hover && hover !== r.key ? 0.55 : 1 }}
            />
          </span>
          <span className="min-w-16 text-right text-[13px] font-medium tabular-nums">
            {format(r.value)}
            {r.sub && hover === r.key && <span className="block text-[11px] font-normal text-muted">{r.sub}</span>}
          </span>
        </li>
      ))}
    </ul>
  );
}

/* ── Pendings ageing: stacked bars, two series (still repairing / ready but unpaid-or-uncollected) ── */

export function AgeingChart({ rows }: { rows: { key: string; label: string; repairing: number; ready: number; due: number }[] }) {
  const format = (p: number) => formatINR(p);
  const [hover, setHover] = useState<string | null>(null);
  const max = useMemo(() => Math.max(1, ...rows.map((r) => r.repairing + r.ready)), [rows]);
  const h = rows.find((r) => r.key === hover);
  return (
    <div>
      <div className="mb-3 flex min-h-8 flex-wrap items-end justify-between gap-3">
        <Legend items={[{ label: "Still in repair", color: S1 }, { label: "Ready, not collected", color: S2 }]} />
        <p className="text-[13px] text-muted">
          {h ? (
            <>
              <span className="font-medium text-ink">{h.label}</span> · {h.repairing} in repair · {h.ready} ready · {format(h.due)} balance
            </>
          ) : (
            <span className="text-subtle">Age since the device was received</span>
          )}
        </p>
      </div>
      <ul className="flex flex-col gap-2.5" onMouseLeave={() => setHover(null)}>
        {rows.map((r) => {
          const total = r.repairing + r.ready;
          return (
            <li key={r.key} onMouseEnter={() => setHover(r.key)} className={cn("grid grid-cols-[90px_1fr_auto] items-center gap-3 rounded-lg px-1 py-0.5", hover === r.key && "bg-canvas")}>
              <span className="text-[13px] text-ink-2">{r.label}</span>
              <span className="flex h-4 gap-[2px]" style={{ width: total ? `max(${(total / max) * 100}%, 3px)` : 0 }}>
                {r.repairing > 0 && <span className={cn("h-full", !r.ready && "rounded-r-[4px]")} style={{ flex: r.repairing, background: S1 }} />}
                {r.ready > 0 && <span className="h-full rounded-r-[4px]" style={{ flex: r.ready, background: S2 }} />}
              </span>
              <span className="min-w-10 text-right text-[13px] font-medium tabular-nums">{total}</span>
            </li>
          );
        })}
      </ul>
      <table className="sr-only">
        <caption>Pending jobs by age</caption>
        <thead><tr><th>Age</th><th>In repair</th><th>Ready</th><th>Balance (all open jobs)</th></tr></thead>
        <tbody>
          {rows.map((r) => (
            <tr key={r.key}><th>{r.label}</th><td>{r.repairing}</td><td>{r.ready}</td><td>{format(r.due)}</td></tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
