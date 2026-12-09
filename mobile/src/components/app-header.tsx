import { Feather } from "@expo/vector-icons";
import { router } from "expo-router";
import { Pressable, Text, View } from "react-native";
import { ROLE_LABEL } from "@/lib/api";
import { confirm, useHome } from "@/lib/hooks";
import { useSession } from "@/lib/session";
import { C, S, T } from "@/lib/theme";

function greeting() {
  const h = new Date().getHours();
  return h < 12 ? "Good morning" : h < 17 ? "Good afternoon" : "Good evening";
}

/** Big, plain header: who/where on one line, the headline number on the next. */
export function AppHeader({ headline, sub, right }: { headline: string; sub?: React.ReactNode; right?: React.ReactNode }) {
  const { me, signOut } = useSession();
  const home = useHome<{ notifications?: number }>();
  const unread = home.data?.notifications ?? 0;
  const where = me?.branches && me.branches.length > 1 ? `${me.branches.length} branches` : me?.branch?.name;
  const initials = (me?.name ?? "")
    .split(/\s+/)
    .slice(0, 2)
    .map((w) => w[0]?.toUpperCase())
    .join("");
  return (
    <View style={{ paddingTop: S.md, paddingBottom: S.lg, gap: 6 }}>
      <View style={{ flexDirection: "row", alignItems: "center", justifyContent: "space-between" }}>
        <Text style={T.small}>
          {greeting()}, {me?.name.split(" ")[0]}
          {where ? ` · ${where}` : ""}
          {me && me.role !== "technician" && me.role !== "front_desk" ? ` · ${ROLE_LABEL[me.role]}` : ""}
        </Text>
        <View style={{ flexDirection: "row", alignItems: "center", gap: 10 }}>
          {right}
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={unread ? `Notifications, ${unread} unread` : "Notifications"}
            hitSlop={8}
            onPress={() => router.push("/notifications")}
            style={{ width: 40, height: 40, borderRadius: 20, backgroundColor: "#ECECE9", alignItems: "center", justifyContent: "center" }}
          >
            <Feather name="bell" size={18} color={C.ink} />
            {unread > 0 && (
              <View style={{ position: "absolute", top: -3, right: -3, minWidth: 18, height: 18, paddingHorizontal: 4, borderRadius: 9, backgroundColor: C.accent, alignItems: "center", justifyContent: "center", borderWidth: 2, borderColor: C.bg }}>
                <Text style={{ color: "#FFF", fontSize: 10.5, fontWeight: "800" }}>{unread > 9 ? "9+" : unread}</Text>
              </View>
            )}
          </Pressable>
          <Pressable
            accessibilityRole="button"
            accessibilityLabel="Account and sign out"
            hitSlop={8}
            onPress={async () => {
              if (await confirm("Sign out?", `Signed in as ${me?.name}.`, "Sign out", true)) await signOut();
            }}
            style={{ width: 40, height: 40, borderRadius: 20, backgroundColor: C.ink, alignItems: "center", justifyContent: "center" }}
          >
            <Text style={{ color: "#FFF", fontWeight: "700", fontSize: 14 }}>{initials}</Text>
          </Pressable>
        </View>
      </View>
      <Text style={T.hero}>{headline}</Text>
      {sub}
    </View>
  );
}
