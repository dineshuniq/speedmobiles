import { Tabs } from "expo-router";
import { Dock } from "@/components/dock";
import { useHome } from "@/lib/hooks";

/** Specialist app: Bench (home) · Scan (centre action) · Tagged. */
export default function TechLayout() {
  const { data } = useHome<{ taggedUnread?: number }>();
  return (
    <Tabs
      screenOptions={{ headerShown: false }}
      tabBar={(p) => (
        <Dock
          {...p}
          items={[
            { route: "bench", label: "Bench", icon: "layers" },
            { route: "tagged", label: "Tagged", icon: "at-sign", badge: data?.taggedUnread },
          ]}
          action={{ label: "Scan", icon: "maximize", href: "/scan" }}
        />
      )}
    >
      <Tabs.Screen name="bench" />
      <Tabs.Screen name="tagged" />
    </Tabs>
  );
}
