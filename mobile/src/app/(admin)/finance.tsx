import { Feather } from "@expo/vector-icons";
import { keepPreviousData, useQuery } from "@tanstack/react-query";
import { router } from "expo-router";
import { useState } from "react";
import { ActivityIndicator, Pressable, RefreshControl, ScrollView, Text, View } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { AppHeader } from "@/components/app-header";
import { Card, Chip, Empty, Row, SectionTitle } from "@/components/ui";
import { api } from "@/lib/api";
import type { BranchRow } from "./branches";
import { inr, timeAgo } from "@/lib/format";
import { tap } from "@/lib/haptics";
import { C, R, S, T } from "@/lib/theme";

const PERIODS = [
  { k: "today", label: "Today" },
  { k: "7d", label: "7 days" },
  { k: "month", label: "This month" },
  { k: "last_month", label: "Last month" },
  { k: "year", label: "This year" },
] as const;

type Finance = {
  period: { key: string; label: string; from: string; to: string; days: number };
  totals: {
    revenue: number;
    jobs: number;
    avgTicket: number;
    partsCost: number;
    grossMargin: number;
    marginPct: number | null;
    turnaroundDays: number | null;
    advance: number;
    received: number;
    toCollect: number;
    toCollectJobs: number;
    pipeline: number;
    pipelineJobs: number;
    stockValue: number;
  };
  daily: { day: string; revenue: number; jobs: number }[];
  byBranch: { id: string; name: string; revenue: number; jobs: number; partsCost: number }[];
  byTech: { id: string; name: string; revenue: number; jobs: number; turnaround: number | null }[];
  collect: { id: string; jobSheetNo: string; doneAt: string | null; customerName: string; device: string; branchName: string; due: number }[];
};

const plural = (n: number, w: string) => `${n} ${w}${n === 1 ? "" : "s"}`;

/**
 * Finance — the owner's money view. One question per block:
 * how much came in, how much we kept, who still owes us, where it came from.
 */
