import type { Metadata } from "next";
import Link from "next/link";
import { eq } from "drizzle-orm";
import { notFound } from "next/navigation";
import { ResetPasswordForm, StaffForm } from "@/components/admin/staff-forms";
import { ActionForm, SubmitButton } from "@/components/ui/action-form";
import { Card, CardHeader, PageHeader } from "@/components/ui/card";
import { Pill } from "@/components/ui/status";
import { db } from "@/db";
import { userBranches, users } from "@/db/schema";
import { deleteStaff, resetStaffPassword, setStaffActive, updateStaff } from "@/server/actions/admin";
import { getActor } from "@/server/access";
import { listAllBranches } from "@/server/queries/branches";

export const metadata: Metadata = { title: "Staff account" };

export default async function StaffDetailPage({ params, searchParams }: PageProps<"/settings/staff/[id]">) {
  await getActor("admin");
  const { id } = await params;
  const sp = await searchParams;
  const u = await db.query.users.findFirst({ where: eq(users.id, id) });
  if (!u || u.role === "admin") notFound();
  const [branches, assigned] = await Promise.all([listAllBranches(), db.select({ branchId: userBranches.branchId }).from(userBranches).where(eq(userBranches.userId, u.id))]);
  const branchIds = [...new Set([...(u.branchId ? [u.branchId] : []), ...assigned.map((a) => a.branchId)])];

  return (
    <div className="mx-auto max-w-2xl">
      <Link href="/settings/staff" className="text-[13px] text-muted hover:text-ink">← Staff</Link>
      <div className="mt-3">
        <PageHeader
          title={u.name}
          description={u.email}
          actions={u.banned ? <Pill tone="muted">Deactivated</Pill> : <Pill tone="ok">Active</Pill>}
        />
      </div>
      {sp.created === "1" && (
        <p className="mb-6 rounded-2xl bg-ok-soft px-5 py-3.5 text-[14px] text-ok">
          Account created. Share the email and temporary password with {u.name.split(" ")[0]} privately.
        </p>
      )}

      <div className="flex flex-col gap-6">
        <Card className="p-6 sm:p-7">
          <StaffForm
            action={updateStaff.bind(null, u.id)}
            branches={branches}
            values={{ name: u.name, email: u.email, phone: u.phone, role: u.role, branchId: u.branchId, branchIds }}
            submitLabel="Save changes"
          />
        </Card>

        <Card>
          <CardHeader title="Reset password" description="Signs them out everywhere." />
          <div className="px-6 pb-6">
            <ResetPasswordForm action={resetStaffPassword.bind(null, u.id)} />
          </div>
        </Card>

        <Card>
          <CardHeader
            title={u.banned ? "Reactivate account" : "Deactivate account"}
            description={u.banned ? "Allow this person to sign in again." : "Blocks sign-in immediately. History and assignments are kept."}
          />
          <div className="flex flex-wrap gap-3 px-6 pb-6">
            <ActionForm action={setStaffActive.bind(null, u.id, !!u.banned)}>
              <SubmitButton size="sm" variant={u.banned ? "primary" : "secondary"}>
                {u.banned ? "Reactivate" : "Deactivate"}
              </SubmitButton>
            </ActionForm>
            <ActionForm action={deleteStaff.bind(null, u.id)} confirm={`Permanently delete ${u.name}'s account? This can't be undone.`}>
              <SubmitButton size="sm" variant="danger">Delete permanently</SubmitButton>
            </ActionForm>
          </div>
        </Card>
      </div>
    </div>
  );
}
