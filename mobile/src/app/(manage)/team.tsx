import { router } from "expo-router";
import { useState } from "react";
import { Pressable, RefreshControl, ScrollView, Text, View } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { AppHeader } from "@/components/app-header";
import { Badge, Button, Card, Chip, Empty, Row, SectionTitle } from "@/components/ui";
import { ROLE_LABEL, type EscalationRow, type Escalations, type TeamOverview } from "@/lib/api";
import { STAGE_LABEL } from "@/lib/domain";
import { dayLabel, timeAgo } from "@/lib/format";
import { useHome } from "@/lib/hooks";
import { C, R, S, T } from "@/lib/theme";

type TeamHome = {
  kind: "team";
  counts: { open: number; inProgress: number; ready: number; awaitingApproval: number; deliveredToday: number; receivedToday: number };
  team: TeamOverview;
  escalations: Escalations;
  lowStock: number;
};

const ESC: { key: keyof Escalations; label: string; empty: string }[] = [
  { key: "overdue", label: "Overdue", empty: "Nothing past its promised time." },
  { key: "qaReturned", label: "Sent back by QA", empty: "No QA returns on open jobs." },
  { key: "unassigned", label: "Unassigned > 24h", empty: "Every job has a specialist." },
  { key: "stuck", label: "Stuck > 48h", empty: "Nothing stuck waiting for approval or parts." },
];

/** Manager home: the team's workload and the jobs that need stepping in. */
export default function TeamScreen() {
  const { data, refetch, isRefetching } = useHome<TeamHome>();
  const [esc, setEsc] = useState<keyof Escalations>("overdue");
  const c = data?.counts;
  const e = data?.escalations;
  const flagged = e ? e.overdue.length + e.qaReturned.length + e.unassigned.length + e.stuck.length : 0;

  return (
    <SafeAreaView edges={["top"]} style={{ flex: 1, backgroundColor: C.bg }}>
      <ScrollView
        contentContainerStyle={{ padding: S.xl, paddingBottom: 140, gap: S.md, maxWidth: 760, width: "100%", alignSelf: "center" }}
        refreshControl={<RefreshControl refreshing={isRefetching} onRefresh={() => void refetch()} tintColor={C.ink} />}
      >
        <AppHeader headline={flagged ? `${flagged} need attention` : "All on track"} />
        <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 10 }}>
          <Stat label="Open" value={c?.open} />
          <Stat label="On bench" value={c?.inProgress} />
          <Stat label="Ready" value={c?.ready} tone={C.ok} />
          <Stat label="In today" value={c?.receivedToday} />
        </View>
        <Row gap={10}>
          <Button title="Analytics" icon="bar-chart-2" variant="secondary" style={{ flex: 1 }} onPress={() => router.push("/analytics")} />
          <Button title="Action log" icon="list" variant="secondary" style={{ flex: 1 }} onPress={() => router.push("/action-log")} />
          <Button title="Warranty" icon="award" variant="secondary" style={{ flex: 1 }} onPress={() => router.push("/warranty-search")} />
        </Row>

        <SectionTitle title="Escalations" />
        <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 8 }}>
          {ESC.map((x) => (
            <Chip key={x.key} label={`${x.label}${e ? ` · ${e[x.key].length}` : ""}`} selected={esc === x.key} onPress={() => setEsc(x.key)} />
          ))}
        </ScrollView>
        <Card style={{ paddingVertical: 4 }}>
          {e && e[esc].length === 0 && <Empty icon="check-circle" title={ESC.find((x) => x.key === esc)!.empty} />}
          {e?.[esc].map((j, i) => <EscRow key={j.id} j={j} first={i === 0} />)}
        </Card>

        <SectionTitle title="Specialists" />
        <Card style={{ paddingVertical: 4 }}>
          {data?.team.techs.length === 0 && <Empty icon="users" title="No specialists in your branches" />}
          {data?.team.techs.map((p, i) => (
            <Pressable key={p.id} onPress={() => router.push(`/person/${p.id}`)} style={{ paddingVertical: 12, borderTopWidth: i ? 1 : 0, borderTopColor: C.line, gap: 4 }}>
              <Row style={{ justifyContent: "space-between" }}>
                <Text style={T.bodyStrong}>
                  {p.name}
                  {p.banned ? " (inactive)" : ""}
                </Text>
                <Text style={T.small}>{p.branchName}</Text>
              </Row>
              <Row wrap gap={6}>
                <Badge text={`${p.open} ON BENCH`} />
                {p.inQa > 0 && <Badge text={`${p.inQa} IN QA`} tone="info" />}
                {p.overdue > 0 && <Badge text={`${p.overdue} OVERDUE`} tone="bad" />}
                {p.returnedFromQa > 0 && <Badge text={`${p.returnedFromQa} QA RETURNS · 7D`} tone="warn" />}
                <Badge text={`${p.doneWeek} DONE · 7D`} tone="ok" />
              </Row>
            </Pressable>
          ))}
        </Card>

        <SectionTitle title="Front desk" />
        <Card style={{ paddingVertical: 4 }}>
          {data?.team.desk.map((p, i) => (
            <Pressable key={p.id} onPress={() => router.push(`/person/${p.id}`)} style={{ paddingVertical: 12, borderTopWidth: i ? 1 : 0, borderTopColor: C.line, gap: 4 }}>
              <Row style={{ justifyContent: "space-between" }}>
                <Text style={T.bodyStrong}>{p.name}</Text>
                <Text style={T.small}>
                  {ROLE_LABEL[p.role]} · {p.branchName}
                </Text>
              </Row>
              <Text style={T.small}>
                {p.createdToday} booked today · {p.createdWeek} this week · {p.qaPending} waiting QA · {p.readyForPickup} ready
              </Text>
            </Pressable>
          ))}
        </Card>
      </ScrollView>
    </SafeAreaView>
  );
}

function EscRow({ j, first }: { j: EscalationRow; first: boolean }) {
  return (
    <Pressable onPress={() => router.push(`/ticket/${j.id}`)} style={{ paddingVertical: 12, borderTopWidth: first ? 0 : 1, borderTopColor: C.line, gap: 2 }}>
      <Row style={{ justifyContent: "space-between" }}>
        <Text style={T.mono}>{j.jobSheetNo}</Text>
        <Text style={T.small}>{STAGE_LABEL[j.stage]}</Text>
      </Row>
      <Text style={T.bodyStrong}>
        {j.brand} {j.model} · {j.customerName}
      </Text>
      <Text style={T.small}>
        {j.techName ?? "Unassigned"} · {j.branchName}
        {j.expectedDeliveryAt ? ` · due ${dayLabel(j.expectedDeliveryAt)}` : ""} · updated {timeAgo(j.updatedAt)}
        {j.qaReturns ? ` · QA returned ${j.qaReturns}×` : ""}
      </Text>
    </Pressable>
  );
}

function Stat({ label, value, tone }: { label: string; value?: number; tone?: string }) {
  return (
    <View style={{ flexGrow: 1, flexBasis: "22%", minWidth: 140, backgroundColor: C.surface, borderRadius: R.md, padding: 14, borderWidth: 1, borderColor: C.line }}>
      <Text style={{ fontSize: 28, fontWeight: "800", color: tone ?? C.ink, fontVariant: ["tabular-nums"] }}>{value ?? "–"}</Text>
      <Text style={T.small}>{label}</Text>
    </View>
  );
}