export default function FinanceScreen() {
  const [period, setPeriod] = useState<(typeof PERIODS)[number]["k"]>("month");
  const [branch, setBranch] = useState<string | null>(null);
  const branches = useQuery({ queryKey: ["branches"], queryFn: () => api<BranchRow[]>("admin/branches") });
  const qs = new URLSearchParams({ period, ...(branch ? { branch } : {}) });
  const res = useQuery({ queryKey: ["finance", period, branch], queryFn: () => api<Finance>(`admin/finance?${qs}`), placeholderData: keepPreviousData });
  const d = res.data;
  const t = d?.totals;

  return (
    <SafeAreaView edges={["top"]} style={{ flex: 1, backgroundColor: C.bg }}>
      <ScrollView
        contentContainerStyle={{ padding: S.xl, paddingBottom: 140, maxWidth: 760, width: "100%", alignSelf: "center" }}
        refreshControl={<RefreshControl refreshing={res.isRefetching && !res.isPlaceholderData} onRefresh={() => void res.refetch()} tintColor={C.ink} />}
      >
        <AppHeader headline="Finance" />

        <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 8 }}>
          {PERIODS.map((p) => (
            <Chip key={p.k} label={p.label} selected={period === p.k} onPress={() => setPeriod(p.k)} />
          ))}
        </ScrollView>
        {(branches.data?.length ?? 0) > 1 && (
          <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 8, marginTop: 8 }}>
            <Chip label="All branches" icon="map-pin" selected={!branch} onPress={() => setBranch(null)} />
            {branches.data!.map((b) => (
              <Chip key={b.id} label={b.name} selected={branch === b.id} onPress={() => setBranch(b.id)} />
            ))}
          </ScrollView>
        )}

        {!t ? (
          <ActivityIndicator color={C.ink} style={{ marginTop: 48 }} />
        ) : (
          <View style={{ opacity: res.isPlaceholderData ? 0.5 : 1 }}>
            {/* Headline: revenue + daily bars */}
            <Card style={{ marginTop: S.lg, gap: 4 }}>
              <Text style={T.small}>Revenue · {d.period.label}</Text>
              <Text style={{ fontSize: 40, fontWeight: "800", letterSpacing: -1, color: C.ink, fontVariant: ["tabular-nums"] }}>{inr(t.revenue)}</Text>
              <Text style={T.small}>
                {plural(t.jobs, "job")} delivered{t.jobs ? ` · avg ${inr(t.avgTicket)}` : ""}
              </Text>
              {d.daily.length > 1 && <Bars points={d.daily} />}
            </Card>

            <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 10, marginTop: 10 }}>
              <Tile label="Kept after parts" value={inr(t.grossMargin)} hint={t.marginPct != null ? `${t.marginPct}% margin` : "No deliveries"} />
              <Tile label="To collect now" value={inr(t.toCollect)} hint={`${t.toCollectJobs} ready for pickup`} warn={t.toCollect > 0} />
              <Tile label="In the pipeline" value={inr(t.pipeline)} hint={`${plural(t.pipelineJobs, "open job")}`} />
              <Tile label="Advances taken" value={inr(t.advance)} hint={`${t.received} received`} />
            </View>

            {d.collect.length > 0 && (
              <>
                <SectionTitle title="Waiting to pay" right={<Text style={T.small}>{inr(t.toCollect)}</Text>} />
                <Card style={{ paddingVertical: 4 }}>
                  {d.collect.slice(0, 12).map((c, i) => (
                    <Pressable
                      key={c.id}
                      accessibilityRole="button"
                      onPress={() => router.push(`/ticket/${c.id}`)}
                      style={({ pressed }) => ({ flexDirection: "row", alignItems: "center", gap: 12, paddingVertical: 13, borderTopWidth: i ? 1 : 0, borderTopColor: C.line, opacity: pressed ? 0.7 : 1 })}
                    >
                      <View style={{ flex: 1, gap: 2 }}>
                        <Text style={T.bodyStrong} numberOfLines={1}>{c.customerName}</Text>
                        <Text style={T.small} numberOfLines={1}>
                          {c.device} · ready {timeAgo(c.doneAt)}
                        </Text>
                      </View>
                      <Text style={{ fontSize: 17, fontWeight: "800", color: C.ink, fontVariant: ["tabular-nums"] }}>{inr(c.due)}</Text>
                      <Feather name="chevron-right" size={18} color={C.subtle} />
                    </Pressable>
                  ))}
                </Card>
              </>
            )}

            {!branch && d.byBranch.length > 0 && (
              <>
                <SectionTitle title="By branch" />
                <Card style={{ gap: 16 }}>
                  {d.byBranch.map((b) => (
                    <Share key={b.id} name={b.name} value={b.revenue} total={t.revenue} sub={`${plural(b.jobs, "job")} · kept ${inr(b.revenue - b.partsCost)}`} />
                  ))}
                </Card>
              </>
            )}

            {d.byTech.length > 0 && (
              <>
                <SectionTitle title="By specialist" />
                <Card style={{ gap: 16 }}>
                  {d.byTech.map((x) => (
                    <Share key={x.id} name={x.name} value={x.revenue} total={t.revenue} sub={`${plural(x.jobs, "job")}${x.turnaround != null ? ` · ${x.turnaround} days avg` : ""}`} />
                  ))}
                </Card>
              </>
            )}

            {t.jobs === 0 && (
              <Card style={{ marginTop: S.lg }}>
                <Empty icon="bar-chart-2" title="No deliveries in this period" body="Revenue is counted when a job is handed back to the customer." />
              </Card>
            )}

            <Text style={[T.small, { textAlign: "center", marginTop: S.xl }]}>Stock on hand {inr(t.stockValue)} at cost · full ledger and CSV on the web</Text>
          </View>
        )}
      </ScrollView>
    </SafeAreaView>
  );
}

