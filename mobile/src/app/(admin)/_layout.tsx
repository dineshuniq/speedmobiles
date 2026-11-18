import { Tabs } from "expo-router";
import { Dock } from "@/components/dock";
import { useHome } from "@/lib/hooks";

/** Admin app: oversight, not the repair floor — Pulse · Finance · Stock · Team · Branches. */
export default function AdminLayout() {
  const { data } = useHome<{ lowStock?: number }>();
  return (
    <Tabs
      screenOptions={{ headerShown: false }}
      tabBar={(p) => (
        <Dock
          {...p}
          items={[
            { route: "pulse", label: "Pulse", icon: "activity" },
            { route: "finance", label: "Finance", icon: "trending-up" },
            { route: "stock", label: "Stock", icon: "package", badge: data?.lowStock },
            { route: "team", label: "Team", icon: "users" },
            { route: "branches", label: "Branches", icon: "map-pin" },
          ]}
        />
      )}
    >
      <Tabs.Screen name="pulse" />
      <Tabs.Screen name="finance" />
      <Tabs.Screen name="stock" />
      <Tabs.Screen name="team" />
      <Tabs.Screen name="branches" />
    </Tabs>
  );
}
