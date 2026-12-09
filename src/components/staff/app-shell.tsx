import { and, count, eq, isNull } from "drizzle-orm";
import { Bell } from "lucide-react";
import Link from "next/link";
import { db } from "@/db";
import { ticketTags } from "@/db/schema";
import { Logo } from "@/components/brand/logo";
import { ROLE_HOME, ROLE_LABEL } from "@/lib/permissions";
import type { Actor } from "@/server/access";
import { listActiveBranches } from "@/server/queries/branches";
import { lowStockCount } from "@/server/queries/inventory";
import { getQaQueue } from "@/server/queries/manager";
import { unreadCount } from "@/server/services/notifications";
import { NavLinks, type NavLink, type NavModule } from "./nav-links";
import { UserMenu } from "./user-menu";

/** Top navigation, grouped by module. Setup pages (branches, staff, devices, labels) live under Settings. */
async function navFor(actor: Actor): Promise<{ modules: NavModule[]; settings: NavLink | null }> {
  if (actor.role === "technician") {
    const [{ n }] = await db
      .select({ n: count() })
      .from(ticketTags)
      .where(and(eq(ticketTags.taggedUserId, actor.id), isNull(ticketTags.acknowledgedAt)));
    return {
      modules: [
        { href: "/tech", label: "My queue", exact: true },
        { href: "/tech/tagged", label: "Tagged", badge: n || undefined },
      ],
      settings: null,
    };
  }

  const supervisor = actor.role === "manager" || actor.role === "admin";
  const [qa, low] = await Promise.all([getQaQueue(actor.branchIds), supervisor ? lowStockCount(actor.branchIds) : 0]);
  const qaCount = actor.role === "front_desk" ? qa.filter((r) => r.createdById === actor.id).length : qa.length;
  const modules: NavModule[] = [
    { href: "/desk", label: "Dashboard", exact: true },
    {
      label: "Jobs",
      items: [
        { href: "/desk/tickets", label: "Job sheets", hint: "Every job, with search and filters" },
        { href: "/desk/tickets/new", label: "New job sheet", hint: "Book a device in" },
        { href: "/desk/qa", label: "QA desk", hint: "Repairs waiting for a quality check", badge: qaCount || undefined },
        { href: "/desk/warranty", label: "Warranty", hint: "Look up a past repair" },
      ],
    },
    { href: "/desk/customers", label: "Customers" },
  ];
  if (!supervisor) return { modules, settings: null };

  modules.push(
    {
      label: "Stock",
      items: [
        { href: "/manage/inventory", label: "Inventory", hint: "Parts by device model", badge: low || undefined },
        { href: "/manage/inventory/new", label: "Add stock", hint: "New item or batch" },
        { href: "/manage/inventory/trace", label: "Trace a code", hint: "Where a unit came from and went" },
        { href: "/manage/inventory/import", label: "Import Excel", hint: "Bulk add from a spreadsheet" },
        { href: "/manage/inventory/audit", label: "Stock audit log" },
      ],
    },
    {
      label: "Reports",
      items: [
        { href: "/manage", label: "Team", exact: true, hint: "Who is working on what" },
        { href: "/manage/analytics", label: "Analytics", hint: "Revenue, turnaround, ageing" },
        ...(actor.role === "admin"
          ? [
              { href: "/admin/finance", label: "Finance", hint: "Payments, dues, export" },
              { href: "/admin", label: "Business overview", exact: true, hint: "All branches at a glance" },
            ]
          : []),
        { href: "/manage/log", label: "Activity log", hint: "Every action, newest first" },
      ],
    },
  );
  return { modules, settings: { href: "/settings", label: "Settings" } };
}

export async function AppShell({ actor, children }: { actor: Actor; children: React.ReactNode }) {
  const [allBranches, unread, nav] = await Promise.all([listActiveBranches(), unreadCount(actor.id), navFor(actor)]);
  const mine = actor.branchIds === null ? null : allBranches.filter((b) => actor.branchIds!.includes(b.id));
  const branchLabel = mine === null ? "All branches" : mine.length > 1 ? `${mine.length} branches` : (mine[0]?.name ?? null);

  return (
    <div className="flex min-h-full flex-1 flex-col bg-canvas">
      <header className="no-print sticky top-0 z-30 border-b border-line/70 bg-surface/85 backdrop-blur-xl">
        <div className="mx-auto flex h-16 max-w-[1240px] items-center gap-3 px-4 sm:px-6 lg:gap-6">
          <Logo height={26} href={ROLE_HOME[actor.role]} />
          <NavLinks modules={nav.modules} settings={nav.settings} />
          <div className="flex items-center gap-1">
            <Link
              href="/notifications"
              aria-label={unread ? `${unread} unread notifications` : "Notifications"}
              className="relative grid size-9 place-items-center rounded-full text-ink-2 transition-colors hover:bg-black/[0.05]"
            >
              <Bell className="size-[18px]" />
              {unread ? (
                <span className="absolute -right-0.5 -top-0.5 grid h-[18px] min-w-[18px] place-items-center rounded-full bg-accent px-1 text-[11px] font-semibold text-white">
                  {unread > 99 ? "99+" : unread}
                </span>
              ) : null}
            </Link>
            <UserMenu name={actor.name} role={ROLE_LABEL[actor.role]} branch={branchLabel} />
          </div>
        </div>
      </header>
      <main className="mx-auto w-full max-w-[1240px] flex-1 px-4 py-10 sm:px-6">{children}</main>
    </div>
  );
}
