import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Stack, useLocalSearchParams } from "expo-router";
import { useState } from "react";
import { ScrollView, Switch, Text, View } from "react-native";
import { useToast } from "@/components/toast";
import { Button, Card, Input, KeyboardAvoid, KV, Row, SectionTitle } from "@/components/ui";
import { StaffAccess, type StaffRole } from "@/components/staff-access";
import { api, ApiError, ROLE_LABEL } from "@/lib/api";
import { makePassword } from "@/lib/format";
import { success } from "@/lib/haptics";
import { confirm } from "@/lib/hooks";
import { C, S, T } from "@/lib/theme";
import type { StaffRow } from "../(admin)/team";

const ROLE = ROLE_LABEL;

export default function StaffDetail() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const qc = useQueryClient();
  const toast = useToast();
  const { data = [] } = useQuery({ queryKey: ["staff"], queryFn: () => api<StaffRow[]>("admin/staff") });
  const s = data.find((x) => x.id === id);
  const [pw, setPw] = useState("");
  const branches = useQuery({ queryKey: ["branches-active"], queryFn: () => api<{ id: string; name: string }[]>("branches") });
  const [role, setRole] = useState<StaffRole | null>(null);
  const [picked, setPicked] = useState<string[] | null>(null);

  const run = useMutation({
    mutationFn: (v: { path: string; body: object; method?: string }) => api<{ message?: string }>(v.path ? `admin/staff/${id}/${v.path}` : `admin/staff/${id}`, { body: v.body, method: v.method }),
    onSuccess: (r) => {
      success();
      toast({ text: r.message ?? "Saved.", tone: "ok" });
      qc.invalidateQueries({ queryKey: ["staff"] });
      setPw("");
      setRole(null);
      setPicked(null);
    },
    onError: (e) => toast({ text: e instanceof ApiError ? e.message : "Couldn’t save.", tone: "bad" }),
  });

  if (!s) return null;
  const active = !s.banned;
  const branchIds = picked ?? s.branchIds ?? (s.branchId ? [s.branchId] : []);

  return (
    <KeyboardAvoid hasHeader style={{ backgroundColor: C.bg }}>
      <ScrollView style={{ flex: 1 }} contentContainerStyle={{ padding: S.xl, gap: S.md, paddingBottom: 60, maxWidth: 640, width: "100%", alignSelf: "center" }} keyboardShouldPersistTaps="handled" automaticallyAdjustKeyboardInsets>
      <Stack.Screen options={{ title: "" }} />
      <Text style={T.hero}>{s.name}</Text>
      <Text style={[T.body, { color: C.muted }]}>
        {ROLE[s.role]} · {s.branchName ?? "All branches"}
      </Text>

      <Card style={{ paddingVertical: 6 }}>
        <KV k="Login ID" v={s.email.replace("@speedmobiles.local", "")} />
        <KV k="Mobile" v={s.phone ?? "—"} />
      </Card>

      <SectionTitle title="Access" />
      <Card>
        <Row style={{ justifyContent: "space-between" }}>
          <View style={{ flex: 1 }}>
            <Text style={T.bodyStrong}>{active ? "Can sign in" : "Deactivated"}</Text>
            <Text style={T.small}>{active ? "Turning this off signs them out everywhere, immediately." : "History and assignments are kept."}</Text>
          </View>
          <Switch
            value={active}
            trackColor={{ true: C.ok }}
            onValueChange={async (on) => {
              if (!on && !(await confirm("Deactivate account?", `${s.name} will be signed out immediately.`, "Deactivate", true))) return;
              run.mutate({ path: "active", body: { active: on } });
            }}
          />
        </Row>
      </Card>

      {s.role !== "admin" && (
        <>
          <SectionTitle title="Role & branches" />
          <Card style={{ gap: 12 }}>
            <StaffAccess role={role ?? (s.role as StaffRole)} branchIds={branchIds} branches={branches.data ?? []} onRole={setRole} onBranches={setPicked} />
            <Button
              title="Save role & branches"
              icon="save"
              variant="secondary"
              missing={!branchIds.length ? "Choose a branch." : !role && !picked && "Nothing has changed yet."}
              loading={run.isPending}
              onPress={() => run.mutate({ path: "", method: "PATCH", body: { role: role ?? s.role, branchId: branchIds[0], branchIds } })}
            />
          </Card>
        </>
      )}

      <SectionTitle title="Reset password" />
      <Card style={{ gap: 12 }}>
        <Input value={pw} onChangeText={setPw} placeholder="New password (8+ characters)" autoCapitalize="none" autoCorrect={false} />
        <Row gap={10}>
          <Button title="Generate" icon="refresh-cw" variant="secondary" onPress={() => setPw(makePassword())} />
          <Button title="Set password" variant="primary" style={{ flex: 1 }} missing={pw.length < 8 && "The password needs at least 8 characters."} loading={run.isPending} onPress={() => run.mutate({ path: "password", body: { password: pw } })} />
        </Row>
        <Text style={T.small}>They’ll be signed out and must use the new password. Share it privately.</Text>
      </Card>
      <Text style={[T.small, { textAlign: "center", marginTop: S.lg }]}>Changing the role or branches signs them out. They sign in again to continue.</Text>
      </ScrollView>
    </KeyboardAvoid>
  );
}
