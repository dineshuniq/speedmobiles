import type { Metadata } from "next";
import Link from "next/link";
import { eq } from "drizzle-orm";
import { notFound } from "next/navigation";
import { BranchForm } from "@/components/admin/branch-form";
import { ActionForm, SubmitButton } from "@/components/ui/action-form";
import { Card, CardHeader, PageHeader } from "@/components/ui/card";
import { db } from "@/db";
import { branches } from "@/db/schema";
import { deleteBranch, saveBranch } from "@/server/actions/admin";
import { getActor } from "@/server/access";

export const metadata: Metadata = { title: "Edit branch" };

export default async function EditBranchPage({ params }: PageProps<"/settings/branches/[id]">) {
  await getActor("admin");
  const { id } = await params;
  if (!/^[0-9a-f-]{36}$/i.test(id)) notFound();
  const b = await db.query.branches.findFirst({ where: eq(branches.id, id) });
  if (!b) notFound();

  return (
    <div className="mx-auto max-w-3xl">
      <Link href="/settings/branches" className="text-[13px] text-muted hover:text-ink">← Branches</Link>
      <div className="mt-3">
        <PageHeader title={b.name} description={b.displayName ?? undefined} />
      </div>
      <BranchForm action={saveBranch.bind(null, b.id)} values={b} submitLabel="Save changes" />
      <Card className="mt-6">
        <CardHeader title="Delete branch" description="Only possible for a branch with no job sheets or staff. Otherwise, untick “Active” above." />
        <div className="px-6 pb-6">
          <ActionForm action={deleteBranch.bind(null, b.id)} confirm={`Permanently delete the ${b.name} branch?`}>
            <SubmitButton variant="danger" size="sm">Delete branch</SubmitButton>
          </ActionForm>
        </div>
      </Card>
    </div>
  );
}
