import { useMutation, useQueryClient } from "@tanstack/react-query";
import { router } from "expo-router";
import { useState } from "react";
import { RefreshControl, ScrollView, Text, View } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { AppHeader } from "@/components/app-header";
import { benchSort, TicketCard, urgencyOf } from "@/components/ticket-card";
import { useToast } from "@/components/toast";
import { Badge, Button, Card, Empty, Row, SectionTitle, StagePill } from "@/components/ui";
import { api, ApiError, type TicketRow } from "@/lib/api";
import { deviceTitle, timeAgo } from "@/lib/format";
import { success } from "@/lib/haptics";
import { useHome, useMoveStage } from "@/lib/hooks";
import { C, S, T } from "@/lib/theme";

type Bench = { kind: "bench"; mine: TicketRow[]; unassigned: TicketRow[]; taggedUnread: number };

/**
 * The Bench — a specialist's whole day on one screen, ordered by what to touch next.
 * Every card has a one-tap "next stage" button; Undo lives in the toast.
 */
export default function BenchScreen() {
  const { data, isLoading, refetch, isRefetching } = useHome<Bench>();
  const move = useMoveStage();
  const qc = useQueryClient();
  const toast = useToast();
  const [claiming, setClaiming] = useState<string | null>(null);

  const claim = useMutation({
    mutationFn: (id: string) => api(`tickets/${id}/claim`, { method: "POST" }),
    onSuccess: (_r, id) => {
      success();
      qc.invalidateQueries({ queryKey: ["home"] });
      router.push(`/ticket/${id}`);
    },
    onError: (e) => toast({ text: e instanceof ApiError ? e.message : "Couldn’t pick it up.", tone: "bad" }),
    onSettled: () => setClaiming(null),
  });

  const mine = [...(data?.mine ?? [])].sort(benchSort);
  const active = mine.filter((t) => !["done", "awaiting_approval", "awaiting_parts"].includes(t.stage));
  const waiting = mine.filter((t) => t.stage === "awaiting_approval" || t.stage === "awaiting_parts");
  const ready = mine.filter((t) => t.stage === "done");
  const overdue = mine.filter((t) => urgencyOf(t) === "overdue").length;
  const dueToday = mine.filter((t) => urgencyOf(t) === "today").length;

  return (
    <SafeAreaView edges={["top"]} style={{ flex: 1, backgroundColor: C.bg }}>
      <ScrollView
        contentContainerStyle={{ padding: S.xl, paddingBottom: 140, maxWidth: 720, width: "100%", alignSelf: "center" }}
        refreshControl={<RefreshControl refreshing={isRefetching} onRefresh={() => void refetch()} tintColor={C.ink} />}
      >
        <AppHeader
          headline={isLoading ? "Loading your bench…" : active.length ? `${active.length} on your bench` : "Bench is clear"}
          sub={
            !isLoading && (
              <Row wrap gap={8}>
                {overdue > 0 && <Badge text={`${overdue} OVERDUE`} tone="bad" />}
                {dueToday > 0 && <Badge text={`${dueToday} DUE TODAY`} tone="warn" />}
                {waiting.length > 0 && <Badge text={`${waiting.length} WAITING`} />}
                {ready.length > 0 && <Badge text={`${ready.length} READY`} tone="ok" />}
              </Row>
            )
          }
        />

        <View style={{ gap: S.md }}>
          {active.map((t) => (
            <TicketCard key={t.id} t={t} showCustomer={false} onAdvance={(tt, to) => move(tt, to)} />
          ))}
          {!isLoading && active.length === 0 && (
            <Card>
              <Empty icon="coffee" title="Nothing on your bench" body="Pick up an unassigned job below, or scan a device tag." />
            </Card>
          )}
        </View>

        {waiting.length > 0 && (
          <>
            <SectionTitle title="Waiting on customer or parts" />
            <View style={{ gap: S.md }}>
              {waiting.map((t) => (
                <TicketCard key={t.id} t={t} showCustomer={false} onAdvance={(tt, to) => move(tt, to)} />
              ))}
            </View>
          </>
        )}

        {ready.length > 0 && (
          <>
            <SectionTitle title="Done · waiting for pickup" />
            <Card style={{ paddingVertical: 4 }}>
              {ready.map((t, i) => (
                <View key={t.id} style={{ paddingVertical: 12, borderTopWidth: i ? 1 : 0, borderTopColor: C.line }}>
                  <Row style={{ justifyContent: "space-between" }}>
                    <Text style={T.bodyStrong} onPress={() => router.push(`/ticket/${t.id}`)}>
                      {deviceTitle(t)}
                    </Text>
                    <StagePill stage={t.stage} />
                  </Row>
                  <Text style={T.small}>{t.jobSheetNo} · done {timeAgo(t.doneAt)}</Text>
                </View>
              ))}
            </Card>
          </>
        )}

        <SectionTitle title={`Unassigned in ${data?.unassigned.length ? "your branch" : "branch"}`} />
        {data?.unassigned.length ? (
          <View style={{ gap: S.md }}>
            {data.unassigned.map((t) => (
              <Card key={t.id} onPress={() => router.push(`/ticket/${t.id}`)} style={{ gap: 12 }}>
                <View style={{ gap: 3 }}>
                  <Text style={T.h2}>{deviceTitle(t)}</Text>
                  <Text style={[T.body, { color: C.ink2 }]} numberOfLines={2}>
                    {t.problemReported}
                  </Text>
                  <Text style={T.small}>
                    {t.jobSheetNo} · received {timeAgo(t.receivedAt)}
                  </Text>
                </View>
                <Button
                  title="Pick up this job"
                  icon="plus-circle"
                  variant="secondary"
                  loading={claiming === t.id}
                  onPress={() => {
                    setClaiming(t.id);
                    claim.mutate(t.id);
                  }}
                />
              </Card>
            ))}
          </View>
        ) : (
          <Text style={T.small}>Every job in your branch has a specialist.</Text>
        )}
      </ScrollView>
    </SafeAreaView>
  );
}
