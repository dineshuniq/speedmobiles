import { useQuery } from "@tanstack/react-query";
import { router } from "expo-router";
import { useState } from "react";
import { ActivityIndicator, ScrollView, Text, View } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { AppHeader } from "@/components/app-header";
import { SearchBar, useDebounced } from "@/components/job-search";
import { Badge, Card, Empty, KeyboardAvoid, Row } from "@/components/ui";
import { api, type WarrantyResult, type WarrantyStatus } from "@/lib/api";
import { dayLabel, deviceTitle, exactTime } from "@/lib/format";
import { C, S, T } from "@/lib/theme";

const STATUS: Record<WarrantyStatus, { text: string; tone: "ok" | "bad" | "info" | "neutral" }> = {
  active: { text: "IN WARRANTY", tone: "ok" },
  expired: { text: "EXPIRED", tone: "bad" },
  pending: { text: "STARTS ON DELIVERY", tone: "info" },
  none: { text: "NO WARRANTY", tone: "neutral" },
};

/** Warranty desk: find a past job by Job ID, mobile or IMEI and check each part's cover. */
export function WarrantyScreen() {
  const [q, setQ] = useState("");
  const dq = useDebounced(q.trim(), 350);
  const res = useQuery({ queryKey: ["warranty", dq], queryFn: () => api<WarrantyResult[]>(`warranty?q=${encodeURIComponent(dq)}`), enabled: dq.length >= 3 });

  return (
    <SafeAreaView edges={["top"]} style={{ flex: 1, backgroundColor: C.bg }}>
      <KeyboardAvoid>
        <ScrollView keyboardShouldPersistTaps="handled" automaticallyAdjustKeyboardInsets contentContainerStyle={{ padding: S.xl, paddingBottom: 140, gap: S.md, maxWidth: 760, width: "100%", alignSelf: "center" }}>
        <AppHeader headline="Warranty" sub={<Text style={T.small}>Search a Job ID, the customer’s mobile, or the device IMEI / serial.</Text>} />
        <SearchBar value={q} onChange={setQ} placeholder="Job ID, mobile or IMEI" />
        {res.isFetching && <ActivityIndicator color={C.ink} />}
        {dq.length >= 3 && res.data?.length === 0 && <Empty icon="search" title={`No jobs match “${dq}”`} />}
        {res.data?.map((j) => {
          const s = STATUS[j.status];
          return (
            <Card key={j.id} style={{ gap: 10 }} onPress={() => router.push(`/ticket/${j.id}`)}>
              <Row style={{ justifyContent: "space-between" }}>
                <Text style={T.mono}>{j.jobSheetNo}</Text>
                <Badge text={s.text} tone={s.tone} />
              </Row>
              <View style={{ gap: 2 }}>
                <Text style={T.h2}>{deviceTitle(j)}</Text>
                <Text style={T.small}>
                  {j.customerName} · {j.customerMobile} · {j.branchName}
                </Text>
                {j.serialNumber && <Text style={T.small}>IMEI / serial {j.serialNumber}</Text>}
                <Text style={T.small}>
                  {j.deliveredAt ? `Delivered ${exactTime(j.deliveredAt)}` : "Not delivered yet"}
                  {j.warrantyMonths ? ` · ${j.warrantyMonths} mo job warranty${j.warrantyExpiresAt ? ` till ${dayLabel(j.warrantyExpiresAt)}` : ""}` : ""}
                </Text>
              </View>
              {j.parts.map((p) => {
                const ps = STATUS[p.status];
                return (
                  <View key={p.id} style={{ borderTopWidth: 1, borderTopColor: C.line, paddingTop: 10, gap: 3 }}>
                    <Row style={{ justifyContent: "space-between", alignItems: "flex-start" }}>
                      <Text style={[T.bodyStrong, { flex: 1 }]}>
                        {p.name}
                        {p.quantity > 1 ? ` × ${p.quantity}` : ""}
                      </Text>
                      <Badge text={ps.text} tone={ps.tone} />
                    </Row>
                    {(p.productCode || p.batchNo) && (
                      <Text style={[T.mono, { fontSize: 12.5 }]}>
                        {[p.productCode, p.batchNo && `batch ${p.batchNo}`, p.supplier].filter(Boolean).join(" · ")}
                      </Text>
                    )}
                    <Text style={T.small}>{p.warrantyMonths ? `${p.warrantyMonths} mo${p.warrantyExpiresAt ? ` · till ${exactTime(p.warrantyExpiresAt)}` : ""}` : "No part warranty"}</Text>
                  </View>
                );
              })}
            </Card>
          );
        })}
        </ScrollView>
      </KeyboardAvoid>
    </SafeAreaView>
  );
}
