import { AppShell } from "@/components/staff/app-shell";
import { getActor } from "@/server/access";

// Reads the session / request on every load, so this segment renders per request.
export const instant = false;
export default async function Layout({ children }: LayoutProps<"/desk">) {
  const actor = await getActor("front_desk", "admin");
  return <AppShell actor={actor}>{children}</AppShell>;
}
