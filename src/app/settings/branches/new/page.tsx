import type { Metadata } from "next";
import Link from "next/link";
import { BranchForm } from "@/components/admin/branch-form";
import { PageHeader } from "@/components/ui/card";
import { saveBranch } from "@/server/actions/admin";
import { getActor } from "@/server/access";

export const metadata: Metadata = { title: "New branch" };

export default async function NewBranchPage() {
  await getActor("admin");
  return (
    <div className="mx-auto max-w-3xl">
      <Link href="/settings/branches" className="text-[13px] text-muted hover:text-ink">← Branches</Link>
      <div className="mt-3">
        <PageHeader title="New branch" />
      </div>
      <BranchForm action={saveBranch.bind(null, null)} values={{ jobSheetNextSeq: 1, invoiceNextSeq: 1, website: "speedmobileservice.in" }} submitLabel="Create branch" />
    </div>
  );
}
