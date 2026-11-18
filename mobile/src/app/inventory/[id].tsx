import { Feather } from "@expo/vector-icons";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useLocalSearchParams } from "expo-router";
import { useState } from "react";
import { ActivityIndicator, Pressable, ScrollView, Switch, Text, TextInput, View } from "react-native";
import { useToast } from "@/components/toast";
import { Badge, Button, Card, Chip, Input, Row, SectionTitle } from "@/components/ui";
import { api, ApiError, type InventoryDetail } from "@/lib/api";
import { dateTime, inr } from "@/lib/format";
import { success, tap } from "@/lib/haptics";
import { C, R, S, T } from "@/lib/theme";

const REASON = { stock_in: "Stock in", used: "Used on job", returned: "Returned from job", adjustment: "Adjustment" } as const;

/** One stock item: big count, receive / correct with a stepper, and the full history. */
export default function InventoryItemScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const item = useQuery({ queryKey: ["inventory-item", id], queryFn: () => api<InventoryDetail>(`admin/inventory/${id}`) });
  if (!item.data) return <ActivityIndicator color={C.ink} style={{ marginTop: 40 }} />;
  return <ItemView key={item.data.id} item={item.data} />;
}

function ItemView({ item }: { item: InventoryDetail }) {
  const qc = useQueryClient();
  const toast = useToast();
  const [mode, setMode] = useState<"stock_in" | "adjustment">("stock_in");
  const [n, setN] = useState(1);
  const [note, setNote] = useState("");
  const [sell, setSell] = useState(item.sellPrice != null ? String(item.sellPrice / 100) : "");
  const [reorder, setReorder] = useState(String(item.reorderLevel));
  const [location, setLocation] = useState(item.location ?? "");
  const isLow = item.quantity <= item.reorderLevel;

  const refresh = () => {
    qc.invalidateQueries({ queryKey: ["inventory-item", item.id] });
    qc.invalidateQueries({ queryKey: ["inventory"] });
    qc.invalidateQueries({ queryKey: ["home"] });
  };
  const onErr = (e: unknown) => toast({ text: e instanceof ApiError ? e.message : "Couldn’t save.", tone: "bad" });

  const adjust = useMutation({
    mutationFn: () => api<{ message: string }>(`admin/inventory/${item.id}/adjust`, { body: { change: n, reason: mode, note } }),
    onSuccess: (r) => {
      success();
      toast({ text: r.message, tone: "ok" });
      setN(1);
      setNote("");
      refresh();
    },
    onError: onErr,
  });
  const save = useMutation({
    mutationFn: (body: object) => api<{ message?: string }>(`admin/inventory/${item.id}`, { method: "PATCH", body }),
    onSuccess: () => {
      success();
      toast({ text: "Saved.", tone: "ok" });
      refresh();
    },
    onError: onErr,
  });
  const active = useMutation({
    mutationFn: (on: boolean) => api<{ message?: string }>(`admin/inventory/${item.id}/active`, { body: { active: on } }),
    onSuccess: (r) => {
      toast({ text: r.message ?? "Saved.", tone: "ok" });
      refresh();
    },
    onError: onErr,
  });

  const step = (d: number) => {
    tap();
    setN((x) => {
      const v = x + d;
      return mode === "stock_in" ? Math.max(1, v) : v === 0 ? v + d : v;
    });
  };

  return (
    <ScrollView style={{ backgroundColor: C.bg }} contentContainerStyle={{ padding: S.xl, gap: S.md, paddingBottom: 60, maxWidth: 640, width: "100%", alignSelf: "center" }} keyboardShouldPersistTaps="handled">
      <Text style={T.small}>
        {item.branch.name} · {item.category}
        {item.grade ? ` · ${item.grade}` : ""}
      </Text>
      <Text style={T.title}>{item.name}</Text>
      {item.compatibleWith && <Text style={[T.body, { color: C.muted }]}>Fits {item.compatibleWith}</Text>}

      <Card style={{ flexDirection: "row", alignItems: "center", justifyContent: "space-between" }}>
        <View>
          <Text style={T.small}>In stock</Text>
          <Text style={{ fontSize: 52, fontWeight: "800", color: isLow ? C.bad : C.ink, fontVariant: ["tabular-nums"], lineHeight: 58 }}>{item.quantity}</Text>
          <Text style={T.small}>
            Alert at {item.reorderLevel}
            {item.location ? ` · ${item.location}` : ""}
          </Text>
        </View>
        {!item.isActive ? <Badge text="INACTIVE" /> : isLow ? <Badge text="LOW STOCK" tone="bad" /> : <Badge text="IN STOCK" tone="ok" />}
      </Card>

      <SectionTitle title="Update stock" />
      <Card style={{ gap: 14 }}>
        <Row gap={8}>
          <Chip label="Receive" icon="download" selected={mode === "stock_in"} onPress={() => { setMode("stock_in"); setN(Math.max(1, Math.abs(n))); }} />
          <Chip label="Correct count" icon="edit-3" selected={mode === "adjustment"} onPress={() => setMode("adjustment")} />
        </Row>
        <Row style={{ justifyContent: "center", gap: 18 }}>
          <Stepper icon="minus" onPress={() => step(-1)} label="Decrease" />
          <Text style={{ fontSize: 40, fontWeight: "800", minWidth: 90, textAlign: "center", color: n < 0 ? C.bad : C.ink, fontVariant: ["tabular-nums"] }}>{n > 0 && mode === "adjustment" ? `+${n}` : n}</Text>
          <Stepper icon="plus" onPress={() => step(1)} label="Increase" />
        </Row>
        <Text style={[T.small, { textAlign: "center" }]}>
          {item.quantity} → {Math.max(0, item.quantity + n)}
        </Text>
        <TextInput
          value={note}
          onChangeText={setNote}
          placeholder={mode === "stock_in" ? "Supplier / invoice (optional)" : "Reason, e.g. damaged (optional)"}
          placeholderTextColor={C.subtle}
          style={{ height: 46, borderWidth: 1, borderColor: C.lineStrong, borderRadius: R.md, paddingHorizontal: 14, fontSize: 16, color: C.ink, backgroundColor: C.surface }}
        />
        <Button
          title={mode === "stock_in" ? `Add ${n} to stock` : `Apply ${n > 0 ? "+" : ""}${n}`}
          icon="check"
          size="lg"
          variant={mode === "stock_in" ? "success" : "primary"}
          loading={adjust.isPending}
          disabled={item.quantity + n < 0}
          onPress={() => adjust.mutate()}
        />
      </Card>

      <SectionTitle title="Price & shelf" />
      <Card style={{ gap: 12 }}>
        <Row gap={10}>
          <View style={{ flex: 1 }}>
            <Input label="Sells at ₹" value={sell} onChangeText={setSell} keyboardType="decimal-pad" />
          </View>
          <View style={{ flex: 1 }}>
            <Input label="Low alert at" value={reorder} onChangeText={(v) => setReorder(v.replace(/\D/g, ""))} keyboardType="number-pad" />
          </View>
        </Row>
        <Input label="Shelf / bin" value={location} onChangeText={setLocation} placeholder="Drawer A3" />
        <Text style={T.small}>Cost {inr(item.costPrice)} · edit everything else on the web admin.</Text>
        <Button title="Save" icon="save" variant="secondary" loading={save.isPending} onPress={() => save.mutate({ sellPrice: sell, reorderLevel: reorder || "0", location })} />
      </Card>

      <Card>
        <Row style={{ justifyContent: "space-between" }}>
          <View style={{ flex: 1 }}>
            <Text style={T.bodyStrong}>Show in parts picker</Text>
            <Text style={T.small}>Turn off to retire an item; history is kept.</Text>
          </View>
          <Switch value={item.isActive} onValueChange={(v) => active.mutate(v)} trackColor={{ true: C.ok }} />
        </Row>
      </Card>

      <SectionTitle title="History" />
      <Card style={{ paddingVertical: 4 }}>
        {item.movements.length === 0 && <Text style={[T.small, { paddingVertical: 12 }]}>No movements yet.</Text>}
        {item.movements.map((m, i) => (
          <Row key={m.id} style={{ paddingVertical: 12, borderTopWidth: i ? 1 : 0, borderTopColor: C.line, justifyContent: "space-between" }}>
            <View style={{ flex: 1 }}>
              <Text style={T.bodyStrong}>
                {REASON[m.reason]}
                {m.jobSheetNo ? ` · ${m.jobSheetNo}` : ""}
              </Text>
              <Text style={T.small} numberOfLines={2}>
                {m.author ?? "System"} · {dateTime(m.createdAt)}
                {m.note ? ` · ${m.note}` : ""}
              </Text>
            </View>
            <View style={{ alignItems: "flex-end" }}>
              <Text style={{ fontSize: 17, fontWeight: "800", color: m.change > 0 ? C.ok : C.bad, fontVariant: ["tabular-nums"] }}>{m.change > 0 ? `+${m.change}` : m.change}</Text>
              <Text style={T.small}>→ {m.quantityAfter}</Text>
            </View>
          </Row>
        ))}
      </Card>
    </ScrollView>
  );
}

function Stepper({ icon, onPress, label }: { icon: "plus" | "minus"; onPress: () => void; label: string }) {
  return (
    <Pressable accessibilityRole="button" accessibilityLabel={label} onPress={onPress} hitSlop={6} style={({ pressed }) => ({ width: 60, height: 60, borderRadius: 30, backgroundColor: "#E9E9E6", alignItems: "center", justifyContent: "center", opacity: pressed ? 0.7 : 1 })}>
      <Feather name={icon} size={26} color={C.ink} />
    </Pressable>
  );
}
