import { Feather } from "@expo/vector-icons";
import { useQuery } from "@tanstack/react-query";
import { router } from "expo-router";
import { useState } from "react";
import { Pressable, RefreshControl, ScrollView, Text, View } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { AppHeader } from "@/components/app-header";
import { SearchBar, useDebounced } from "@/components/job-search";
import { Badge, Button, Card, Chip, Empty, Row } from "@/components/ui";
import { api, type InventoryRow } from "@/lib/api";
import { inr } from "@/lib/format";
import { C, S, T } from "@/lib/theme";

const FILTERS = [
  { k: "all", label: "All" },
  { k: "low", label: "Low stock" },
  { k: "component", label: "Components" },
  { k: "device", label: "Devices" },
] as const;

/** Stock — low items float to the top; tap one to receive or correct. */
export default function StockScreen() {
  const [q, setQ] = useState("");
  const [f, setF] = useState<(typeof FILTERS)[number]["k"]>("all");
  const dq = useDebounced(q.trim());
  const params = new URLSearchParams({ q: dq, ...(f === "low" ? { low: "1" } : f === "all" ? {} : { kind: f }) });
  const list = useQuery({ queryKey: ["inventory", dq, f], queryFn: () => api<InventoryRow[]>(`admin/inventory?${params}`) });
  const all = useQuery({ queryKey: ["inventory", "", "all"], queryFn: () => api<InventoryRow[]>("admin/inventory") });
  const low = (all.data ?? []).filter((i) => i.quantity <= i.reorderLevel).length;

  return (
    <SafeAreaView edges={["top"]} style={{ flex: 1, backgroundColor: C.bg }}>
      <ScrollView
        keyboardShouldPersistTaps="handled"
        contentContainerStyle={{ padding: S.xl, paddingBottom: 140, gap: S.md, maxWidth: 760, width: "100%", alignSelf: "center" }}
        refreshControl={<RefreshControl refreshing={list.isRefetching} onRefresh={() => void list.refetch()} tintColor={C.ink} />}
      >
        <AppHeader headline={low ? `${low} running low` : "Stock is healthy"} />
        <Button title="Add item" icon="plus" onPress={() => router.push("/inventory/new")} />
        <SearchBar value={q} onChange={setQ} placeholder="Part, model, category or SKU" scan={false} />
        <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 8 }}>
          {FILTERS.map((x) => (
            <Chip key={x.k} label={x.k === "low" && low ? `Low stock (${low})` : x.label} selected={f === x.k} onPress={() => setF(x.k)} />
          ))}
        </ScrollView>

        {list.data?.length ? (
          <Card style={{ paddingVertical: 4 }}>
            {list.data.map((i, idx) => {
              const isLow = i.quantity <= i.reorderLevel;
              return (
                <Pressable
                  key={i.id}
                  accessibilityRole="button"
                  onPress={() => router.push(`/inventory/${i.id}`)}
                  style={({ pressed }) => ({ flexDirection: "row", alignItems: "center", gap: 12, paddingVertical: 14, borderTopWidth: idx ? 1 : 0, borderTopColor: C.line, opacity: pressed ? 0.7 : 1 })}
                >
                  <View style={{ flex: 1, gap: 2 }}>
                    <Row gap={6}>
                      <Text style={[T.bodyStrong, { flexShrink: 1 }]} numberOfLines={1}>
                        {i.name}
                      </Text>
                      {i.kind === "device" && <Badge text="DEVICE" tone="info" />}
                    </Row>
                    <Text style={T.small} numberOfLines={1}>
                      {[i.branchName, i.location, inr(i.sellPrice)].filter(Boolean).join(" · ")}
                    </Text>
                  </View>
                  <View style={{ alignItems: "flex-end", minWidth: 44 }}>
                    <Text style={{ fontSize: 24, fontWeight: "800", color: isLow ? C.bad : C.ink, fontVariant: ["tabular-nums"] }}>{i.quantity}</Text>
                    {isLow && <Text style={{ fontSize: 11, fontWeight: "700", color: C.bad }}>LOW</Text>}
                  </View>
                  <Feather name="chevron-right" size={18} color={C.subtle} />
                </Pressable>
              );
            })}
          </Card>
        ) : (
          !list.isLoading && (
            <Card>
              <Empty icon="package" title={dq ? `Nothing matches “${dq}”` : "Nothing here"} />
            </Card>
          )
        )}
      </ScrollView>
    </SafeAreaView>
  );
}
