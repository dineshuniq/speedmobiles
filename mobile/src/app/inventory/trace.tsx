import { useQuery } from "@tanstack/react-query";
import { router, useLocalSearchParams } from "expo-router";
import { useState } from "react";
import { ActivityIndicator, ScrollView, Text, View } from "react-native";
import { SearchBar, useDebounced } from "@/components/job-search";
import { Badge, Card, Empty, KeyboardAvoid, KV, Row } from "@/components/ui";
import { api, type TraceRow } from "@/lib/api";
import { exactTime } from "@/lib/format";
import { C, S, T } from "@/lib/theme";

/** Product code / batch trace: where a part came from and which customer job used it. */
export default function TraceScreen() {
  const params = useLocalSearchParams<{ code?: string }>();
  const [q, setQ] = useState(params.code ?? "");
  const dq = useDebounced(q.trim().toUpperCase(), 300);
  const res = useQuery({ queryKey: ["trace", dq], queryFn: () => api<TraceRow[]>(`inventory/trace?code=${encodeURIComponent(dq)}`), enabled: dq.length >= 3 });

  return (
    <KeyboardAvoid hasHeader style={{ backgroundColor: C.bg }}>
      <ScrollView style={{ flex: 1 }} contentContainerStyle={{ padding: S.xl, gap: S.md, paddingBottom: 60, maxWidth: 760, width: "100%", alignSelf: "center" }} keyboardShouldPersistTaps="handled" automaticallyAdjustKeyboardInsets>
      <SearchBar value={q} onChange={setQ} placeholder="Product code or batch no." scan={false} autoFocus={!params.code} />
      {res.isFetching && <ActivityIndicator color={C.ink} />}
      {dq.length >= 3 && res.data?.length === 0 && <Empty icon="search" title={`No unit or batch “${dq}”`} />}
      {res.data?.map((u) => (
        <Card key={u.id} style={{ gap: 4 }}>
          <Row style={{ justifyContent: "space-between" }}>
            <Text style={T.mono}>{u.productCode}</Text>
            <Badge text={u.status === "in_stock" ? "IN STOCK" : u.status === "used" ? "USED" : "WRITTEN OFF"} tone={u.status === "in_stock" ? "ok" : u.status === "used" ? "info" : "neutral"} />
          </Row>
          <Text style={T.h2} onPress={() => router.push(`/inventory/${u.itemId}`)}>
            {u.itemName}
          </Text>
          <Text style={T.small}>
            {u.category} · {u.branchName}
          </Text>
          <View style={{ marginTop: 4 }}>
            <KV k="Batch" v={u.batchNo ?? "—"} />
            <KV k="Supplier" v={u.supplier ?? "—"} />
            <KV k="Received" v={`${exactTime(u.receivedAt)}${u.receivedBy ? ` · ${u.receivedBy}` : ""}`} />
            {u.purchaseDate && <KV k="Purchased" v={exactTime(u.purchaseDate)} />}
            {u.warrantyMonths != null && <KV k="Supplier warranty" v={`${u.warrantyMonths} mo${u.supplierWarrantyUntil ? ` · till ${exactTime(u.supplierWarrantyUntil)}` : ""}`} />}
            {u.jobSheetNo && <KV k="Used on" v={<Text style={[T.bodyStrong, { color: C.info }]} onPress={() => u.ticketId && router.push(`/ticket/${u.ticketId}`)}>{u.jobSheetNo}</Text>} />}
            {u.customerName && <KV k="Customer" v={`${u.customerName} · ${u.customerMobile ?? ""}`} />}
            {u.fittedBy && <KV k="Fitted by" v={`${u.fittedBy}${u.usedAt ? ` · ${exactTime(u.usedAt)}` : ""}`} />}
            {u.partWarrantyExpiresAt && <KV k="Customer warranty" v={`till ${exactTime(u.partWarrantyExpiresAt)}`} />}
          </View>
        </Card>
      ))}
      {!dq && <Text style={T.small}>Every received unit has a unique product code. Search one to see its supplier, batch, warranty and the job it went into.</Text>}
      </ScrollView>
    </KeyboardAvoid>
  );
}
