import type { Metadata } from "next";
import Link from "next/link";
import { StaffForm } from "@/components/admin/staff-forms";
import { Card, PageHeader } from "@/components/ui/card";
import { createStaff } from "@/server/actions/admin";
import { getActor } from "@/server/access";
import { listActiveBranches } from "@/server/queries/branches";

export const metadata: Metadata = { title: "New staff account" };

export default async function NewStaffPage() {
  await getActor("admin");
  const branches = await listActiveBranches();
  return (
    <div className="mx-auto max-w-2xl">
      <Link href="/settings/staff" className="text-[13px] text-muted hover:text-ink">← Staff</Link>
      <div className="mt-3">
        <PageHeader title="New staff account" />
      </div>
      <Card className="p-6 sm:p-7">
        <StaffForm action={createStaff} branches={branches} withPassword submitLabel="Create account" />
      </Card>
    </div>
  );
}
