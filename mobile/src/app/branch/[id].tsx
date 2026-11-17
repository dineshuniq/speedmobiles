import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useLocalSearchParams } from "expo-router";
import { useState } from "react";
import { ScrollView, Switch, Text, View } from "react-native";
import { useToast } from "@/components/toast";
import { Button, Card, Input, Row, SectionTitle } from "@/components/ui";
import { api, ApiError } from "@/lib/api";
import { success } from "@/lib/haptics";
import { C, S, T } from "@/lib/theme";
import type { BranchRow } from "../(admin)/branches";

/** Numbering + contact for one branch. Partial PATCH: untouched fields keep their values. */
export default function BranchDetail() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const { data = [] } = useQuery({ queryKey: ["branches"], queryFn: () => api<BranchRow[]>("admin/branches") });
  const b = data.find((x) => x.id === id);
  return b ? <BranchForm b={b} /> : null;
}

function BranchForm({ b }: { b: BranchRow }) {
  const id = b.id;
  const qc = useQueryClient();
  const toast = useToast();
  const [f, setF] = useState(() => ({
    jobSheetPrefix: b.jobSheetPrefix,
    jobSheetNextSeq: String(b.jobSheetNextSeq),
    invoicePrefix: b.invoicePrefix ?? "",
    invoiceNextSeq: String(b.invoiceNextSeq),
    phone: b.phone ?? "",
    altPhone: b.altPhone ?? "",
    isActive: b.isActive,
  }));
  const [errors, setErrors] = useState<Record<string, string[] | undefined>>({});

  const save = useMutation({
    mutationFn: () => api<{ message?: string }>(`admin/branches/${id}`, { method: "PATCH", body: f }),
    onSuccess: () => {
      success();
      setErrors({});
      toast({ text: "Branch saved.", tone: "ok" });
      qc.invalidateQueries({ queryKey: ["branches"] });
    },
    onError: (e) => {
      if (e instanceof ApiError) setErrors(e.errors ?? {});
      toast({ text: e instanceof ApiError ? e.message : "Couldn’t save.", tone: "bad" });
    },
  });

  const preview = `${f.jobSheetPrefix || "PREFIX"}/${f.jobSheetNextSeq || "1"}`;

  return (
    <ScrollView style={{ backgroundColor: C.bg }} contentContainerStyle={{ padding: S.xl, gap: S.md, paddingBottom: 60, maxWidth: 640, width: "100%", alignSelf: "center" }} keyboardShouldPersistTaps="handled">
      <Text style={T.hero}>{b.name}</Text>
      <Text style={[T.body, { color: C.muted }]}>{b.displayName ?? "Speed Mobiles"}</Text>

      <SectionTitle title="Job sheet numbering" />
      <Card style={{ gap: 14 }}>
        <View style={{ backgroundColor: C.bg, borderRadius: 12, padding: 14 }}>
          <Text style={T.small}>Next job sheet will be</Text>
          <Text style={{ fontSize: 24, fontWeight: "800", color: C.ink, fontVariant: ["tabular-nums"] }}>{preview}</Text>
        </View>
        <Row gap={10}>
          <View style={{ flex: 1.4 }}>
            <Input label="Prefix" value={f.jobSheetPrefix} onChangeText={(v) => setF({ ...f, jobSheetPrefix: v.toUpperCase().replace(/[^A-Z0-9]/g, "") })} autoCapitalize="characters" error={errors.jobSheetPrefix?.[0]} />
          </View>
          <View style={{ flex: 1 }}>
            <Input label="Next no." value={f.jobSheetNextSeq} onChangeText={(v) => setF({ ...f, jobSheetNextSeq: v.replace(/\D/g, "") })} keyboardType="number-pad" error={errors.jobSheetNextSeq?.[0]} />
          </View>
        </Row>
        <Row gap={10}>
          <View style={{ flex: 1.4 }}>
            <Input label="Invoice prefix" value={f.invoicePrefix} onChangeText={(v) => setF({ ...f, invoicePrefix: v.toUpperCase() })} autoCapitalize="characters" error={errors.invoicePrefix?.[0]} />
          </View>
          <View style={{ flex: 1 }}>
            <Input label="Next invoice" value={f.invoiceNextSeq} onChangeText={(v) => setF({ ...f, invoiceNextSeq: v.replace(/\D/g, "") })} keyboardType="number-pad" error={errors.invoiceNextSeq?.[0]} />
          </View>
        </Row>
      </Card>

      <SectionTitle title="Contact" />
      <Card style={{ gap: 14 }}>
        <Input label="Mobile" value={f.phone} onChangeText={(v) => setF({ ...f, phone: v })} keyboardType="phone-pad" />
        <Input label="Alternate number" value={f.altPhone} onChangeText={(v) => setF({ ...f, altPhone: v })} keyboardType="phone-pad" />
        <Row style={{ justifyContent: "space-between" }}>
          <View style={{ flex: 1 }}>
            <Text style={T.bodyStrong}>Active</Text>
            <Text style={T.small}>Accepting new job sheets and shown on the website.</Text>
          </View>
          <Switch value={f.isActive} onValueChange={(v) => setF({ ...f, isActive: v })} trackColor={{ true: C.ok }} />
        </Row>
      </Card>

      <Button title="Save branch" icon="save" size="lg" loading={save.isPending} onPress={() => save.mutate()} style={{ marginTop: S.md }} />
    </ScrollView>
  );
}
