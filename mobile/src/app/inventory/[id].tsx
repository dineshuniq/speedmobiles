import { Feather } from "@expo/vector-icons";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { router, useLocalSearchParams } from "expo-router";
import { useState } from "react";
import { ActivityIndicator, Pressable, ScrollView, Switch, Text, TextInput, View } from "react-native";
import { useToast } from "@/components/toast";
import { Badge, Button, Card, Chip, Empty, Input, KeyboardAvoid, Row, SectionTitle } from "@/components/ui";
import { api, ApiError, type InventoryDetail } from "@/lib/api";
import { dateTime, exactTime, inr, moneyText } from "@/lib/format";
import { success, tap } from "@/lib/haptics";
import { C, R, S, T } from "@/lib/theme";

const REASON = { stock_in: "Stock in", used: "Used on job", returned: "Returned from job", adjustment: "Adjustment", transferred: "Moved between branches" } as const;

/** One stock item: big count, receive / correct with a stepper, and the full history. */
export default function InventoryItemScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const item = useQuery({ queryKey: ["inventory-item", id], queryFn: () => api<InventoryDetail>(`inventory/${id}`) });
  if (item.isError) return <Empty icon="alert-circle" title="Can’t open this item" body={item.error instanceof ApiError ? item.error.message : "Check your internet and try again."} />;
  if (!item.data) return <ActivityIndicator color={C.ink} style={{ marginTop: 40 }} />;
  return <ItemView key={item.data.id} item={item.data} />;
}

