import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { router } from "expo-router";
import { useState } from "react";
import { ScrollView, View } from "react-native";
import { useToast } from "@/components/toast";
import { Button, Chip, Input, KeyboardAvoid, Label, Row } from "@/components/ui";
import { DevicePicker } from "@/components/device-picker";
import { api, ApiError, type DeviceModel } from "@/lib/api";
import { moneyText } from "@/lib/format";
import { success } from "@/lib/haptics";
import { C, S } from "@/lib/theme";

const CATEGORIES = ["Display", "Battery", "Charging port", "Camera", "Speaker / mic", "Back glass", "Housing / frame", "Board / IC", "Keyboard / trackpad", "Accessory", "Device", "Other"];
const GRADES = ["Original", "OEM", "High copy", "Refurbished"];

/** Quick add: the essentials only; finer details live on the web admin. */
export default function NewInventoryItem() {
  const qc = useQueryClient();
  const toast = useToast();
  const branches = useQuery({ queryKey: ["branches-active"], queryFn: () => api<{ id: string; name: string }[]>("branches") });
  const [f, setF] = useState({ kind: "component" as "component" | "device", name: "", category: "Display", grade: "", brand: "", compatibleWith: "", costPrice: "", sellPrice: "", initialQuantity: "1", reorderLevel: "1", location: "", branchId: "", batchNo: "", supplier: "" });
  const [device, setDevice] = useState<DeviceModel | null>(null);
  const [errors, setErrors] = useState<Record<string, string[] | undefined>>({});
  const branchId = f.branchId || branches.data?.[0]?.id || "";
  const set = (k: keyof typeof f) => (v: string) => setF((x) => ({ ...x, [k]: v }));

  const create = useMutation({
    mutationFn: () => api<{ id: string }>("inventory", { body: { ...f, branchId, deviceModelId: device?.id ?? "" } }),
    onSuccess: (r) => {
      success();
      qc.invalidateQueries({ queryKey: ["inventory"] });
      qc.invalidateQueries({ queryKey: ["home"] });
      toast({ text: `${f.name} added.`, tone: "ok" });
      router.replace(`/inventory/${r.id}`);
    },
    onError: (e) => {
      if (e instanceof ApiError) setErrors(e.errors ?? {});
      toast({ text: e instanceof ApiError ? e.message : "Couldn’t add item.", tone: "bad" });
    },
  });

  return (
    <KeyboardAvoid hasHeader style={{ backgroundColor: C.bg }}>
      <ScrollView style={{ flex: 1 }} contentContainerStyle={{ padding: S.xl, gap: S.lg, paddingBottom: 60, maxWidth: 640, width: "100%", alignSelf: "center" }} keyboardShouldPersistTaps="handled" automaticallyAdjustKeyboardInsets>
      <Row gap={8}>
        <Chip label="Component" icon="cpu" selected={f.kind === "component"} onPress={() => setF({ ...f, kind: "component", category: f.category === "Device" ? "Display" : f.category })} />
        <Chip label="Device" icon="smartphone" selected={f.kind === "device"} onPress={() => setF({ ...f, kind: "device", category: "Device" })} />
      </Row>
      <Input label="Name" value={f.name} onChangeText={set("name")} placeholder={f.kind === "device" ? "iPhone 11 64GB (refurbished)" : "iPhone 13 display (OLED)"} error={errors.name?.[0]} />
      <Label>Category</Label>
      <Row wrap gap={8}>
        {CATEGORIES.map((c) => (
          <Chip key={c} label={c} selected={f.category === c} onPress={() => set("category")(c)} />
        ))}
      </Row>
      <DevicePicker value={device} onChange={setDevice} />
      <Input label="Also fits" value={f.compatibleWith} onChangeText={set("compatibleWith")} placeholder="iPhone 13, iPhone 13 Pro" />
      <Row gap={10}>
        <View style={{ flex: 1 }}>
          <Input label="Brand" value={f.brand} onChangeText={set("brand")} placeholder="Apple" />
        </View>
        <View style={{ flex: 1 }}>
          <Input label="Shelf / bin" value={f.location} onChangeText={set("location")} placeholder="Drawer A3" />
        </View>
      </Row>
      <Label>Grade</Label>
      <Row wrap gap={8}>
        {GRADES.map((g) => (
          <Chip key={g} label={g} selected={f.grade === g} onPress={() => set("grade")(f.grade === g ? "" : g)} />
        ))}
      </Row>
      <Row gap={10}>
        <View style={{ flex: 1 }}>
          <Input label="Cost ₹" value={f.costPrice} onChangeText={(v) => set("costPrice")(moneyText(v))} keyboardType="decimal-pad" />
        </View>
        <View style={{ flex: 1 }}>
          <Input label="Sells at ₹" value={f.sellPrice} onChangeText={(v) => set("sellPrice")(moneyText(v))} keyboardType="decimal-pad" />
        </View>
      </Row>
      <Row gap={10}>
        <View style={{ flex: 1 }}>
          <Input label="Opening stock" value={f.initialQuantity} onChangeText={(v) => set("initialQuantity")(v.replace(/\D/g, ""))} keyboardType="number-pad" />
        </View>
        <View style={{ flex: 1 }}>
          <Input label="Low alert at" value={f.reorderLevel} onChangeText={(v) => set("reorderLevel")(v.replace(/\D/g, ""))} keyboardType="number-pad" />
        </View>
      </Row>
      {Number(f.initialQuantity) > 0 && (
        <Row gap={10}>
          <View style={{ flex: 1 }}>
            <Input label="Batch no. *" value={f.batchNo} onChangeText={(v) => set("batchNo")(v.toUpperCase())} autoCapitalize="characters" error={errors.batchNo?.[0]} />
          </View>
          <View style={{ flex: 1 }}>
            <Input label="Supplier" value={f.supplier} onChangeText={set("supplier")} />
          </View>
        </Row>
      )}
      <Label>Branch</Label>
      <Row wrap gap={8}>
        {branches.data?.map((b) => (
          <Chip key={b.id} label={b.name} selected={branchId === b.id} onPress={() => set("branchId")(b.id)} />
        ))}
      </Row>
      <Button title="Add to stock" icon="plus" size="lg" loading={create.isPending} missing={f.name.trim().length < 2 ? "Enter the item name." : !branchId ? "Choose a branch." : Number(f.initialQuantity) > 0 && !f.batchNo.trim() && "Enter the batch number."} onPress={() => create.mutate()} />
      </ScrollView>
    </KeyboardAvoid>
  );
}
