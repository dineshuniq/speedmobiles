import { Pressable, Text, View } from "react-native";
import { confirm } from "@/lib/hooks";
import { useSession } from "@/lib/session";
import { C, S, T } from "@/lib/theme";

function greeting() {
  const h = new Date().getHours();
  return h < 12 ? "Good morning" : h < 17 ? "Good afternoon" : "Good evening";
}

/** Big, plain header: who/where on one line, the headline number on the next. */
export function AppHeader({ headline, sub, right }: { headline: string; sub?: React.ReactNode; right?: React.ReactNode }) {
  const { me, signOut } = useSession();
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
          {me?.branch ? ` · ${me.branch.name}` : ""}
        </Text>
        <View style={{ flexDirection: "row", alignItems: "center", gap: 10 }}>
          {right}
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
