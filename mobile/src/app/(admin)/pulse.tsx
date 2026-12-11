import { Feather } from "@expo/vector-icons";
import { router } from "expo-router";
import { Pressable, RefreshControl, ScrollView, Text, View } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { AppHeader } from "@/components/app-header";
import { Button, Card, Row, SectionTitle } from "@/components/ui";
import { inr } from "@/lib/format";
import { confirm, useHome } from "@/lib/hooks";
import { useSession } from "@/lib/session";
import { C, R, S, T } from "@/lib/theme";

type Branch = { id: string; name: string; isActive: boolean; open: number; overdue: number; awaitingApproval: number; ready: number; unassigned: number; receivedToday: number; deliveredMonth: number; billedMonth: number };
type Pulse = {
  kind: "pulse";
  branches: Branch[];
  totals: Omit<Branch, "id" | "name" | "isActive">;
  staff: { frontDesk: number; technicians: number; managers?: number; admins: number };
};

/**
 * Pulse — exceptions first. An admin opens the app to learn "is anything stuck?",
 * so overdue / unassigned / awaiting-approval lead, totals follow.
 */
export default function PulseScreen() {
  const { me, signOut } = useSession();
  const { data, refetch, isRefetching } = useHome<Pulse>();
  const t = data?.totals;
  const issues = t ? t.overdue + t.unassigned + t.awaitingApproval : 0;
  const month = new Date().toLocaleDateString("en-IN", { month: "long" });

  return (
    <SafeAreaView edges={["top"]} style={{ flex: 1, backgroundColor: C.bg }}>
      <ScrollView
        contentContainerStyle={{ padding: S.xl, paddingBottom: 140, maxWidth: 860, width: "100%", alignSelf: "center" }}
        refreshControl={<RefreshControl refreshing={isRefetching} onRefresh={() => void refetch()} tintColor={C.ink} />}
      >
        <AppHeader headline={!t ? "Pulse" : issues ? `${issues} need attention` : "All running smoothly"} />
        <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 8, marginBottom: S.lg }}>
          <Button title="Analytics" icon="bar-chart-2" variant="secondary" size="sm" onPress={() => router.push("/analytics")} />
          <Button title="QA desk" icon="shield" variant="secondary" size="sm" onPress={() => router.push("/qa-desk")} />
          <Button title="Warranty" icon="award" variant="secondary" size="sm" onPress={() => router.push("/warranty-search")} />
          <Button title="Action log" icon="list" variant="secondary" size="sm" onPress={() => router.push("/action-log")} />
          <Button title="Profile" icon="user" variant="secondary" size="sm" onPress={() => router.push("/profile")} />
        </ScrollView>

        <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 10 }}>
          <Big label="Overdue" value={t?.overdue} alert={!!t?.overdue} />
          <Big label="Unassigned" value={t?.unassigned} alert={!!t?.unassigned} />
          <Big label="Need approval" value={t?.awaitingApproval} alert={!!t?.awaitingApproval} warn />
          <Big label="Ready to collect" value={t?.ready} good />
        </View>

        <Card style={{ marginTop: S.md, flexDirection: "row", justifyContent: "space-between" }}>
          <View>
            <Text style={T.small}>{month} · delivered</Text>
            <Text style={[T.title, { fontVariant: ["tabular-nums"] }]}>{t?.deliveredMonth ?? "–"}</Text>
          </View>
          <View style={{ alignItems: "flex-end" }}>
            <Text style={T.small}>{month} · billed</Text>
            <Text style={[T.title, { fontVariant: ["tabular-nums"] }]}>{t ? inr(t.billedMonth) : "–"}</Text>
          </View>
        </Card>

        <SectionTitle title="Branches" />
        <View style={{ gap: S.md }}>
          {data?.branches.map((b) => (
            <Card key={b.id} onPress={() => router.push(`/search?branch=${b.id}`)} style={{ gap: 14, opacity: b.isActive ? 1 : 0.55 }}>
              <Row style={{ justifyContent: "space-between" }}>
                <Text style={T.h2}>{b.name}</Text>
                <Row gap={6}>
                  <Text style={T.small}>{b.open} open</Text>
                  <Feather name="chevron-right" size={18} color={C.subtle} />
                </Row>
              </Row>
              <View style={{ flexDirection: "row", gap: 8 }}>
                <Mini label="Overdue" value={b.overdue} tone={b.overdue ? C.bad : undefined} />
                <Mini label="Unassigned" value={b.unassigned} tone={b.unassigned ? C.bad : undefined} />
                <Mini label="Approval" value={b.awaitingApproval} tone={b.awaitingApproval ? C.warn : undefined} />
                <Mini label="Ready" value={b.ready} tone={b.ready ? C.ok : undefined} />
              </View>
              <Text style={T.small}>
                {b.receivedToday} in today · {b.deliveredMonth} delivered this month · {inr(b.billedMonth)}
              </Text>
            </Card>
          ))}
        </View>

        <SectionTitle title="Team on duty" />
        <Pressable onPress={() => router.navigate("/team")}>
          <Card style={{ flexDirection: "row", justifyContent: "space-around" }}>
            <Count label="Front desk" value={data?.staff.frontDesk} />
            <Count label="Specialists" value={data?.staff.technicians} />
            <Count label="Managers" value={data?.staff.managers} />
            <Count label="Admins" value={data?.staff.admins} />
          </Card>
        </Pressable>

        <Row gap={10} style={{ marginTop: S.xl }}>
          <Button title="Profile" icon="user" variant="secondary" style={{ flex: 1 }} onPress={() => router.push("/profile")} />
          <Button
            title="Log out"
            icon="log-out"
            variant="danger"
            style={{ flex: 1 }}
            onPress={async () => {
              if (await confirm("Log out?", `Signed in as ${me?.name ?? "Admin"}.`, "Log out", true)) {
                await signOut();
              }
            }}
          />
        </Row>
      </ScrollView>
    </SafeAreaView>
  );
}

