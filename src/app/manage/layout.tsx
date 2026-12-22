import { STOCK_ROLES } from "@/lib/permissions";
import { AppShell } from "@/components/staff/app-shell";
import { getActor } from "@/server/access";

// Reads the session / request on every load, so this segment renders per request.
export const instant = false;
// Pages here guard their own roles: inventory is open to the front desk too, the rest to managers and admins.
export default async function Layout({ children }: LayoutProps<"/manage">) {
  const actor = await getActor(...STOCK_ROLES);
  return <AppShell actor={actor}>{children}</AppShell>;
}
