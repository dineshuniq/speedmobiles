import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { ActionLog, JobRows } from "@/components/manage/lists";
import { Card, CardHeader, PageHeader } from "@/components/ui/card";
import { ROLE_LABEL } from "@/lib/permissions";
import { getActor } from "@/server/access";
import { getActionLog, getStaffQueue, staffMember } from "@/server/queries/manager";

export const metadata: Metadata = { title: "Staff member" };

export default async function StaffDrillDown({ params }: PageProps<"/manage/staff/[id]">) {
  const actor = await getActor("manager", "admin");
  const { id } = await params;
  const member = await staffMember(id, actor.branchIds);
  if (!member) notFound();
  const [queue, log] = await Promise.all([getStaffQueue(id, actor.branchIds), getActionLog(actor.branchIds, { userId: id, limit: 120 })]);
  const isTech = member.role === "technician";

  return (
    <>
      <PageHeader eyebrow={`${ROLE_LABEL[member.role]} · ${member.branchName ?? "No branch"}`} title={member.name} description={member.email} />
      <div className="grid gap-6 xl:grid-cols-2">
        <Card className="overflow-hidden">
          <CardHeader title={isTech ? "Assigned jobs" : "Open jobs they booked"} description={`${queue.length} open`} />
          <JobRows rows={queue} empty="No open jobs." />
        </Card>
        <Card className="overflow-hidden">
          <CardHeader title="What they did" description="Their recent actions." />
          <ActionLog rows={log} showAuthor={false} />
        </Card>
      </div>
    </>
  );
}