function Big({ label, value, alert, warn, good }: { label: string; value?: number; alert?: boolean; warn?: boolean; good?: boolean }) {
  const hot = alert && value;
  const bg = hot ? (warn ? C.warnSoft : C.badSoft) : good && value ? C.okSoft : C.surface;
  const fg = hot ? (warn ? C.warn : C.bad) : good && value ? C.ok : C.ink;
  return (
    <View style={{ flexGrow: 1, flexBasis: "45%", backgroundColor: bg, borderRadius: R.lg, padding: 16, borderWidth: 1, borderColor: hot ? "transparent" : C.line }}>
      <Text style={{ fontSize: 40, fontWeight: "800", color: fg, fontVariant: ["tabular-nums"], letterSpacing: -1 }}>{value ?? "–"}</Text>
      <Text style={{ fontSize: 14, fontWeight: "600", color: fg }}>{label}</Text>
    </View>
  );
}

function Mini({ label, value, tone }: { label: string; value: number; tone?: string }) {
  return (
    <View style={{ flex: 1, backgroundColor: C.bg, borderRadius: R.sm, paddingVertical: 10, alignItems: "center" }}>
      <Text style={{ fontSize: 22, fontWeight: "800", color: tone ?? C.ink, fontVariant: ["tabular-nums"] }}>{value}</Text>
      <Text style={{ fontSize: 11.5, color: C.muted, fontWeight: "600" }}>{label}</Text>
    </View>
  );
}

function Count({ label, value }: { label: string; value?: number }) {
  return (
    <View style={{ alignItems: "center" }}>
      <Text style={[T.title, { fontVariant: ["tabular-nums"] }]}>{value ?? "–"}</Text>
      <Text style={T.small}>{label}</Text>
    </View>
  );
}
