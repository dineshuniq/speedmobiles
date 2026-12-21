import { Feather } from "@expo/vector-icons";
import { useMutation, useQuery } from "@tanstack/react-query";
import { useState } from "react";
import { ActivityIndicator, Pressable, Text, TextInput, View } from "react-native";
import { api, ApiError, type DeviceModel } from "@/lib/api";
import { tap } from "@/lib/haptics";
import { C, R, T } from "@/lib/theme";
import { useDebounced } from "./job-search";
import { useToast } from "./toast";
import { Button, Chip, Input, Row } from "./ui";

/**
 * One device catalogue for intake and inventory: type to search, pick a match,
 * or add a new device inline (brand · type · model) when it isn't listed.
 */
export function DevicePicker({ value, onChange, canCreate = true, label = "Device from catalogue" }: {
  value: DeviceModel | null;
  onChange: (d: DeviceModel | null) => void;
  canCreate?: boolean;
  label?: string;
}) {
  const toast = useToast();
  const [q, setQ] = useState("");
  const [adding, setAdding] = useState(false);
  const [nd, setNd] = useState({ brand: "", deviceType: "Phone", model: "" });
  const dq = useDebounced(q.trim(), 250);
  const res = useQuery({ queryKey: ["devices", dq], queryFn: () => api<DeviceModel[]>(`devices?q=${encodeURIComponent(dq)}`), enabled: !value && dq.length >= 2 });
  const create = useMutation({
    mutationFn: () => api<{ device: Omit<DeviceModel, "label"> & { label?: string } }>("devices", { body: nd }),
    onSuccess: (r) => {
      const d = r.device;
      onChange({ ...d, label: d.label ?? `${d.brand} ${d.model}` });
      setAdding(false);
      setQ("");
    },
    onError: (e) => toast({ text: e instanceof ApiError ? e.message : "Couldn’t add the device.", tone: "bad" }),
  });

  if (value) {
    return (
      <View style={{ gap: 6 }}>
        <Text style={labelStyle}>{label}</Text>
        <View style={{ flexDirection: "row", alignItems: "center", gap: 10, padding: 12, borderRadius: R.md, backgroundColor: C.okSoft }}>
          <Feather name="smartphone" size={18} color={C.ok} />
          <View style={{ flex: 1 }}>
            <Text style={T.bodyStrong}>{value.label}</Text>
            <Text style={T.small}>
              {value.brand} · {value.deviceType}
            </Text>
          </View>
          <Pressable accessibilityLabel="Change device" hitSlop={8} onPress={() => onChange(null)}>
            <Feather name="x" size={20} color={C.muted} />
          </Pressable>
        </View>
      </View>
    );
  }

  return (
    <View style={{ gap: 8 }}>
      <Text style={labelStyle}>{label}</Text>
      <View style={{ flexDirection: "row", alignItems: "center", gap: 8, height: 50, borderRadius: R.md, borderWidth: 1, borderColor: C.lineStrong, backgroundColor: C.surface, paddingHorizontal: 12 }}>
        <Feather name="search" size={17} color={C.muted} />
        <TextInput
          value={q}
          onChangeText={setQ}
          placeholder="iPhone 13, Galaxy S23, MacBook Air M2…"
          placeholderTextColor={C.subtle}
          autoCorrect={false}
          style={{ flex: 1, fontSize: 16, color: C.ink, height: "100%" }}
          accessibilityLabel="Search devices"
        />
        {res.isFetching && <ActivityIndicator size="small" color={C.ink} />}
      </View>
      {res.data?.map((d) => (
        <Pressable
          key={d.id}
          onPress={() => {
            tap();
            onChange(d);
            setQ("");
          }}
          style={({ pressed }) => ({ padding: 12, borderRadius: R.md, backgroundColor: pressed ? "#ECECE9" : C.bg, flexDirection: "row", alignItems: "center", gap: 10 })}
        >
          <View style={{ flex: 1 }}>
            <Text style={T.bodyStrong}>{d.label}</Text>
            <Text style={T.small}>
              {d.brand} · {d.deviceType}
              {d.parts ? ` · ${d.parts} stock item${d.parts === 1 ? "" : "s"}` : ""}
            </Text>
          </View>
          <Feather name="plus-circle" size={18} color={C.ink2} />
        </Pressable>
      ))}
      {dq.length >= 2 && res.data?.length === 0 && <Text style={T.small}>No device matches “{dq}”.</Text>}
      {canCreate && !adding && (
        <Text
          style={{ color: C.info, fontWeight: "700", fontSize: 14 }}
          onPress={() => {
            setAdding(true);
            setNd((x) => ({ ...x, model: q.trim() }));
          }}
        >
          + Add a new device to the catalogue
        </Text>
      )}
      {adding && (
        <View style={{ gap: 10, padding: 12, borderRadius: R.md, backgroundColor: C.bg }}>
          <Input label="Brand" value={nd.brand} onChangeText={(v) => setNd({ ...nd, brand: v })} placeholder="Apple" />
          <Row wrap gap={6}>
            {["Phone", "iPhone", "iPad", "Tablet", "Laptop", "MacBook", "Watch"].map((t) => (
              <Chip key={t} label={t} selected={nd.deviceType === t} onPress={() => setNd({ ...nd, deviceType: t })} />
            ))}
          </Row>
          <Input label="Model" value={nd.model} onChangeText={(v) => setNd({ ...nd, model: v })} placeholder="13 Pro" />
          <Row gap={8}>
            <Button title="Cancel" variant="ghost" size="sm" onPress={() => setAdding(false)} />
            <Button title="Add device" icon="plus" size="sm" style={{ flex: 1 }} missing={(!nd.brand.trim() || !nd.model.trim()) && "Fill in the brand and model."} loading={create.isPending} onPress={() => create.mutate()} />
          </Row>
        </View>
      )}
    </View>
  );
}

const labelStyle = { fontSize: 13.5, fontWeight: "600" as const, color: C.ink2 };
