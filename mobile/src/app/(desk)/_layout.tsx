import { Tabs } from "expo-router";
import { Dock } from "@/components/dock";
import { useHome } from "@/lib/hooks";

/** Front Desk app: Counter (home) · New job (centre action) · Jobs. */
export default function DeskLayout() {
  const { data } = useHome<{ counts?: { ready: number } }>();
  return (
    <Tabs
      screenOptions={{ headerShown: false }}
      tabBar={(p) => (
        <Dock
          {...p}
          items={[
            { route: "counter", label: "Counter", icon: "home", badge: data?.counts?.ready },
            { route: "jobs", label: "Jobs", icon: "list" },
          ]}
          action={{ label: "New job", icon: "plus", href: "/new-job" }}
        />
      )}
    >
      <Tabs.Screen name="counter" />
      <Tabs.Screen name="jobs" />
    </Tabs>
  );
}
