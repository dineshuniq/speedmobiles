import { Redirect } from "expo-router";
import { useSession } from "@/lib/session";

/** Each role lands on its own home: Bench, Counter, Team or Pulse. */
export default function Index() {
  const { me } = useSession();
  if (!me) return <Redirect href="/sign-in" />;
  if (me.role === "technician") return <Redirect href="/bench" />;
  if (me.role === "front_desk") return <Redirect href="/counter" />;
  if (me.role === "manager") return <Redirect href="/team" />;
  return <Redirect href="/pulse" />;
}
