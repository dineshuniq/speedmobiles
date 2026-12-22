import { useQuery } from "@tanstack/react-query";
import { Tabs } from "expo-router";
import { Dock } from "@/components/dock";
import { api, type QaRow } from "@/lib/api";
import { useHome } from "@/lib/hooks";

/** Front Desk app: Counter · QA · Jobs · New job (centre action) · Warranty · Stock. Route names stay unique across roles. */
export default function DeskLayout() {
  const { data } = useHome<{ counts?: { ready: number } }>();
  const qa = useQuery({ queryKey: ["qa"], queryFn: () => api<QaRow[]>("qa"), refetchInterval: 60_000 });
  return (
    <Tabs
      screenOptions={{ headerShown: false }}
      tabBar={(p) => (
        <Dock
          {...p}
          items={[
            { route: "counter", label: "Counter", icon: "home", badge: data?.counts?.ready },
            { route: "qa", label: "QA", icon: "shield", badge: qa.data?.length },
            { route: "jobs", label: "Jobs", icon: "list" },
            { route: "warranty", label: "Warranty", icon: "award" },
            { route: "desk-stock", label: "Stock", icon: "package" },
          ]}
          action={{ label: "New job", icon: "plus", href: "/new-job" }}
        />
      )}
    >
      <Tabs.Screen name="counter" />
      <Tabs.Screen name="qa" />
      <Tabs.Screen name="jobs" />
      <Tabs.Screen name="warranty" />
      <Tabs.Screen name="desk-stock" />
    </Tabs>
  );
}
