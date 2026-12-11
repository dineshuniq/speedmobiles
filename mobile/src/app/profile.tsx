import Constants from "expo-constants";
import { router } from "expo-router";
import { ScrollView, Text, View } from "react-native";
import { Badge, Button, Card, KV, Row, SectionTitle } from "@/components/ui";
import { API_URL, ROLE_LABEL } from "@/lib/api";
import { confirm } from "@/lib/hooks";
import { useSession } from "@/lib/session";
import { C, S, T } from "@/lib/theme";

export default function ProfileScreen() {
  const { me, signOut } = useSession();

  if (!me) return null;

  const initials = me.name
    .split(/\s+/)
    .slice(0, 2)
    .map((w) => w[0]?.toUpperCase())
    .join("");
  const branchText = me.branches?.length
    ? me.branches.map((b) => b.name).join(", ")
    : (me.branch?.name ?? "All branches");
  const version = Constants.expoConfig?.version ?? "1.1.0";

  return (
    <ScrollView
      style={{ flex: 1, backgroundColor: C.bg }}
      contentContainerStyle={{ padding: S.xl, gap: S.md, paddingBottom: 60, maxWidth: 640, width: "100%", alignSelf: "center" }}
    >
      <Card style={{ flexDirection: "row", alignItems: "center", gap: 16 }}>
        <View style={{ width: 64, height: 64, borderRadius: 32, backgroundColor: C.ink, alignItems: "center", justifyContent: "center" }}>
          <Text style={{ color: "#FFF", fontWeight: "800", fontSize: 22 }}>{initials}</Text>
        </View>
        <View style={{ flex: 1, gap: 6 }}>
          <Text style={T.title}>{me.name}</Text>
          <Row gap={8}>
            <Badge text={ROLE_LABEL[me.role]} tone={me.role === "admin" ? "accent" : "neutral"} />
          </Row>
        </View>
      </Card>

      <SectionTitle title="Account" />
      <Card style={{ paddingVertical: 6 }}>
        <KV k="Role" v={ROLE_LABEL[me.role]} />
        <KV k={me.branches && me.branches.length > 1 ? "Branches" : "Branch"} v={branchText} />
        <KV k="App version" v={version} />
        <KV k="Server" v={API_URL.replace(/^https?:\/\//, "")} />
      </Card>

      {me.role === "admin" && (
        <>
          <SectionTitle title="Admin shortcuts" />
          <Card style={{ gap: 10 }}>
            <Row gap={10}>
              <Button title="Analytics" icon="bar-chart-2" variant="secondary" style={{ flex: 1 }} onPress={() => router.push("/analytics")} />
              <Button title="Action log" icon="list" variant="secondary" style={{ flex: 1 }} onPress={() => router.push("/action-log")} />
            </Row>
            <Row gap={10}>
              <Button title="QA desk" icon="shield" variant="secondary" style={{ flex: 1 }} onPress={() => router.push("/qa-desk")} />
              <Button title="Warranty" icon="award" variant="secondary" style={{ flex: 1 }} onPress={() => router.push("/warranty-search")} />
            </Row>
          </Card>
        </>
      )}

      <Button
        title="Log out"
        icon="log-out"
        variant="danger"
        size="lg"
        style={{ marginTop: S.lg }}
        onPress={async () => {
          if (await confirm("Log out?", `Signed in as ${me.name}.`, "Log out", true)) {
            await signOut();
          }
        }}
      />
    </ScrollView>
  );
}
