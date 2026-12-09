import { useQuery } from "@tanstack/react-query";
import { router } from "expo-router";
import { ActivityIndicator, RefreshControl, ScrollView, Text, View } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { AppHeader } from "@/components/app-header";
import { Badge, Card, Empty, Row } from "@/components/ui";
import { api, type QaRow } from "@/lib/api";
import { deviceTitle, timeAgo } from "@/lib/format";
import { useSession } from "@/lib/session";
import { C, S, T } from "@/lib/theme";

/**
 * QA desk: jobs a specialist has sent for quality check. Front desk sees the jobs
 * they created; managers and admins see every job in their branches.
 */
export function QaQueueScreen() {
  const { me } = useSession();
  const q = useQuery({ queryKey: ["qa"], queryFn: () => api<QaRow[]>("qa"), refetchInterval: 60_000 });
  const rows = q.data ?? [];

  return (
    <SafeAreaView edges={["top"]} style={{ flex: 1, backgroundColor: C.bg }}>
      <ScrollView
        contentContainerStyle={{ padding: S.xl, paddingBottom: 140, gap: S.md, maxWidth: 760, width: "100%", alignSelf: "center" }}
        refreshControl={<RefreshControl refreshing={q.isRefetching} onRefresh={() => void q.refetch()} tintColor={C.ink} />}
      >
        <AppHeader headline={rows.length ? `${rows.length} waiting for QA` : "QA desk"} sub={<Text style={T.small}>{me?.role === "front_desk" ? "Jobs you booked in that are back from the bench." : "Every job waiting for a quality check in your branches."}</Text>} />
        {q.isLoading && <ActivityIndicator color={C.ink} />}
        {!q.isLoading && rows.length === 0 && (
          <Card>
            <Empty icon="shield" title="Nothing waiting" body="When a specialist sends a job to QA it shows up here and you get a notification." />
          </Card>
        )}
        {rows.map((r) => (
          <Card key={r.id} onPress={() => router.push(`/ticket/${r.id}`)} style={{ gap: 6 }}>
            <Row style={{ justifyContent: "space-between" }}>
              <Text style={T.mono}>{r.jobSheetNo}</Text>
              {r.qaReturns > 0 && <Badge text={`RETURNED ${r.qaReturns}×`} tone="bad" />}
            </Row>
            <Text style={T.h2}>{deviceTitle(r)}</Text>
            <Text style={[T.body, { color: C.ink2 }]} numberOfLines={2}>
              {r.problemReported}
            </Text>
            <View style={{ gap: 1 }}>
              <Text style={T.small}>
                {r.customerName} · {r.branchName}
              </Text>
              <Text style={T.small}>
                Repaired by {r.techName ?? "—"} · booked by {r.creatorName ?? "—"}
                {r.sentAt ? ` · sent ${timeAgo(r.sentAt)}` : ""}
              </Text>
            </View>
          </Card>
        ))}
      </ScrollView>
    </SafeAreaView>
  );
}
