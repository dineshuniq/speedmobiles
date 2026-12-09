import { SettingsNav } from "@/components/settings/settings-nav";
import { AppShell } from "@/components/staff/app-shell";
import { getActor } from "@/server/access";

// Reads the session / request on every load, so this segment renders per request.
export const instant = false;
export default async function Layout({ children }: LayoutProps<"/settings">) {
  const actor = await getActor("manager", "admin");
  return (
    <AppShell actor={actor}>
      <div className="grid gap-6 lg:grid-cols-[210px_minmax(0,1fr)] lg:gap-10">
        <SettingsNav isAdmin={actor.role === "admin"} />
        <div className="min-w-0">{children}</div>
      </div>
    </AppShell>
  );
}
