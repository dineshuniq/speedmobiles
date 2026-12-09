import type { Metadata } from "next";
import Link from "next/link";
import { ArrowUpRight, Building2, Users } from "lucide-react";
import { Card, CardHeader, PageHeader, Stat } from "@/components/ui/card";
import { formatINR } from "@/lib/utils";
import { getActor } from "@/server/access";
import { getAdminPulse } from "@/server/queries/admin";

export const metadata: Metadata = { title: "Admin" };

export default async function AdminHome() {
  await getActor("admin");
  const pulse = await getAdminPulse();
  const perBranch = pulse.branches;
  const staff = { front_desk: pulse.staff.frontDesk, technician: pulse.staff.technicians };
  const sum = (k: "open" | "ready" | "deliveredMonth") => pulse.totals[k];

  return (
    <>
      <PageHeader eyebrow="Admin" title="Overview" description="Across all branches." />

      <div className="mb-8 grid grid-cols-2 gap-4 md:grid-cols-4">
        <Stat label="Open jobs" value={sum("open")} />
        <Stat label="Ready for pickup" value={sum("ready")} />
        <Stat label="Delivered this month" value={sum("deliveredMonth")} />
        <Stat label="Active staff" value={(staff.front_desk ?? 0) + (staff.technician ?? 0)} hint={`${staff.front_desk ?? 0} front desk · ${staff.technician ?? 0} technicians`} />
      </div>

      <div className="grid gap-6 lg:grid-cols-[minmax(0,1fr)_340px]">
        <Card className="overflow-hidden">
          <CardHeader title="Branches" description="This month at a glance." />
          <table className="w-full border-t border-line/80 text-[14px]">
            <thead>
              <tr className="text-left text-[12px] text-muted">
                <th className="px-6 py-2.5 font-medium">Branch</th>
                <th className="px-3 py-2.5 text-right font-medium">Open</th>
                <th className="px-3 py-2.5 text-right font-medium">Ready</th>
                <th className="px-3 py-2.5 text-right font-medium">Delivered</th>
                <th className="px-6 py-2.5 text-right font-medium">Billed</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-line/80 border-t border-line/80">
              {perBranch.map((b) => (
                <tr key={b.id} className={b.isActive ? "" : "text-muted"}>
                  <td className="px-6 py-3.5 font-medium">
                    <Link href={`/settings/branches/${b.id}`} className="hover:underline">{b.name}</Link>
                  </td>
                  <td className="px-3 py-3.5 text-right tabular-nums">{b.open}</td>
                  <td className="px-3 py-3.5 text-right tabular-nums">{b.ready}</td>
                  <td className="px-3 py-3.5 text-right tabular-nums">{b.deliveredMonth}</td>
                  <td className="px-6 py-3.5 text-right tabular-nums">{formatINR(Number(b.billedMonth))}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </Card>

        <div className="flex flex-col gap-4">
          {[
            { href: "/settings/branches", icon: Building2, title: "Branches", body: "Addresses, job sheet numbering, invoice prefixes and printed terms." },
            { href: "/settings/staff", icon: Users, title: "Staff accounts", body: "Create, edit, deactivate Front Desk and Technician logins." },
            { href: "/desk", icon: ArrowUpRight, title: "Front desk", body: "Open the operational dashboard across all branches." },
          ].map(({ href, icon: Icon, title, body }) => (
            <Link key={href} href={href} className="group rounded-3xl border border-line/80 bg-surface p-6 shadow-soft transition-shadow hover:shadow-lift">
              <Icon className="size-5 text-ink-2" strokeWidth={1.7} />
              <p className="mt-4 text-[15px] font-semibold">{title}</p>
              <p className="mt-1 text-[13px] leading-relaxed text-muted">{body}</p>
            </Link>
          ))}
        </div>
      </div>
    </>
  );
}
