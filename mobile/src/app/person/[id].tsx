import { useQuery } from "@tanstack/react-query";
import { router, Stack, useLocalSearchParams } from "expo-router";
import { useState } from "react";
import { ActivityIndicator, Pressable, RefreshControl, ScrollView, Text } from "react-native";
import { ActionLogList } from "@/components/action-log";
import { Card, Empty, Row, SectionTitle } from "@/components/ui";
import { api, ROLE_LABEL, type ActionLogRow, type Role } from "@/lib/api";
import { STAGE_LABEL, type Stage } from "@/lib/domain";
import { dayLabel } from "@/lib/format";
import { C, S, T } from "@/lib/theme";

type Person = {
  member: { id: string; name: string; role: Role; email: string; banned: boolean | null; branchName: string | null };
  queue: { id: string; jobSheetNo: string; stage: Stage; brand: string; model: string; expectedDeliveryAt: string | null; customerName: string; branchName: string; techName: string | null; assignedTechnicianId: string | null }[];
  log: ActionLogRow[];
};

/** Manager drill-down: one person's open jobs and everything they did, in order. */
export default function PersonScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const q = useQuery({ queryKey: ["person", id], queryFn: () => api<Person>(`manage/staff/${id}`) });
  const d = q.data;
  const [now] = useState(() => Date.now());

  return (
    <ScrollView
      style={{ flex: 1, backgroundColor: C.bg }}
      contentContainerStyle={{ padding: S.xl, paddingBottom: 80, gap: S.md, maxWidth: 760, width: "100%", alignSelf: "center" }}
      refreshControl={<RefreshControl refreshing={q.isRefetching} onRefresh={() => void q.refetch()} tintColor={C.ink} />}
    >
      <Stack.Screen options={{ title: d?.member.name ?? "" }} />
      {q.isLoading && <ActivityIndicator color={C.ink} />}
      {q.isError && <Empty icon="alert-circle" title="Not available" body={(q.error as Error).message} />}
      {d && (
        <>
          <Text style={T.title}>{d.member.name}</Text>
          <Text style={T.small}>
            {ROLE_LABEL[d.member.role]} · {d.member.branchName ?? "—"}
            {d.member.banned ? " · inactive" : ""}
          </Text>

          <SectionTitle title={`Open jobs · ${d.queue.length}`} />
          <Card style={{ paddingVertical: 4 }}>
            {d.queue.length === 0 && <Empty icon="inbox" title="No open jobs" />}
            {d.queue.map((j, i) => {
              const late = j.expectedDeliveryAt && new Date(j.expectedDeliveryAt).getTime() < now && j.stage !== "done";
              return (
                <Pressable key={j.id} onPress={() => router.push(`/ticket/${j.id}`)} style={{ paddingVertical: 10, borderTopWidth: i ? 1 : 0, borderTopColor: C.line, gap: 2 }}>
                  <Row style={{ justifyContent: "space-between" }}>
                    <Text style={T.mono}>{j.jobSheetNo}</Text>
                    <Text style={[T.small, late ? { color: C.bad, fontWeight: "700" } : null]}>
                      {STAGE_LABEL[j.stage]}
                      {j.expectedDeliveryAt ? ` · due ${dayLabel(j.expectedDeliveryAt)}` : ""}
                    </Text>
                  </Row>
                  <Text style={T.bodyStrong}>
                    {j.brand} {j.model} · {j.customerName}
                  </Text>
                  {j.assignedTechnicianId !== d.member.id && <Text style={T.small}>Booked in by {d.member.name} · with {j.techName ?? "nobody yet"}</Text>}
                </Pressable>
              );
            })}
          </Card>

          <SectionTitle title="Action log" />
          <Card style={{ paddingVertical: 4 }}>{d.log.length ? <ActionLogList rows={d.log} /> : <Empty icon="list" title="Nothing logged yet" />}</Card>
        </>
      )}
    </ScrollView>
  );
}
