import { redirect } from "next/navigation";

/** Inventory moved to /manage/inventory (shared by managers and admins). */
export default async function OldInventory({ params }: PageProps<"/admin/inventory/[[...rest]]">) {
  const { rest } = await params;
  redirect(`/manage/inventory${rest?.length ? `/${rest.join("/")}` : ""}`);
}
