import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { router } from "expo-router";
import { useState } from "react";
import { ScrollView, Text, View } from "react-native";
import { useToast } from "@/components/toast";
import { StaffAccess, type StaffRole } from "@/components/staff-access";
import { Button, Input, KeyboardAvoid } from "@/components/ui";
import { api, ApiError } from "@/lib/api";
import { makePassword } from "@/lib/format";
import { success } from "@/lib/haptics";
import { C, S, T } from "@/lib/theme";

type Branch = { id: string; name: string };

export default function NewStaff() {
  const qc = useQueryClient();
  const toast = useToast();
  const branches = useQuery({ queryKey: ["branches-active"], queryFn: () => api<Branch[]>("branches") });
  const [f, setF] = useState({ name: "", email: "", phone: "", role: "technician" as StaffRole, password: makePassword() });
  const [picked, setPicked] = useState<string[] | null>(null);
  const [errors, setErrors] = useState<Record<string, string[] | undefined>>({});
  const branchIds = picked ?? (branches.data?.[0] ? [branches.data[0].id] : []);

  const create = useMutation({
    mutationFn: () => api<{ id: string }>("admin/staff", { body: { ...f, branchId: branchIds[0], branchIds } }),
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
    <KeyboardAvoid hasHeader style={{ backgroundColor: C.bg }}>
      <ScrollView style={{ flex: 1 }} contentContainerStyle={{ padding: S.xl, gap: S.lg, paddingBottom: 60, maxWidth: 640, width: "100%", alignSelf: "center" }} keyboardShouldPersistTaps="handled" automaticallyAdjustKeyboardInsets>
      <Input label="Full name" value={f.name} onChangeText={(v) => setF({ ...f, name: v })} autoCapitalize="words" error={errors.name?.[0]} />
      <Input label="Login ID or email" value={f.email} onChangeText={(v) => setF({ ...f, email: v })} autoCapitalize="none" keyboardType="email-address" error={errors.email?.[0]} />
      <Input label="Mobile (optional)" value={f.phone} onChangeText={(v) => setF({ ...f, phone: v })} keyboardType="phone-pad" error={errors.phone?.[0]} />
      <StaffAccess role={f.role} branchIds={branchIds} branches={branches.data ?? []} onRole={(role) => setF({ ...f, role })} onBranches={setPicked} />
      {errors.branchIds?.[0] && <Text style={{ color: C.bad, fontSize: 13 }}>{errors.branchIds[0]}</Text>}
      <View style={{ gap: 6 }}>
        <Input label="Temporary password" value={f.password} onChangeText={(v) => setF({ ...f, password: v })} autoCapitalize="none" autoCorrect={false} error={errors.password?.[0]} />
        <Text style={T.small}>Generated for you. Share it privately; they can be asked to change it.</Text>
      </View>
      <Button title="Create account" icon="user-plus" size="lg" loading={create.isPending} missing={!f.name ? "Enter the full name." : !f.email ? "Enter a login ID or email." : f.password.length < 8 ? "The password needs at least 8 characters." : !branchIds.length && "Choose a branch."} onPress={() => create.mutate()} />
      </ScrollView>
    </KeyboardAvoid>
  );
}