function Tile({ label, value, hint, warn }: { label: string; value: string; hint: string; warn?: boolean }) {
  return (
    <View style={{ flexGrow: 1, flexBasis: "45%", backgroundColor: warn ? C.warnSoft : C.surface, borderRadius: R.lg, padding: 16, borderWidth: 1, borderColor: warn ? "transparent" : C.line }}>
      <Text style={{ fontSize: 13, fontWeight: "600", color: warn ? C.warn : C.muted }}>{label}</Text>
      <Text style={{ fontSize: 24, fontWeight: "800", letterSpacing: -0.5, color: warn ? C.warn : C.ink, fontVariant: ["tabular-nums"], marginTop: 2 }} numberOfLines={1} adjustsFontSizeToFit>
        {value}
      </Text>
      <Text style={{ fontSize: 12.5, color: warn ? C.warn : C.subtle, marginTop: 2 }}>{hint}</Text>
    </View>
  );
}

/** Ranked row with a single-hue share bar. */
function Share({ name, value, total, sub }: { name: string; value: number; total: number; sub: string }) {
  const pct = total ? (value / total) * 100 : 0;
  return (
    <View>
      <Row style={{ justifyContent: "space-between" }}>
        <Text style={[T.bodyStrong, { flexShrink: 1 }]} numberOfLines={1}>{name}</Text>
        <Text style={[T.bodyStrong, { fontVariant: ["tabular-nums"] }]}>{inr(value)}</Text>
      </Row>
      <View style={{ height: 6, borderRadius: 3, backgroundColor: "#EEEEEB", marginTop: 6, overflow: "hidden" }}>
        <View style={{ width: `${Math.max(pct, value ? 2 : 0)}%`, height: "100%", borderRadius: 3, backgroundColor: C.ink }} />
      </View>
      <Text style={[T.small, { marginTop: 4 }]}>
        {sub} · {Math.round(pct)}%
      </Text>
    </View>
  );
}

const dayFmt = (ymd: string) => new Date(`${ymd}T00:00:00+05:30`).toLocaleDateString("en-IN", { day: "numeric", month: "short" });
const monthFmt = (ym: string) => new Date(`${ym}-01T00:00:00+05:30`).toLocaleDateString("en-IN", { month: "short" });

/** Daily (or monthly, for long periods) revenue bars. Tap a bar to read it. */
function Bars({ points }: { points: Finance["daily"] }) {
  const [sel, setSel] = useState<number | null>(null);
  const series =
    points.length <= 62
      ? points.map((p) => ({ k: p.day, label: dayFmt(p.day), revenue: p.revenue, jobs: p.jobs }))
      : Object.values(
          points.reduce<Record<string, { k: string; label: string; revenue: number; jobs: number }>>((m, p) => {
            const k = p.day.slice(0, 7);
            m[k] ??= { k, label: monthFmt(k), revenue: 0, jobs: 0 };
            m[k].revenue += p.revenue;
            m[k].jobs += p.jobs;
            return m;
          }, {}),
        );
  const max = Math.max(1, ...series.map((s) => s.revenue));
  const s = sel != null ? series[sel] : null;
  return (
    <View style={{ marginTop: S.md }}>
      <Text style={[T.small, { height: 20 }]}>{s ? `${s.label} · ${inr(s.revenue)} · ${plural(s.jobs, "job")}` : "Tap a bar"}</Text>
      <View style={{ flexDirection: "row", alignItems: "flex-end", height: 96, gap: 2, borderBottomWidth: 1, borderBottomColor: C.line }}>
        {series.map((p, i) => (
          <Pressable
            key={p.k}
            accessibilityLabel={`${p.label}: ${inr(p.revenue)}`}
            onPress={() => {
              tap();
              setSel(sel === i ? null : i);
            }}
            hitSlop={{ top: 8, bottom: 8 }}
            style={{ flex: 1, height: "100%", justifyContent: "flex-end" }}
          >
            {p.revenue > 0 && (
              <View style={{ height: `${Math.max((p.revenue / max) * 100, 3)}%`, borderTopLeftRadius: 4, borderTopRightRadius: 4, backgroundColor: sel === i ? C.accent : C.ink }} />
            )}
          </Pressable>
        ))}
      </View>
      <Row style={{ justifyContent: "space-between", marginTop: 4 }}>
        <Text style={{ fontSize: 11.5, color: C.subtle }}>{series[0]?.label}</Text>
        <Text style={{ fontSize: 11.5, color: C.subtle }}>{series.at(-1)?.label}</Text>
      </Row>
    </View>
  );
}
