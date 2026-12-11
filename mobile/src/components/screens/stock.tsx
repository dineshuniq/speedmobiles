import { Feather } from "@expo/vector-icons";
import { useQuery } from "@tanstack/react-query";
import { router } from "expo-router";
import { useState } from "react";
import { Pressable, RefreshControl, ScrollView, Text, View } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { AppHeader } from "@/components/app-header";
import { SearchBar, useDebounced } from "@/components/job-search";
import { Badge, Button, Card, Chip, Empty, KeyboardAvoid, Row } from "@/components/ui";
import { api, type InventoryGroup, type InventoryRow } from "@/lib/api";
import { inr } from "@/lib/format";
import { tap } from "@/lib/haptics";
import { C, S, T } from "@/lib/theme";

const FILTERS = [
  { k: "all", label: "All" },
  { k: "low", label: "Low stock" },
  { k: "component", label: "Components" },
  { k: "device", label: "Devices" },
] as const;

/** Stock organised Category → Device → items; low items float to the top of each group. */
export function StockScreen() {
  const [q, setQ] = useState("");
  const [f, setF] = useState<(typeof FILTERS)[number]["k"]>("all");
  const [open, setOpen] = useState<Record<string, boolean>>({});
  const dq = useDebounced(q.trim());
  const params = new URLSearchParams({ grouped: "1", q: dq, ...(f === "low" ? { low: "1" } : f === "all" ? {} : { kind: f }) });
  const list = useQuery({ queryKey: ["inventory", "grouped", dq, f], queryFn: () => api<InventoryGroup[]>(`inventory?${params}`) });
  const lowQ = useQuery({ queryKey: ["inventory", "low"], queryFn: () => api<InventoryRow[]>("inventory?low=1") });
  const low = lowQ.data?.length ?? 0;
  const groups = list.data ?? [];
  const expandAll = !!dq || f === "low";

  return (
    <SafeAreaView edges={["top"]} style={{ flex: 1, backgroundColor: C.bg }}>
      <KeyboardAvoid>
        <ScrollView
          keyboardShouldPersistTaps="handled"
          automaticallyAdjustKeyboardInsets
          contentContainerStyle={{ padding: S.xl, paddingBottom: 140, gap: S.md, maxWidth: 760, width: "100%", alignSelf: "center" }}
          refreshControl={<RefreshControl refreshing={list.isRefetching} onRefresh={() => void list.refetch()} tintColor={C.ink} />}
        >
        <AppHeader headline={low ? `${low} running low` : "Stock is healthy"} />
        <Row gap={8}>
          <Button title="Add item" icon="plus" style={{ flex: 1 }} onPress={() => router.push("/inventory/new")} />
          <Button title="Import" icon="upload" variant="secondary" onPress={() => router.push("/inventory/import")} />
        </Row>
        <Row gap={8}>
          <Button title="Trace code" icon="search" variant="secondary" size="sm" style={{ flex: 1 }} onPress={() => router.push("/inventory/trace")} />
          <Button title="Audit log" icon="list" variant="secondary" size="sm" style={{ flex: 1 }} onPress={() => router.push("/inventory/audit")} />
        </Row>
        <SearchBar value={q} onChange={setQ} placeholder="Part, device, product code or batch" scan={false} />
        <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 8 }}>
          {FILTERS.map((x) => (
            <Chip key={x.k} label={x.k === "low" && low ? `Low stock (${low})` : x.label} selected={f === x.k} onPress={() => setF(x.k)} />
          ))}
        </ScrollView>

        {!list.isLoading && groups.length === 0 && (
          <Card>
            <Empty icon="package" title={dq ? `Nothing matches “${dq}”` : "Nothing here"} />
          </Card>
        )}
        {groups.map((g) => {
          const isOpen = expandAll || open[g.category];
          return (
            <Card key={g.category} style={{ paddingVertical: 4 }}>
              <Pressable
                accessibilityRole="button"
                accessibilityState={{ expanded: !!isOpen }}
                onPress={() => {
                  tap();
                  setOpen((cur) => ({ ...cur, [g.category]: !cur[g.category] }));
                }}
                style={{ flexDirection: "row", alignItems: "center", gap: 10, paddingVertical: 12 }}
              >
                <View style={{ flex: 1 }}>
                  <Text style={T.h2}>{g.category}</Text>
                  <Text style={T.small}>
                    {g.count} items · {g.units} units{g.low ? ` · ${g.low} low` : ""}
                  </Text>
                </View>
                {g.low > 0 && <Badge text={`${g.low} LOW`} tone="bad" />}
                <Feather name={isOpen ? "chevron-up" : "chevron-down"} size={20} color={C.muted} />
              </Pressable>
              {isOpen &&
                g.groups.map((d) => (
                  <View key={d.deviceModelId ?? "_generic"} style={{ borderTopWidth: 1, borderTopColor: C.line, paddingTop: 8 }}>
                    <Text style={[T.label, { marginBottom: 2 }]}>{d.label}</Text>
                    {d.items.map((i) => (
                      <ItemRow key={i.id} i={i} />
                    ))}
                  </View>
                ))}
            </Card>
          );
        })}
        </ScrollView>
      </KeyboardAvoid>
    </SafeAreaView>
  );
}

function ItemRow({ i }: { i: InventoryRow }) {
  const isLow = i.quantity <= i.reorderLevel;
  return (
    <Pressable
      accessibilityRole="button"
      onPress={() => router.push(`/inventory/${i.id}`)}
      style={({ pressed }) => ({ flexDirection: "row", alignItems: "center", gap: 12, paddingVertical: 10, opacity: pressed ? 0.7 : 1 })}
    >
      <View style={{ flex: 1, gap: 2 }}>
        <Row gap={6}>
          <Text style={[T.bodyStrong, { flexShrink: 1 }]} numberOfLines={1}>
            {i.name}
          </Text>
          {i.kind === "device" && <Badge text="DEVICE" tone="info" />}
        </Row>
        <Text style={T.small} numberOfLines={1}>
          {[i.branchName, i.grade, i.batches ? `${i.batches} batch${i.batches > 1 ? "es" : ""}` : null, inr(i.sellPrice)].filter(Boolean).join(" · ")}
        </Text>
      </View>
      <View style={{ alignItems: "flex-end", minWidth: 44 }}>
        <Text style={{ fontSize: 22, fontWeight: "800", color: isLow ? C.bad : C.ink, fontVariant: ["tabular-nums"] }}>{i.quantity}</Text>
        {isLow && <Text style={{ fontSize: 11, fontWeight: "700", color: C.bad }}>LOW</Text>}
      </View>
      <Feather name="chevron-right" size={18} color={C.subtle} />
    </Pressable>
  );
}
