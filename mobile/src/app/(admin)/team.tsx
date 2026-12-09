import { Feather } from "@expo/vector-icons";
import { useQuery } from "@tanstack/react-query";
import { router } from "expo-router";
import { Pressable, RefreshControl, ScrollView, Text, View } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { AppHeader } from "@/components/app-header";
import { Badge, Button, Card, SectionTitle } from "@/components/ui";
import { api, type Role } from "@/lib/api";
import { C, S, T } from "@/lib/theme";

export type StaffRow = { id: string; name: string; email: string; phone: string | null; role: Role; banned: boolean | null; branchId: string | null; branchName: string | null; branchIds?: string[] };

const GROUPS: { role: Role; title: string }[] = [
  { role: "manager", title: "Managers" },
  { role: "technician", title: "Specialists" },
  { role: "front_desk", title: "Front desk" },
  { role: "admin", title: "Admins" },
];

export default function TeamScreen() {
  const { data = [], refetch, isRefetching } = useQuery({ queryKey: ["staff"], queryFn: () => api<StaffRow[]>("admin/staff") });
  const active = data.filter((s) => !s.banned).length;
  return (
    <SafeAreaView edges={["top"]} style={{ flex: 1, backgroundColor: C.bg }}>
      <ScrollView
        contentContainerStyle={{ padding: S.xl, paddingBottom: 140, maxWidth: 760, width: "100%", alignSelf: "center" }}
        refreshControl={<RefreshControl refreshing={isRefetching} onRefresh={() => void refetch()} tintColor={C.ink} />}
      >
        <AppHeader headline={`${active} active`} />
        <Button title="Add staff member" icon="user-plus" variant="primary" onPress={() => router.push("/staff/new")} />
        {GROUPS.map((g) => {
          const rows = data.filter((s) => s.role === g.role);
          if (!rows.length) return null;
          return (
            <View key={g.role}>
              <SectionTitle title={`${g.title} · ${rows.length}`} />
              <Card style={{ paddingVertical: 4 }}>
                {rows.map((s, i) => (
                  <Pressable
                    key={s.id}
                    disabled={g.role === "admin"}
                    onPress={() => router.push(`/staff/${s.id}`)}
                    accessibilityRole="button"
                    style={({ pressed }) => ({ flexDirection: "row", alignItems: "center", gap: 12, paddingVertical: 14, borderTopWidth: i ? 1 : 0, borderTopColor: C.line, opacity: s.banned ? 0.5 : pressed ? 0.7 : 1 })}
                  >
                    <View style={{ width: 40, height: 40, borderRadius: 20, backgroundColor: "#ECECE9", alignItems: "center", justifyContent: "center" }}>
                      <Text style={{ fontWeight: "700", color: C.ink2 }}>{s.name.split(" ").map((w) => w[0]).slice(0, 2).join("")}</Text>
                    </View>
                    <View style={{ flex: 1 }}>
                      <Text style={T.bodyStrong}>
                        {s.name}
                      </Text>
                      <Text style={T.small}>
                        {s.branchName ?? "All branches"}
                        {(s.branchIds?.length ?? 0) > 1 ? ` +${(s.branchIds?.length ?? 1) - 1}` : ""} · {s.email}
                      </Text>
                    </View>
                    {s.banned ? <Badge text="OFF" /> : null}
                    {g.role !== "admin" && <Feather name="chevron-right" size={18} color={C.subtle} />}
                  </Pressable>
                ))}
              </Card>
            </View>
          );
        })}
      </ScrollView>
    </SafeAreaView>
  );
}
