"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { cn } from "@/lib/utils";

export type NavItem = { href: string; label: string; exact?: boolean; badge?: number; divider?: boolean };

export function NavLinks({ items }: { items: NavItem[] }) {
  const path = usePathname();
  return (
    <nav className="-mx-1 flex min-w-0 items-center gap-0.5 overflow-x-auto text-[14px]">
      {items.map((it) => {
        const active = it.exact ? path === it.href : path === it.href || path.startsWith(it.href + "/");
        return (
          <div key={it.href} className="flex items-center">
            {it.divider && <span aria-hidden className="mx-2 h-4 w-px bg-line-strong" />}
            <Link
              href={it.href}
              className={cn(
                "inline-flex h-8 items-center gap-2 whitespace-nowrap rounded-full px-3.5 transition-colors",
                active ? "bg-ink text-white" : "text-ink-2 hover:bg-black/[0.05]",
              )}
            >
              {it.label}
              {it.badge ? (
                <span
                  className={cn(
                    "grid h-[18px] min-w-[18px] place-items-center rounded-full px-1 text-[11px] font-semibold",
                    active ? "bg-white text-ink" : "bg-accent text-white",
                  )}
                >
                  {it.badge}
                </span>
              ) : null}
            </Link>
          </div>
        );
      })}
    </nav>
  );
}
