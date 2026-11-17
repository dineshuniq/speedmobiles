import { useQuery } from "@tanstack/react-query";
import { router } from "expo-router";
import { useState } from "react";
import { Linking, RefreshControl, ScrollView, Text, View } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { AppHeader } from "@/components/app-header";
import { SearchBar, useDebounced } from "@/components/job-search";
import { TicketCard } from "@/components/ticket-card";
import { Button, Card, Empty, IconButton, Row, SectionTitle } from "@/components/ui";
import { api, type TicketRow } from "@/lib/api";
import { deviceTitle, firstName, telUrl, timeAgo, whatsappUrl } from "@/lib/format";
import { confirm, useHome, useMoveStage } from "@/lib/hooks";
import { useSession } from "@/lib/session";
import { C, R, S, T } from "@/lib/theme";

type Counter = {
  kind: "counter";
  readyForPickup: TicketRow[];
  recentlyChecked: TicketRow[];
  counts: { open: number; inProgress: number; ready: number; awaitingApproval: number; deliveredToday: number; receivedToday: number };
};

/**
 * The Counter — what a front-desk person needs while a customer is standing there:
 * find anything instantly, hand over finished jobs, call people back.
 */
export default function CounterScreen() {
  const { me } = useSession();
  const { data, refetch, isRefetching } = useHome<Counter>();
  const move = useMoveStage();
  const [q, setQ] = useState("");
  const dq = useDebounced(q.trim());
  const digits = dq.replace(/\D/g, "");
  const search = useQuery({
    queryKey: ["tickets", dq, "all"],
    queryFn: () => api<TicketRow[]>(`tickets?q=${encodeURIComponent(dq)}&view=all`),
    enabled: dq.length >= 2,
  });
  const c = data?.counts;

  return (
    <SafeAreaView edges={["top"]} style={{ flex: 1, backgroundColor: C.bg }}>
      <ScrollView
        keyboardShouldPersistTaps="handled"
        contentContainerStyle={{ padding: S.xl, paddingBottom: 140, maxWidth: 760, width: "100%", alignSelf: "center" }}
        refreshControl={<RefreshControl refreshing={isRefetching} onRefresh={() => void refetch()} tintColor={C.ink} />}
      >
        <AppHeader headline={c ? (c.ready ? `${c.ready} ready to hand over` : "Counter") : "Counter"} />
        <SearchBar value={q} onChange={setQ} />

        {dq.length >= 2 ? (
          <View style={{ gap: S.md, marginTop: S.lg }}>
            {digits.length === 10 && (
              <Button title={`New job for ${digits}`} icon="plus" variant="accent" onPress={() => router.push(`/new-job?mobile=${digits}`)} />
            )}
            {search.data?.map((t) => <TicketCard key={t.id} t={t} meta={`${t.customerName} · ${t.customerMobile}`} />)}
            {search.data?.length === 0 && <Empty icon="search" title={`Nothing matches “${dq}”`} body="Check the number, or start a new job." />}
          </View>
        ) : (
          <>
            {/* At-a-glance numbers */}
            <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 10, marginTop: S.lg }}>
              <Stat label="Ready" value={c?.ready} tone={C.ok} />
              <Stat label="On bench" value={c?.inProgress} />
              <Stat label="Need approval" value={c?.awaitingApproval} tone={c?.awaitingApproval ? C.warn : undefined} />
              <Stat label="In today" value={c?.receivedToday} />
            </View>

            <SectionTitle title="Ready for pickup · call them" />
            {data?.readyForPickup.length ? (
              <View style={{ gap: S.md }}>
                {data.readyForPickup.map((t) => (
                  <Card key={t.id} onPress={() => router.push(`/ticket/${t.id}`)} style={{ gap: 12 }}>
                    <Row style={{ justifyContent: "space-between", alignItems: "flex-start" }}>
                      <View style={{ flex: 1, gap: 2 }}>
                        <Text style={T.h2}>{t.customerName}</Text>
                        <Text style={[T.body, { color: C.ink2 }]}>{deviceTitle(t)}</Text>
                        <Text style={T.small}>
                          {t.jobSheetNo} · ready {timeAgo(t.doneAt)}
                        </Text>
                      </View>
                      <Row gap={8}>
                        <IconButton icon="phone" label={`Call ${t.customerName}`} onPress={() => Linking.openURL(telUrl(t.customerMobile))} />
                        <IconButton
                          icon="message-circle"
                          label={`WhatsApp ${t.customerName}`}
                          onPress={() =>
                            Linking.openURL(
                              whatsappUrl(t.customerMobile, `Hi ${firstName(t.customerName)}, your ${deviceTitle(t)} (job ${t.jobSheetNo}) is ready for pickup at Speed Mobiles ${t.branchName}.`),
                            )
                          }
                        />
                      </Row>
                    </Row>
                    <Button
                      title="Hand over · mark Delivered"
                      icon="check-circle"
                      variant="success"
                      onPress={async () => {
                        if (await confirm("Hand over this device?", `${deviceTitle(t)} to ${t.customerName}. Collect any balance first.`, "Delivered")) move(t, "delivered");
                      }}
                    />
                  </Card>
                ))}
              </View>
            ) : (
              <Card>
                <Empty icon="check-circle" title="Nothing waiting" body="Jobs marked Done by specialists appear here." />
              </Card>
            )}

            <SectionTitle title="Customers checking status" />
            {data?.recentlyChecked.length ? (
              <Card style={{ paddingVertical: 4 }}>
                {data.recentlyChecked.map((t, i) => (
                  <Row key={t.id} style={{ paddingVertical: 12, borderTopWidth: i ? 1 : 0, borderTopColor: C.line, justifyContent: "space-between" }}>
                    <View style={{ flex: 1 }}>
                      <Text style={T.bodyStrong} onPress={() => router.push(`/ticket/${t.id}`)}>
                        {t.customerName}
                      </Text>
                      <Text style={T.small}>
                        {deviceTitle(t)} · checked {timeAgo(t.lastCustomerViewAt)} · {t.customerViewCount}×
                      </Text>
                    </View>
                    <IconButton icon="phone" label={`Call ${t.customerName}`} onPress={() => Linking.openURL(telUrl(t.customerMobile))} />
                  </Row>
                ))}
              </Card>
            ) : (
              <Text style={T.small}>No status checks in the last 3 days.</Text>
            )}
            {me?.branch && <Text style={[T.small, { textAlign: "center", marginTop: S.xxl }]}>{me.branch.name} branch</Text>}
          </>
        )}
      </ScrollView>
    </SafeAreaView>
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
