import { AppShell } from "@/components/staff/app-shell";
import { getActor } from "@/server/access";
import { DESK_ROLES } from "@/lib/permissions";

// Reads the session / request on every load, so this segment renders per request.
export const instant = false;
export default async function Layout({ children }: LayoutProps<"/desk">) {
  const actor = await getActor(...DESK_ROLES);
  return <AppShell actor={actor}>{children}</AppShell>;
}
