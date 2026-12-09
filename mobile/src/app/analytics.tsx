import { keepPreviousData, useQuery } from "@tanstack/react-query";
import { useState } from "react";
import { ActivityIndicator, Pressable, RefreshControl, ScrollView, Text, View } from "react-native";
import { Card, Chip, Empty, Row, SectionTitle } from "@/components/ui";
import { api, type Analytics } from "@/lib/api";
import { STAGE_LABEL } from "@/lib/domain";
import { inr } from "@/lib/format";
import { tap } from "@/lib/haptics";
import { useSession } from "@/lib/session";
import { C, R, S, T } from "@/lib/theme";

const PERIODS = [
  { k: "today", label: "Today" },
  { k: "7d", label: "7 days" },
  { k: "month", label: "This month" },
  { k: "last_month", label: "Last month" },
  { k: "year", label: "This year" },
] as const;

/** Same categorical pair as the web dashboard: received = blue, delivered = orange. */
const SERIES = { received: "#257de0", delivered: "#f47230" } as const;

const dayFmt = (ymd: string) => new Date(`${ymd}T00:00:00+05:30`).toLocaleDateString("en-IN", { day: "numeric", month: "short" });

/** Branch analytics for managers (their branches) and admins (all). */
export default function AnalyticsScreen() {
  const { me } = useSession();
  const [period, setPeriod] = useState<(typeof PERIODS)[number]["k"]>("month");
  const [branch, setBranch] = useState<string | null>(null);
  const branches = me?.branches ?? [];
  const qs = new URLSearchParams({ period, ...(branch ? { branch } : {}) });
  const res = useQuery({ queryKey: ["analytics", period, branch], queryFn: () => api<Analytics>(`analytics?${qs}`), placeholderData: keepPreviousData });
  const d = res.data;

  return (
    <ScrollView
      style={{ flex: 1, backgroundColor: C.bg }}
      contentContainerStyle={{ padding: S.xl, paddingBottom: 80, gap: S.md, maxWidth: 760, width: "100%", alignSelf: "center" }}
      refreshControl={<RefreshControl refreshing={res.isRefetching} onRefresh={() => void res.refetch()} tintColor={C.ink} />}
    >
      <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 8 }}>
        {PERIODS.map((p) => (
          <Chip key={p.k} label={p.label} selected={period === p.k} onPress={() => setPeriod(p.k)} />
        ))}
      </ScrollView>
      {branches.length > 1 && (
        <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 8 }}>
          <Chip label="All branches" selected={!branch} onPress={() => setBranch(null)} />
          {branches.map((b) => (
            <Chip key={b.id} label={b.name} selected={branch === b.id} onPress={() => setBranch(b.id)} />
          ))}
        </ScrollView>
      )}

      {!d ? (
        <ActivityIndicator color={C.ink} style={{ marginTop: S.xl }} />
      ) : (
        <>
          <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 10 }}>
            <Stat label={`Revenue · ${d.period.label}`} value={inr(d.totals.revenue)} wide />
            <Stat label="Received" value={String(d.totals.received)} />
            <Stat label="Delivered" value={String(d.totals.delivered)} />
            <Stat label="Open now" value={String(d.totals.open)} />
            <Stat label={`To collect · ${d.totals.toCollectJobs} jobs`} value={inr(d.totals.toCollect)} />
          </View>

          <SectionTitle title="Jobs in and out" />
          <Card>
            <Volume points={d.volumes} />
          </Card>

          <SectionTitle title="Open jobs by stage" />
          <Card style={{ gap: 10 }}>
            <BarList rows={d.pipeline.map((p) => ({ k: p.stage, label: STAGE_LABEL[p.stage], value: p.n }))} />
          </Card>

          <SectionTitle title="How long open jobs have waited" />
          <Card style={{ gap: 10 }}>
            <BarList rows={d.ageing.map((a) => ({ k: a.key, label: a.label, value: a.repairing + a.ready, note: a.ready ? `${a.ready} ready · ${inr(a.due)} due` : undefined }))} />
          </Card>

          {d.byBranch.length > 0 && (
            <>
              <SectionTitle title="Revenue by branch" />
              <Card style={{ gap: 10 }}>
                <BarList rows={d.byBranch.map((b) => ({ k: b.id, label: b.name, value: b.revenue, note: `${b.jobs} jobs` }))} money />
              </Card>
            </>
          )}

          {d.pendingByBranch.length > 0 && (
            <>
              <SectionTitle title="Pending by branch" />
              <Card style={{ paddingVertical: 4 }}>
                {d.pendingByBranch.map((p, i) => (
                  <Row key={p.id} style={{ paddingVertical: 10, borderTopWidth: i ? 1 : 0, borderTopColor: C.line, justifyContent: "space-between" }}>
                    <Text style={[T.bodyStrong, { flex: 1 }]}>{p.name}</Text>
                    <Text style={T.small}>
                      {p.repairing} on bench · {p.ready} ready{p.overdue ? ` · ${p.overdue} overdue` : ""}
                    </Text>
                  </Row>
                ))}
              </Card>
            </>
          )}

          <SectionTitle title="Payments collected" />
          <Card style={{ gap: 8 }}>
            {d.byMode.length === 0 && <Text style={T.small}>No counter payments in this period.</Text>}
            {d.byMode.map((m) => (
              <Row key={m.mode} style={{ justifyContent: "space-between" }}>
                <Text style={T.bodyStrong}>{m.mode === "upi" ? "UPI" : "Cash"}</Text>
                <Text style={T.body}>
                  {inr(m.total)} · {m.count} payments
                </Text>
              </Row>
            ))}
          </Card>
        </>
      )}
      {res.isError && <Empty icon="alert-circle" title="Couldn’t load analytics" body={(res.error as Error).message} />}
    </ScrollView>
  );
}

