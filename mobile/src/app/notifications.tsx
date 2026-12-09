import { Feather } from "@expo/vector-icons";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { router } from "expo-router";
import { ActivityIndicator, RefreshControl, ScrollView, Text, View } from "react-native";
import { Button, Card, Empty, Row } from "@/components/ui";
import { api, type Notice } from "@/lib/api";
import { exactTime, timeAgo } from "@/lib/format";
import { C, S, T } from "@/lib/theme";

const ICON: Record<string, React.ComponentProps<typeof Feather>["name"]> = {
  qa_requested: "shield",
  qa_rejected: "corner-up-left",
  qa_approved: "check-circle",
  assigned: "user-plus",
};
const TONE: Record<string, string> = { qa_rejected: C.bad, qa_approved: C.ok, qa_requested: C.info, assigned: C.ink };

/** QA requests, returns, approvals and new assignments for the signed-in person. */
export default function NotificationsScreen() {
  const qc = useQueryClient();
  const q = useQuery({ queryKey: ["notifications"], queryFn: () => api<{ unread: number; items: Notice[] }>("notifications") });
  const read = useMutation({
    mutationFn: (ids?: string[]) => api("notifications/read", { body: { ids } }),
    onSettled: () => {
      qc.invalidateQueries({ queryKey: ["notifications"] });
      qc.invalidateQueries({ queryKey: ["home"] });
    },
  });
  const items = q.data?.items ?? [];

  return (
    <ScrollView
      style={{ flex: 1, backgroundColor: C.bg }}
      contentContainerStyle={{ padding: S.xl, paddingBottom: 80, gap: S.md, maxWidth: 760, width: "100%", alignSelf: "center" }}
      refreshControl={<RefreshControl refreshing={q.isRefetching} onRefresh={() => void q.refetch()} tintColor={C.ink} />}
    >
      {q.isLoading && <ActivityIndicator color={C.ink} />}
      {!!q.data?.unread && <Button title={`Mark all ${q.data.unread} as read`} icon="check" variant="secondary" loading={read.isPending} onPress={() => read.mutate(undefined)} />}
      {!q.isLoading && items.length === 0 && <Empty icon="bell" title="No notifications" body="QA requests, returns and new jobs assigned to you show up here." />}
      {items.map((n) => (
        <Card
          key={n.id}
          onPress={() => {
            if (!n.readAt) read.mutate([n.id]);
            if (n.ticketId) router.push(`/ticket/${n.ticketId}`);
          }}
          style={{ flexDirection: "row", gap: 12, opacity: n.readAt ? 0.7 : 1 }}
        >
          <View style={{ width: 36, height: 36, borderRadius: 18, backgroundColor: TONE[n.kind] ?? C.ink, alignItems: "center", justifyContent: "center" }}>
            <Feather name={ICON[n.kind] ?? "bell"} size={16} color="#FFF" />
          </View>
          <View style={{ flex: 1, gap: 2 }}>
            <Row gap={6}>
              <Text style={[T.bodyStrong, { flex: 1 }]}>{n.title}</Text>
              {!n.readAt && <View style={{ width: 8, height: 8, borderRadius: 4, backgroundColor: C.accent }} accessibilityLabel="Unread" />}
            </Row>
            {n.body && <Text style={[T.body, { color: C.ink2 }]}>{n.body}</Text>}
            <Text style={T.small}>
              {n.jobSheetNo ? `${n.jobSheetNo} · ` : ""}
              {timeAgo(n.createdAt)} · {exactTime(n.createdAt)}
            </Text>
          </View>
        </Card>
      ))}
    </ScrollView>
  );
}
