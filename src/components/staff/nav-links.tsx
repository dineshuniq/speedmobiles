"use client";

import { ChevronDown, Menu, Settings, X } from "lucide-react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import { cn } from "@/lib/utils";

export type NavLink = { href: string; label: string; exact?: boolean; badge?: number; hint?: string };
/** A top-level entry: a plain link, or a module that opens a menu of its pages. */
export type NavModule = NavLink | { label: string; items: NavLink[] };

const isGroup = (m: NavModule): m is { label: string; items: NavLink[] } => "items" in m;
const matches = (path: string, l: NavLink) => (l.exact ? path === l.href : path === l.href || path.startsWith(l.href + "/"));
/** The most specific link that matches (so /manage/inventory/audit lights "Audit log", not "Inventory"). */
function activeHref(path: string, links: NavLink[]) {
  return links.filter((l) => matches(path, l)).sort((a, b) => b.href.length - a.href.length)[0]?.href ?? null;
}
const sumBadges = (items: NavLink[]) => items.reduce((n, i) => n + (i.badge ?? 0), 0);

function Badge({ n, inverted }: { n?: number; inverted?: boolean }) {
  if (!n) return null;
  return (
    <span className={cn("grid h-[18px] min-w-[18px] place-items-center rounded-full px-1 text-[11px] font-semibold", inverted ? "bg-white text-ink" : "bg-accent text-white")}>
      {n > 99 ? "99+" : n}
    </span>
  );
}

/**
 * Staff navigation, grouped by module (Jobs, Stock, Reports…) so the bar never
 * overflows: each module opens a small menu on desktop; on narrow screens the
 * whole thing collapses into one menu sheet.
 */
export function NavLinks({ modules, settings }: { modules: NavModule[]; settings?: NavLink | null }) {
  const path = usePathname();
  const all = [...modules.flatMap((m) => (isGroup(m) ? m.items : [m])), ...(settings ? [settings] : [])];
  const current = activeHref(path, all);
  // Menus remember the page they were opened on, so navigating closes them.
  const [openState, setOpenState] = useState<{ label: string | null; sheet: boolean; at: string }>({ label: null, sheet: false, at: path });
  const fresh = openState.at === path;
  const open = fresh ? openState.label : null;
  const sheet = fresh && openState.sheet;
  const setOpen = (label: string | null) => setOpenState({ label, sheet: false, at: path });
  const setSheet = (fn: (s: boolean) => boolean) => setOpenState({ label: null, sheet: fn(sheet), at: path });
  const bar = useRef<HTMLDivElement>(null);

  // Close on outside click and Escape.
  useEffect(() => {
    const click = (e: MouseEvent) => !bar.current?.contains(e.target as Node) && setOpenState((s) => ({ ...s, label: null }));
    const key = (e: KeyboardEvent) => e.key === "Escape" && setOpenState((s) => ({ ...s, label: null, sheet: false }));
    document.addEventListener("mousedown", click);
    document.addEventListener("keydown", key);
    return () => {
      document.removeEventListener("mousedown", click);
      document.removeEventListener("keydown", key);
    };
  }, []);

  const pill = (active: boolean) =>
    cn(
      "inline-flex h-9 items-center gap-1.5 whitespace-nowrap rounded-full px-3.5 text-[14px] outline-none transition-colors focus-visible:ring-4 focus-visible:ring-ink/10",
      active ? "bg-ink text-white" : "text-ink-2 hover:bg-black/[0.05]",
    );

  return (
    <div ref={bar} className="flex min-w-0 flex-1 items-center">
      {/* Desktop: one pill per module */}
      <nav aria-label="Main" className="hidden items-center gap-0.5 lg:flex">
        {modules.map((m) => {
          if (!isGroup(m)) {
            const active = current === m.href;
            return (
              <Link key={m.href} href={m.href} className={pill(active)} aria-current={active ? "page" : undefined}>
                {m.label}
                <Badge n={m.badge} inverted={active} />
              </Link>
            );
          }
          const active = m.items.some((i) => i.href === current);
          const isOpen = open === m.label;
          return (
            <div key={m.label} className="relative">
              <button type="button" onClick={() => setOpen(isOpen ? null : m.label)} aria-expanded={isOpen} aria-haspopup="menu" className={pill(active)}>
                {m.label}
                <Badge n={sumBadges(m.items)} inverted={active} />
                <ChevronDown className={cn("size-3.5 opacity-70 transition-transform", isOpen && "rotate-180")} />
              </button>
              {isOpen && (
                <div role="menu" className="absolute left-0 top-full z-40 mt-2 w-72 rounded-2xl border border-line bg-surface p-1.5 shadow-lift">
                  {m.items.map((i) => (
                    <MenuItem key={i.href} link={i} active={i.href === current} />
                  ))}
                </div>
              )}
            </div>
          );
        })}
      </nav>

      {settings && (
        <Link
          href={settings.href}
          aria-label="Settings"
          title="Settings"
          className={cn(
            "ml-auto hidden size-9 place-items-center rounded-full transition-colors lg:grid",
            current === settings.href ? "bg-ink text-white" : "text-ink-2 hover:bg-black/[0.05]",
          )}
        >
          <Settings className="size-[18px]" />
        </Link>
      )}

      {/* Mobile / tablet: one button, one sheet */}
      <button
        type="button"
        onClick={() => setSheet((s) => !s)}
        aria-expanded={sheet}
        aria-label="Menu"
        className="ml-1 inline-flex h-9 items-center gap-2 rounded-full px-3 text-[14px] text-ink-2 hover:bg-black/[0.05] lg:hidden"
      >
        {sheet ? <X className="size-[18px]" /> : <Menu className="size-[18px]" />}
        <span className="max-w-[40vw] truncate">{all.find((l) => l.href === current)?.label ?? "Menu"}</span>
        <Badge n={sumBadges(all)} />
      </button>
      {sheet && (
        <div className="fixed inset-x-0 top-16 z-40 h-[calc(100dvh-4rem)] overflow-y-auto border-t border-line bg-surface lg:hidden">
          <nav aria-label="Main" className="mx-auto grid max-w-[640px] gap-6 px-4 py-6 sm:grid-cols-2">
            {[...modules, ...(settings ? [{ label: "Settings", items: [settings] }] : [])].map((m) =>
              isGroup(m) ? (
                <div key={m.label}>
                  <p className="mb-1.5 px-3 text-[11px] font-semibold uppercase tracking-[0.08em] text-subtle">{m.label}</p>
                  {m.items.map((i) => (
                    <MenuItem key={i.href} link={i} active={i.href === current} />
                  ))}
                </div>
              ) : (
                <div key={m.href}>
                  <MenuItem link={m} active={m.href === current} />
                </div>
              ),
            )}
          </nav>
        </div>
      )}
    </div>
  );
}

function MenuItem({ link, active }: { link: NavLink; active: boolean }) {
  return (
    <Link
      href={link.href}
      role="menuitem"
      aria-current={active ? "page" : undefined}
      className={cn("flex items-start gap-3 rounded-xl px-3 py-2.5 transition-colors", active ? "bg-ink text-white" : "hover:bg-black/[0.04]")}
    >
      <span className="min-w-0 flex-1">
        <span className="block text-[14px] font-medium">{link.label}</span>
        {link.hint && <span className={cn("block text-[12px]", active ? "text-white/70" : "text-muted")}>{link.hint}</span>}
      </span>
      <Badge n={link.badge} inverted={active} />
    </Link>
  );
}
