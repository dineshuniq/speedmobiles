import { redirect } from "next/navigation";

/** Moved to Settings. */
export default async function Moved({ params, searchParams }: PageProps<"/admin/staff/[[...rest]]">) {
  const [{ rest }, sp] = await Promise.all([params, searchParams]);
  const qs = new URLSearchParams(Object.entries(sp).filter((e): e is [string, string] => typeof e[1] === "string")).toString();
  redirect(`/settings/staff${rest?.length ? `/${rest.join("/")}` : ""}${qs ? `?${qs}` : ""}`);
}
