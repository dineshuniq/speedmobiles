import { redirect } from "next/navigation";
import { requireRole } from "@/lib/auth";
import { ROLE_HOME } from "@/lib/permissions";

// Reads the session / request on every load, so this segment renders per request.
export const instant = false;
/** Post-login landing: send each role to its home. */
export default async function DashboardRedirect() {
  const { role } = await requireRole();
  redirect(ROLE_HOME[role]);
}
