import { useQuery } from "@tanstack/react-query";
import { Tabs } from "expo-router";
import { Dock } from "@/components/dock";
import { api, type QaRow } from "@/lib/api";
import { useHome } from "@/lib/hooks";

/** Manager app: Team (home) · QA · New job (centre action) · Jobs · Stock. */
export default function ManageLayout() {
  const { data } = useHome<{ lowStock?: number }>();
  const qa = useQuery({ queryKey: ["qa"], queryFn: () => api<QaRow[]>("qa"), refetchInterval: 60_000 });
  return (
    <Tabs
      screenOptions={{ headerShown: false }}
      tabBar={(p) => (
        <Dock
          {...p}
          items={[
            { route: "team", label: "Team", icon: "users" },
            { route: "qa", label: "QA", icon: "shield", badge: qa.data?.length },
            { route: "jobs", label: "Jobs", icon: "list" },
            { route: "stock", label: "Stock", icon: "package", badge: data?.lowStock },
          ]}
          action={{ label: "New job", icon: "plus", href: "/new-job" }}
        />
      )}
    >
      <Tabs.Screen name="team" />
      <Tabs.Screen name="qa" />
      <Tabs.Screen name="jobs" />
      <Tabs.Screen name="stock" />
    </Tabs>
  );
}
