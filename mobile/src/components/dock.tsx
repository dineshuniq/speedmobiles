import { Feather } from "@expo/vector-icons";
import { router } from "expo-router";
import type { BottomTabBarProps } from "expo-router/tabs";
import { Pressable, Text, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { bump, tap } from "@/lib/haptics";
import { C, R, shadow } from "@/lib/theme";
import type { IconName } from "./ui";

export type DockItem = { route: string; label: string; icon: IconName; badge?: number };
export type DockAction = { label: string; icon: IconName; href: string };

/**
 * Thumb-zone dock: up to 4 destinations + one big centre action (Scan / New job).
 * Labels are always visible (no icon-only guessing), active item is a solid pill.
 */
export function Dock({ state, navigateToTab, items, action }: BottomTabBarProps & { items: DockItem[]; action?: DockAction }) {
  const insets = useSafeAreaInsets();
  const active = state.routes[state.index]?.name;
  const half = Math.ceil(items.length / 2);
  const left = action ? items.slice(0, half) : items;
  const right = action ? items.slice(half) : [];

  const tab = (it: DockItem) => {
    const on = active === it.route;
    return (
      <Pressable
        key={it.route}
        accessibilityRole="tab"
        accessibilityState={{ selected: on }}
        accessibilityLabel={it.badge ? `${it.label}, ${it.badge} new` : it.label}
        onPress={() => {
          tap();
          const key = state.routes.find((r) => r.name === it.route)?.key;
          if (!on && key) navigateToTab(key);
        }}
        style={{ flex: 1, alignItems: "center", justifyContent: "center", height: 58 }}
      >
        <View style={{ alignItems: "center", gap: 3, paddingHorizontal: items.length > 4 ? 8 : 14, paddingVertical: 6, borderRadius: R.md, backgroundColor: on ? "#ECECE9" : "transparent" }}>
          <View>
            <Feather name={it.icon} size={22} color={on ? C.ink : C.muted} />
            {!!it.badge && (
              <View style={{ position: "absolute", top: -6, right: -12, minWidth: 18, height: 18, paddingHorizontal: 4, borderRadius: 9, backgroundColor: C.accent, alignItems: "center", justifyContent: "center", borderWidth: 2, borderColor: C.surface }}>
                <Text style={{ color: "#FFF", fontSize: 10.5, fontWeight: "800" }}>{it.badge > 9 ? "9+" : it.badge}</Text>
              </View>
            )}
          </View>
          <Text style={{ fontSize: 11.5, fontWeight: on ? "700" : "600", color: on ? C.ink : C.muted }}>{it.label}</Text>
        </View>
      </Pressable>
    );
  };

  return (
    <View
      style={{
        flexDirection: "row",
        alignItems: "center",
        backgroundColor: C.surface,
        paddingBottom: Math.max(insets.bottom, 10),
        paddingTop: 6,
        paddingHorizontal: 8,
        borderTopWidth: 1,
        borderTopColor: C.line,
      }}
    >
      {left.map(tab)}
      {action && (
        <View style={{ flex: 1.15, alignItems: "center" }}>
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={action.label}
            onPress={() => {
              bump();
              router.push(action.href as never);
            }}
            style={({ pressed }) => [
              {
                width: 68,
                height: 68,
                marginTop: -28,
                borderRadius: 34,
                backgroundColor: C.accent,
                alignItems: "center",
                justifyContent: "center",
                borderWidth: 5,
                borderColor: C.bg,
                transform: [{ scale: pressed ? 0.94 : 1 }],
              },
              shadow,
            ]}
          >
            <Feather name={action.icon} size={28} color="#FFF" />
          </Pressable>
          <Text style={{ fontSize: 11.5, fontWeight: "700", color: C.ink, marginTop: 2 }}>{action.label}</Text>
        </View>
      )}
      {right.map(tab)}
    </View>
  );
}