function ItemView({ item }: { item: InventoryDetail }) {
  const qc = useQueryClient();
  const toast = useToast();
  const [mode, setMode] = useState<"stock_in" | "move" | "write_off">("stock_in");
  const moveTo = item.moveTo ?? [];
  const [toBranch, setToBranch] = useState<string | null>(moveTo.length === 1 ? moveTo[0].id : null);
  const canEdit = !!item.canEdit;
  const canEditDetails = !!item.canEditDetails;
  const [n, setN] = useState(1);
  const [note, setNote] = useState("");
  const [batchNo, setBatchNo] = useState("");
  const [supplier, setSupplier] = useState("");
  const [purchaseDate, setPurchaseDate] = useState("");
  const [warrantyMonths, setWarrantyMonths] = useState("");
  const [cost, setCost] = useState("");
  const [codes, setCodes] = useState("");
  const codeList = codes.split(/[\n,;]+/).map((c) => c.trim()).filter(Boolean);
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
    mutationFn: () =>
      mode === "stock_in"
        ? api<{ message: string }>(`inventory/${item.id}/receive`, {
            body: { quantity: n, batchNo, supplier, purchaseDate, warrantyMonths, costPrice: cost, productCodes: codeList, note },
          })
        : mode === "move"
          ? api<{ message: string }>(`inventory/${item.id}/move`, { body: { toBranchId: toBranch, quantity: n, productCodes: codeList, note } })
          : api<{ message: string }>(`inventory/${item.id}/write-off`, { body: { quantity: n, note } }),
    onSuccess: (r) => {
      success();
      toast({ text: r.message, tone: "ok" });
      setN(1);
      setNote("");
      setCodes("");
      setBatchNo("");
      refresh();
    },
    onError: onErr,
  });
  const save = useMutation({
    mutationFn: (body: object) => api<{ message?: string }>(`inventory/${item.id}`, { method: "PATCH", body }),
    onSuccess: () => {
      success();
      toast({ text: "Saved.", tone: "ok" });
      refresh();
    },
    onError: onErr,
  });
  const active = useMutation({
    mutationFn: (on: boolean) => api<{ message?: string }>(`inventory/${item.id}/active`, { body: { active: on } }),
    onSuccess: (r) => {
      toast({ text: r.message ?? "Saved.", tone: "ok" });
      refresh();
    },
    onError: onErr,
  });

  const step = (d: number) => {
    tap();
    setN((x) => Math.max(1, mode === "stock_in" ? x + d : Math.min(item.quantity, x + d)));
  };
  const missing =
    mode === "stock_in"
      ? !batchNo.trim()
        ? "Enter the batch number."
        : codeList.length > 0 && codeList.length !== n && `Enter ${n} product code${n === 1 ? "" : "s"}, or leave it blank.`
      : mode === "move"
        ? !toBranch
          ? "Choose the branch to move to."
          : codeList.length > 0 && codeList.length !== n
            ? `Enter ${n} product code${n === 1 ? "" : "s"}, or leave it blank.`
            : n > item.quantity && `Only ${item.quantity} in stock.`
        : n > item.quantity && `Only ${item.quantity} in stock.`;

  return (
    <KeyboardAvoid hasHeader style={{ backgroundColor: C.bg }}>
      <ScrollView style={{ flex: 1 }} contentContainerStyle={{ padding: S.xl, gap: S.md, paddingBottom: 60, maxWidth: 640, width: "100%", alignSelf: "center" }} keyboardShouldPersistTaps="handled" automaticallyAdjustKeyboardInsets>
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
          {moveTo.length > 0 && <Chip label="Move" icon="truck" selected={mode === "move"} onPress={() => { setMode("move"); setN(Math.min(Math.max(1, n), Math.max(1, item.quantity))); }} />}
          {canEdit && <Chip label="Write off" icon="minus-circle" selected={mode === "write_off"} onPress={() => { setMode("write_off"); setN(Math.min(Math.max(1, n), Math.max(1, item.quantity))); }} />}
        </Row>
        <Row style={{ justifyContent: "center", gap: 18 }}>
          <Stepper icon="minus" onPress={() => step(-1)} label="Decrease" />
          <Text style={{ fontSize: 40, fontWeight: "800", minWidth: 90, textAlign: "center", color: mode === "stock_in" ? C.ink : C.bad, fontVariant: ["tabular-nums"] }}>{mode === "stock_in" ? n : `−${n}`}</Text>
          <Stepper icon="plus" onPress={() => step(1)} label="Increase" />
        </Row>
        <Text style={[T.small, { textAlign: "center" }]}>
          {item.quantity} → {mode === "stock_in" ? item.quantity + n : Math.max(0, item.quantity - n)}{mode === "move" && toBranch ? ` here · +${n} at ${moveTo.find((b) => b.id === toBranch)?.name}` : ""}
        </Text>
        {mode === "stock_in" && (
          <>
            <Row gap={10}>
              <View style={{ flex: 1 }}>
                <Input label="Batch no. *" value={batchNo} onChangeText={(v) => setBatchNo(v.toUpperCase())} autoCapitalize="characters" placeholder="B2026-12" />
              </View>
              <View style={{ flex: 1 }}>
                <Input label="Supplier" value={supplier} onChangeText={setSupplier} />
              </View>
            </Row>
            <Row gap={10}>
              <View style={{ flex: 1.3 }}>
                <Input label="Bought on" value={purchaseDate} onChangeText={setPurchaseDate} placeholder="YYYY-MM-DD" keyboardType="numbers-and-punctuation" />
              </View>
              <View style={{ flex: 1 }}>
                <Input label="Warranty mo" value={warrantyMonths} onChangeText={(v) => setWarrantyMonths(v.replace(/\D/g, ""))} keyboardType="number-pad" />
              </View>
              <View style={{ flex: 1 }}>
                <Input label="Cost ₹" value={cost} onChangeText={(v) => setCost(moneyText(v))} keyboardType="decimal-pad" />
              </View>
            </Row>
            <Input
              label={`Product codes (${codeList.length}/${n})`}
              value={codes}
              onChangeText={(v) => setCodes(v.toUpperCase())}
              autoCapitalize="characters"
              multiline
              style={{ height: 96, textAlignVertical: "top", paddingTop: 12 }}
              placeholder="One per line. Leave blank to generate codes."
              error={codeList.length > 0 && codeList.length !== n ? `Enter ${n} code${n === 1 ? "" : "s"}, or leave it blank.` : undefined}
            />
          </>
        )}
        {mode === "move" && (
          <>
            <Row wrap gap={8}>
              {moveTo.map((b) => (
                <Chip key={b.id} label={b.name} selected={toBranch === b.id} onPress={() => setToBranch(b.id)} />
              ))}
            </Row>
            <Input
              label={`Product codes (optional${codeList.length ? `, ${codeList.length}/${n}` : ""})`}
              value={codes}
              onChangeText={(v) => setCodes(v.toUpperCase())}
              autoCapitalize="characters"
              multiline
              style={{ height: 80, textAlignVertical: "top", paddingTop: 12 }}
              placeholder="Leave blank to move the oldest units."
            />
            <Text style={T.small}>Units keep their product code and batch.</Text>
          </>
        )}
        <TextInput
          value={note}
          onChangeText={setNote}
          placeholder={mode === "stock_in" ? "Invoice / note (optional)" : mode === "move" ? "Note (optional)" : "Reason, e.g. damaged on arrival (optional)"}
          placeholderTextColor={C.subtle}
          style={{ height: 46, borderWidth: 1, borderColor: C.lineStrong, borderRadius: R.md, paddingHorizontal: 14, fontSize: 16, color: C.ink, backgroundColor: C.surface }}
        />
        <Button
          title={mode === "stock_in" ? `Receive ${n} into stock` : mode === "move" ? `Move ${n} to ${moveTo.find((b) => b.id === toBranch)?.name ?? "branch"}` : `Write off ${n}`}
          icon="check"
          size="lg"
          variant={mode === "stock_in" ? "success" : mode === "move" ? "primary" : "danger"}
          loading={adjust.isPending}
          missing={missing}
          onPress={() => adjust.mutate()}
        />
      </Card>

      {canEditDetails && (
        <>
      <SectionTitle title="Price & shelf" />
      <Card style={{ gap: 12 }}>
        <Row gap={10}>
          <View style={{ flex: 1 }}>
            <Input label="Sells at ₹" value={sell} onChangeText={(v) => setSell(moneyText(v))} keyboardType="decimal-pad" />
          </View>
          <View style={{ flex: 1 }}>
            <Input label="Low alert at" value={reorder} onChangeText={(v) => setReorder(v.replace(/\D/g, ""))} keyboardType="number-pad" />
          </View>
        </Row>
        <Input label="Shelf / bin" value={location} onChangeText={setLocation} placeholder="Drawer A3" />
        <Text style={T.small}>Cost {inr(item.costPrice)} · every change is kept in the audit log below.</Text>
        <Button title="Save" icon="save" variant="secondary" loading={save.isPending} onPress={() => save.mutate({ sellPrice: sell, reorderLevel: reorder || "0", location })} />
      </Card>
        </>
      )}

      {canEdit && (
        <>
      <Card>
        <Row style={{ justifyContent: "space-between" }}>
          <View style={{ flex: 1 }}>
            <Text style={T.bodyStrong}>Show in parts picker</Text>
            <Text style={T.small}>Turn off to retire an item; history is kept.</Text>
          </View>
          <Switch value={item.isActive} onValueChange={(v) => active.mutate(v)} trackColor={{ true: C.ok }} />
        </Row>
      </Card>

        </>
      )}

      <SectionTitle title={`Units · ${item.units.filter((u) => u.status === "in_stock").length} in stock`} />
      <Card style={{ paddingVertical: 4 }}>
        {item.units.length === 0 && <Text style={[T.small, { paddingVertical: 12 }]}>No coded units yet.</Text>}
        {item.untracked > 0 && <Text style={[T.small, { paddingVertical: 8 }]}>{item.untracked} older units have no product code.</Text>}
        {item.units.slice(0, 60).map((u, i) => (
          <Pressable key={u.id} onPress={() => router.push(`/inventory/trace?code=${encodeURIComponent(u.productCode)}`)} style={{ paddingVertical: 10, borderTopWidth: i ? 1 : 0, borderTopColor: C.line, flexDirection: "row", alignItems: "center", gap: 10 }}>
            <View style={{ flex: 1 }}>
              <Text style={T.mono}>{u.productCode}</Text>
              <Text style={T.small} numberOfLines={1}>
                {[u.batchNo && `Batch ${u.batchNo}`, u.supplier, u.warrantyMonths ? `${u.warrantyMonths} mo` : null, u.jobSheetNo].filter(Boolean).join(" · ")}
              </Text>
            </View>
            <Badge text={u.status === "in_stock" ? "IN STOCK" : u.status === "used" ? "USED" : "WRITTEN OFF"} tone={u.status === "in_stock" ? "ok" : u.status === "used" ? "info" : "neutral"} />
          </Pressable>
        ))}
      </Card>

      <SectionTitle title="Audit log" />
      <Card style={{ paddingVertical: 4 }}>
        {item.audit.length === 0 && <Text style={[T.small, { paddingVertical: 12 }]}>No changes logged.</Text>}
        {item.audit.map((a, i) => (
          <View key={a.id} style={{ paddingVertical: 10, borderTopWidth: i ? 1 : 0, borderTopColor: C.line }}>
            <Text style={T.body}>{a.summary}</Text>
            <Text style={T.small}>
              {a.author ?? "System"} · {exactTime(a.createdAt)}
            </Text>
          </View>
        ))}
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
    </KeyboardAvoid>
  );
}

function Stepper({ icon, onPress, label }: { icon: "plus" | "minus"; onPress: () => void; label: string }) {
  return (
    <Pressable accessibilityRole="button" accessibilityLabel={label} onPress={onPress} hitSlop={6} style={({ pressed }) => ({ width: 60, height: 60, borderRadius: 30, backgroundColor: "#E9E9E6", alignItems: "center", justifyContent: "center", opacity: pressed ? 0.7 : 1 })}>
      <Feather name={icon} size={26} color={C.ink} />
    </Pressable>
  );
}
