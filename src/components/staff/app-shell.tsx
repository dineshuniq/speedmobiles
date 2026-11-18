import { and, count, eq, isNull } from "drizzle-orm";
import { db } from "@/db";
import { branches, ticketTags } from "@/db/schema";
import { Logo } from "@/components/brand/logo";
import type { Actor } from "@/server/access";
import { lowStockCount } from "@/server/queries/inventory";
import { NavLinks, type NavItem } from "./nav-links";
import { UserMenu } from "./user-menu";

const ROLE_LABEL = { admin: "Administrator", front_desk: "Front Desk", technician: "Technician" } as const;

export async function AppShell({ actor, children }: { actor: Actor; children: React.ReactNode }) {
  const branch = actor.branchId
    ? await db.query.branches.findFirst({ where: eq(branches.id, actor.branchId), columns: { name: true } })
    : null;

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
    items = [
      { href: "/desk", label: "Dashboard", exact: true },
      { href: "/desk/tickets", label: "Job sheets" },
      { href: "/desk/customers", label: "Customers" },
    ];
    if (actor.role === "admin") {
      items.push(
        { href: "/admin", label: "Admin", exact: true, divider: true },
        { href: "/admin/finance", label: "Finance" },
        { href: "/admin/inventory", label: "Inventory", badge: (await lowStockCount()) || undefined },
        { href: "/admin/branches", label: "Branches" },
        { href: "/admin/staff", label: "Staff" },
      );
    }
  }

  return (
    <div className="flex min-h-full flex-1 flex-col bg-canvas">
      <header className="no-print sticky top-0 z-30 border-b border-line/70 bg-surface/85 backdrop-blur-xl">
        <div className="mx-auto flex h-16 max-w-[1240px] items-center gap-6 px-4 sm:px-6">
          <Logo height={26} href={actor.role === "technician" ? "/tech" : actor.role === "admin" ? "/admin" : "/desk"} />
          <NavLinks items={items} />
          <div className="ml-auto">
            <UserMenu name={actor.name} role={ROLE_LABEL[actor.role]} branch={branch?.name ?? (actor.role === "admin" ? "All branches" : null)} />
          </div>
        </div>
      </header>
      <main className="mx-auto w-full max-w-[1240px] flex-1 px-4 py-10 sm:px-6">{children}</main>
    </div>
  );
}
