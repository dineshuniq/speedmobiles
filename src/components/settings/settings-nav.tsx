"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { SETTINGS_PAGES } from "@/lib/settings-pages";
import { cn } from "@/lib/utils";

/** Side menu for Settings (wraps into a row of chips on small screens, never scrolls sideways). */
export function SettingsNav({ isAdmin }: { isAdmin: boolean }) {
  const path = usePathname();
  const pages = SETTINGS_PAGES.filter((p) => isAdmin || !p.admin);
  return (
    <nav aria-label="Settings" className="flex flex-wrap gap-1.5 lg:sticky lg:top-24 lg:flex-col lg:gap-0.5 lg:self-start">
      <p className="hidden px-3 pb-2 text-[11px] font-semibold uppercase tracking-[0.08em] text-subtle lg:block">Settings</p>
      {pages.map((p) => {
        const active = path === p.href || path.startsWith(p.href + "/");
        const Icon = p.icon;
        return (
          <Link
            key={p.href}
            href={p.href}
            aria-current={active ? "page" : undefined}
            className={cn(
              "inline-flex h-9 items-center gap-2.5 rounded-full px-3.5 text-[14px] transition-colors lg:h-10 lg:rounded-xl",
              active ? "bg-ink text-white" : "border border-line bg-surface text-ink-2 hover:border-ink/30 lg:border-transparent lg:bg-transparent lg:hover:bg-black/[0.04]",
            )}
          >
            <Icon className="size-4 opacity-80" />
            {p.label}
          </Link>
        );
      })}
    </nav>
  );
}
