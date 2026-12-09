import { useQuery } from "@tanstack/react-query";
import { ActivityIndicator, RefreshControl, ScrollView } from "react-native";
import { ActionLogList } from "@/components/action-log";
import { Card, Empty } from "@/components/ui";
import { api, type ActionLogRow } from "@/lib/api";
import { C, S } from "@/lib/theme";

/** Everything done in the manager's branches — jobs and stock — newest first. */
export default function ActionLogScreen() {
  const q = useQuery({ queryKey: ["action-log"], queryFn: () => api<ActionLogRow[]>("manage/log") });
  return (
    <ScrollView
      style={{ flex: 1, backgroundColor: C.bg }}
      contentContainerStyle={{ padding: S.xl, paddingBottom: 80, gap: S.md, maxWidth: 760, width: "100%", alignSelf: "center" }}
      refreshControl={<RefreshControl refreshing={q.isRefetching} onRefresh={() => void q.refetch()} tintColor={C.ink} />}
    >
      {q.isLoading && <ActivityIndicator color={C.ink} />}
      {q.data && <Card style={{ paddingVertical: 4 }}>{q.data.length ? <ActionLogList rows={q.data} /> : <Empty icon="list" title="Nothing logged yet" />}</Card>}
    </ScrollView>
  );
}
