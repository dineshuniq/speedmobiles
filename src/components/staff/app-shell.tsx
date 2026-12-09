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
import { NavLinks, type NavItem } from "./nav-links";
import { UserMenu } from "./user-menu";

export async function AppShell({ actor, children }: { actor: Actor; children: React.ReactNode }) {
  const [allBranches, unread] = await Promise.all([listActiveBranches(), unreadCount(actor.id)]);
  const mine = actor.branchIds === null ? null : allBranches.filter((b) => actor.branchIds!.includes(b.id));
  const branchLabel = mine === null ? "All branches" : mine.length > 1 ? `${mine.length} branches` : (mine[0]?.name ?? null);

  let items: NavItem[] = [];
  if (actor.role === "technician") {
    const [{ n }] = await db
      .select({ n: count() })
      .from(ticketTags)
      .where(and(eq(ticketTags.taggedUserId, actor.id), isNull(ticketTags.acknowledgedAt)));
    items = [
      { href: "/tech", label: "My queue", exact: true },
      { href: "/tech/tagged", label: "Tagged", badge: n || undefined },
    ];
  } else {
    const qa = await getQaQueue(actor.branchIds);
    const qaCount = actor.role === "front_desk" ? qa.filter((r) => r.createdById === actor.id).length : qa.length;
    items = [
      { href: "/desk", label: "Dashboard", exact: true },
      { href: "/desk/tickets", label: "Job sheets" },
      { href: "/desk/qa", label: "QA desk", badge: qaCount || undefined },
      { href: "/desk/warranty", label: "Warranty" },
      { href: "/desk/customers", label: "Customers" },
    ];
    if (actor.role === "manager" || actor.role === "admin") {
      items.push(
        { href: "/manage", label: "Team", exact: true, divider: true },
        { href: "/manage/analytics", label: "Analytics" },
        { href: "/manage/inventory", label: "Inventory", badge: (await lowStockCount(actor.branchIds)) || undefined },
        { href: "/manage/labels", label: "Labels" },
      );
    }
    if (actor.role === "admin") {
      items.push(
        { href: "/admin", label: "Admin", exact: true, divider: true },
        { href: "/admin/finance", label: "Finance" },
        { href: "/admin/branches", label: "Branches" },
        { href: "/admin/staff", label: "Staff" },
      );
    }
  }

  return (
    <div className="flex min-h-full flex-1 flex-col bg-canvas">
      <header className="no-print sticky top-0 z-30 border-b border-line/70 bg-surface/85 backdrop-blur-xl">
        <div className="mx-auto flex h-16 max-w-[1240px] items-center gap-6 px-4 sm:px-6">
          <Logo height={26} href={ROLE_HOME[actor.role]} />
          <NavLinks items={items} />
          <div className="ml-auto flex items-center gap-2">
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
