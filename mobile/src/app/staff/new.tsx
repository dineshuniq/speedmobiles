import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { router } from "expo-router";
import { useState } from "react";
import { ScrollView, Text, View } from "react-native";
import { useToast } from "@/components/toast";
import { Button, Chip, Input, Label, Row } from "@/components/ui";
import { api, ApiError } from "@/lib/api";
import { makePassword } from "@/lib/format";
import { success } from "@/lib/haptics";
import { C, S, T } from "@/lib/theme";

type Branch = { id: string; name: string };

export default function NewStaff() {
  const qc = useQueryClient();
  const toast = useToast();
  const branches = useQuery({ queryKey: ["branches-active"], queryFn: () => api<Branch[]>("branches") });
  const [f, setF] = useState({ name: "", email: "", phone: "", role: "technician" as "technician" | "front_desk", branchId: "", password: makePassword() });
  const [errors, setErrors] = useState<Record<string, string[] | undefined>>({});
  const branchId = f.branchId || branches.data?.[0]?.id || "";

  const create = useMutation({
    mutationFn: () => api<{ id: string }>("admin/staff", { body: { ...f, branchId } }),
    onSuccess: () => {
      success();
      qc.invalidateQueries({ queryKey: ["staff"] });
      toast({ text: `Account created for ${f.name}. Share the password privately.`, tone: "ok" });
      router.back();
    },
    onError: (e) => {
      if (e instanceof ApiError) setErrors(e.errors ?? {});
      toast({ text: e instanceof ApiError ? e.message : "Couldn’t create account.", tone: "bad" });
    },
  });

  return (
    <ScrollView style={{ backgroundColor: C.bg }} contentContainerStyle={{ padding: S.xl, gap: S.lg, paddingBottom: 60, maxWidth: 640, width: "100%", alignSelf: "center" }} keyboardShouldPersistTaps="handled">
      <Label>Role</Label>
      <Row gap={8}>
        <Chip label="Specialist" icon="tool" selected={f.role === "technician"} onPress={() => setF({ ...f, role: "technician" })} />
        <Chip label="Front desk" icon="monitor" selected={f.role === "front_desk"} onPress={() => setF({ ...f, role: "front_desk" })} />
      </Row>
      <Input label="Full name" value={f.name} onChangeText={(v) => setF({ ...f, name: v })} autoCapitalize="words" error={errors.name?.[0]} />
      <Input label="Sign-in email" value={f.email} onChangeText={(v) => setF({ ...f, email: v })} autoCapitalize="none" keyboardType="email-address" error={errors.email?.[0]} />
      <Input label="Mobile (optional)" value={f.phone} onChangeText={(v) => setF({ ...f, phone: v })} keyboardType="phone-pad" />
      <Label>Branch</Label>
      <Row wrap gap={8}>
        {branches.data?.map((b) => (
          <Chip key={b.id} label={b.name} selected={branchId === b.id} onPress={() => setF({ ...f, branchId: b.id })} />
        ))}
      </Row>
      <View style={{ gap: 6 }}>
        <Input label="Temporary password" value={f.password} onChangeText={(v) => setF({ ...f, password: v })} autoCapitalize="none" autoCorrect={false} error={errors.password?.[0]} />
        <Text style={T.small}>Generated for you. Share it privately; they can be asked to change it.</Text>
      </View>
      <Button title="Create account" icon="user-plus" size="lg" loading={create.isPending} disabled={!f.name || !f.email || f.password.length < 8 || !branchId} onPress={() => create.mutate()} />
    </ScrollView>
  );
}
