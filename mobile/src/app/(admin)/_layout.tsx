import { Tabs } from "expo-router";
import { Dock } from "@/components/dock";

/** Admin app: oversight, not the repair floor — Pulse · Team · Branches. */
export default function AdminLayout() {
  return (
    <Tabs
      screenOptions={{ headerShown: false }}
      tabBar={(p) => (
        <Dock
          {...p}
          items={[
            { route: "pulse", label: "Pulse", icon: "activity" },
            { route: "team", label: "Team", icon: "users" },
            { route: "branches", label: "Branches", icon: "map-pin" },
          ]}
        />
      )}
    >
      <Tabs.Screen name="pulse" />
      <Tabs.Screen name="team" />
      <Tabs.Screen name="branches" />
    </Tabs>
  );
}