function Stat({ label, value, wide }: { label: string; value: string; wide?: boolean }) {
  return (
    <View style={{ flexGrow: 1, flexBasis: wide ? "100%" : "45%", backgroundColor: C.surface, borderRadius: R.md, padding: 14, borderWidth: 1, borderColor: C.line }}>
      <Text style={{ fontSize: wide ? 30 : 24, fontWeight: "800", color: C.ink, fontVariant: ["tabular-nums"] }}>{value}</Text>
      <Text style={T.small}>{label}</Text>
    </View>
  );
}

/** Received vs delivered per day: paired thin bars, tap a day to read both numbers. */
function Volume({ points }: { points: Analytics["volumes"] }) {
  const [sel, setSel] = useState<number | null>(null);
  const series = points.slice(-45);
  const max = Math.max(1, ...series.map((p) => Math.max(p.received, p.delivered)));
  const s = sel != null ? series[sel] : null;
  if (!series.some((p) => p.received || p.delivered)) return <Empty icon="bar-chart-2" title="No jobs in this period" />;
  return (
    <View>
      <Row gap={14} style={{ marginBottom: 6 }}>
        <Legend color={SERIES.received} label="Received" />
        <Legend color={SERIES.delivered} label="Delivered" />
      </Row>
      <Text style={[T.small, { height: 20 }]}>{s ? `${dayFmt(s.day)} · ${s.received} received · ${s.delivered} delivered · ${inr(s.revenue)}` : "Tap a day"}</Text>
      <View style={{ flexDirection: "row", alignItems: "flex-end", height: 110, gap: 2, borderBottomWidth: 1, borderBottomColor: C.line }}>
        {series.map((p, i) => (
          <Pressable
            key={p.day}
            accessibilityLabel={`${dayFmt(p.day)}: ${p.received} received, ${p.delivered} delivered`}
            onPress={() => {
              tap();
              setSel(sel === i ? null : i);
            }}
            hitSlop={{ top: 8, bottom: 8 }}
            style={{ flex: 1, height: "100%", flexDirection: "row", alignItems: "flex-end", gap: 1, opacity: sel == null || sel === i ? 1 : 0.45 }}
          >
            <Bar value={p.received} max={max} color={SERIES.received} />
            <Bar value={p.delivered} max={max} color={SERIES.delivered} />
          </Pressable>
        ))}
      </View>
      <Row style={{ justifyContent: "space-between", marginTop: 4 }}>
        <Text style={{ fontSize: 11.5, color: C.subtle }}>{series[0] && dayFmt(series[0].day)}</Text>
        <Text style={{ fontSize: 11.5, color: C.subtle }}>{series.at(-1) && dayFmt(series.at(-1)!.day)}</Text>
      </Row>
    </View>
  );
}

function Bar({ value, max, color }: { value: number; max: number; color: string }) {
  return <View style={{ flex: 1, height: value ? `${Math.max((value / max) * 100, 3)}%` : 0, borderTopLeftRadius: 4, borderTopRightRadius: 4, backgroundColor: color }} />;
}

function Legend({ color, label }: { color: string; label: string }) {
  return (
    <Row gap={6}>
      <View style={{ width: 10, height: 10, borderRadius: 3, backgroundColor: color }} />
      <Text style={[T.small, { color: C.ink2 }]}>{label}</Text>
    </Row>
  );
}

/** Horizontal bars with the value written beside each, so nothing depends on colour. */
function BarList({ rows, money }: { rows: { k: string; label: string; value: number; note?: string }[]; money?: boolean }) {
  const max = Math.max(1, ...rows.map((r) => r.value));
  if (!rows.some((r) => r.value)) return <Text style={T.small}>Nothing here yet.</Text>;
  return (
    <>
      {rows.map((r) => (
        <View key={r.k} style={{ gap: 4 }}>
          <Row style={{ justifyContent: "space-between" }}>
            <Text style={[T.body, { flex: 1 }]} numberOfLines={1}>
              {r.label}
            </Text>
            <Text style={[T.bodyStrong, { fontVariant: ["tabular-nums"] }]}>{money ? inr(r.value) : r.value}</Text>
          </Row>
          <View style={{ height: 8, borderRadius: 4, backgroundColor: "#EEEEEB" }}>
            {r.value > 0 && <View style={{ width: `${Math.max((r.value / max) * 100, 2)}%`, height: 8, borderRadius: 4, backgroundColor: C.ink }} />}
          </View>
          {r.note && <Text style={T.small}>{r.note}</Text>}
        </View>
      ))}
    </>
  );
}
