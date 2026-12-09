import { redirect } from "next/navigation";

/** Moved to Settings. */
export default async function Moved({ searchParams }: PageProps<"/manage/labels">) {
  const sp = await searchParams;
  const qs = new URLSearchParams(Object.entries(sp).filter((e): e is [string, string] => typeof e[1] === "string")).toString();
  redirect(`/settings/labels${qs ? `?${qs}` : ""}`);
}
