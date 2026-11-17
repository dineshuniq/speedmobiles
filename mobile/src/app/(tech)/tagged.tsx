import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { router } from "expo-router";
import { RefreshControl, ScrollView, Text, View } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { AppHeader } from "@/components/app-header";
import { Button, Card, Empty, Row, StagePill } from "@/components/ui";
import { api } from "@/lib/api";
import type { Stage } from "@/lib/domain";
import { deviceTitle, timeAgo } from "@/lib/format";
import { success } from "@/lib/haptics";
import { C, S, T } from "@/lib/theme";

type Tag = {
  tagId: string;
  kind: "collaborate" | "handoff";
  acknowledgedAt: string | null;
  createdAt: string;
  byName: string | null;
  note: string | null;
  ticketId: string;
  jobSheetNo: string;
  stage: Stage;
  brand: string;
  deviceType: string;
  model: string;
};

/** Tagged — colleagues asking for a hand, or handing a job over. Handoffs need an explicit answer. */
export default function TaggedScreen() {
  const qc = useQueryClient();
  const { data = [], isLoading, refetch, isRefetching } = useQuery({ queryKey: ["tagged"], queryFn: () => api<Tag[]>("tagged") });
  const ack = useMutation({
    mutationFn: (v: { id: string; accept: boolean }) => api(`tags/${v.id}/ack`, { body: { accept: v.accept } }),
    onSuccess: () => {
      success();
      qc.invalidateQueries({ queryKey: ["tagged"] });
      qc.invalidateQueries({ queryKey: ["home"] });
    },
  });
  const unread = data.filter((t) => !t.acknowledgedAt);
  const seen = data.filter((t) => t.acknowledgedAt);

  const item = (t: Tag) => {
    const handoff = t.kind === "handoff";
    const open = !t.acknowledgedAt;
    return (
      <Card key={t.tagId} onPress={() => router.push(`/ticket/${t.ticketId}`)} style={{ gap: 12, opacity: open ? 1 : 0.6 }}>
        <Text style={T.small}>
          <Text style={{ fontWeight: "700", color: C.ink }}>{t.byName ?? "Someone"}</Text> {handoff ? "handed this to you" : "needs a hand"} · {timeAgo(t.createdAt)}
        </Text>
        <Row style={{ justifyContent: "space-between" }}>
          <Text style={T.h2}>{deviceTitle(t)}</Text>
          <StagePill stage={t.stage} />
        </Row>
        {t.note && (
          <View style={{ backgroundColor: C.bg, borderRadius: 12, padding: 12 }}>
            <Text style={T.body}>{t.note}</Text>
          </View>
        )}
        {open &&
          (handoff ? (
            <Row gap={10}>
              <Button title="Decline" variant="secondary" style={{ flex: 1 }} onPress={() => ack.mutate({ id: t.tagId, accept: false })} />
              <Button title="Take it" icon="check" variant="primary" style={{ flex: 1.4 }} onPress={() => ack.mutate({ id: t.tagId, accept: true })} />
            </Row>
          ) : (
            <Button title="Got it" icon="check" variant="secondary" onPress={() => ack.mutate({ id: t.tagId, accept: true })} />
          ))}
      </Card>
    );
  };

  return (
    <SafeAreaView edges={["top"]} style={{ flex: 1, backgroundColor: C.bg }}>
      <ScrollView
        contentContainerStyle={{ padding: S.xl, paddingBottom: 140, maxWidth: 720, width: "100%", alignSelf: "center", gap: S.md }}
        refreshControl={<RefreshControl refreshing={isRefetching} onRefresh={() => void refetch()} tintColor={C.ink} />}
      >
        <AppHeader headline={unread.length ? `${unread.length} need you` : "All caught up"} />
        {unread.map(item)}
        {!isLoading && data.length === 0 && (
          <Card>
            <Empty icon="at-sign" title="No tags yet" body="When a colleague tags you on a job, it lands here." />
          </Card>
        )}
        {seen.length > 0 && <Text style={[T.label, { marginTop: S.lg }]}>Earlier</Text>}
        {seen.map(item)}
      </ScrollView>
    </SafeAreaView>
  );
}
