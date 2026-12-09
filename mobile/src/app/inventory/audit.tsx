import { useQuery } from "@tanstack/react-query";
import { router } from "expo-router";
import { ActivityIndicator, Pressable, RefreshControl, ScrollView, Text } from "react-native";
import { Card, Empty } from "@/components/ui";
import { api } from "@/lib/api";
import { exactTime } from "@/lib/format";
import { C, S, T } from "@/lib/theme";

type AuditRow = { id: string; action: string; summary: string; createdAt: string; author: string | null; itemId: string | null; ticketId: string | null; branchName: string | null };

/** Immutable stock audit trail for the viewer's branches. */
export default function InventoryAuditScreen() {
  const q = useQuery({ queryKey: ["inventory", "audit"], queryFn: () => api<AuditRow[]>("inventory/audit") });
  return (
    <ScrollView
      style={{ backgroundColor: C.bg }}
      contentContainerStyle={{ padding: S.xl, gap: S.md, paddingBottom: 60, maxWidth: 760, width: "100%", alignSelf: "center" }}
      refreshControl={<RefreshControl refreshing={q.isRefetching} onRefresh={() => void q.refetch()} tintColor={C.ink} />}
    >
      {q.isLoading && <ActivityIndicator color={C.ink} />}
      {q.data && (
        <Card style={{ paddingVertical: 4 }}>
          {q.data.length === 0 && <Empty icon="list" title="No stock changes yet" />}
          {q.data.map((a, i) => (
            <Pressable
              key={a.id}
              disabled={!a.itemId && !a.ticketId}
              onPress={() => router.push(a.itemId ? `/inventory/${a.itemId}` : `/ticket/${a.ticketId}`)}
              style={{ paddingVertical: 10, borderTopWidth: i ? 1 : 0, borderTopColor: C.line, gap: 2 }}
            >
              <Text style={T.body}>{a.summary}</Text>
              <Text style={T.small}>
                {a.author ?? "System"} · {exactTime(a.createdAt)}
                {a.branchName ? ` · ${a.branchName}` : ""}
              </Text>
            </Pressable>
          ))}
        </Card>
      )}
    </ScrollView>
  );
}
