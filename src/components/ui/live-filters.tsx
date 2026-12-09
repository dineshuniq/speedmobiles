"use client";

import { ChevronDown, Loader2, Search, X } from "lucide-react";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { createContext, useContext, useEffect, useRef, useState, useTransition } from "react";
import { cn } from "@/lib/utils";

/**
 * Live, URL-driven filters: every control writes to the query string with
 * router.replace (no history spam), so results update as you type and any
 * filtered view can be bookmarked or shared. Server pages read searchParams as before.
 */
const Ctx = createContext<{ set: (patch: Record<string, string | null>) => void; pending: boolean } | null>(null);

export function LiveFilters({ children, className }: { children: React.ReactNode; className?: string }) {
  const router = useRouter();
  const pathname = usePathname();
  const params = useSearchParams();
  const [pending, start] = useTransition();
  const set = (patch: Record<string, string | null>) => {
    const next = new URLSearchParams(params.toString());
    for (const [k, v] of Object.entries(patch)) {
      if (v == null || v === "") next.delete(k);
      else next.set(k, v);
    }
    const qs = next.toString();
    start(() => router.replace(qs ? `${pathname}?${qs}` : pathname, { scroll: false }));
  };
  return (
    <Ctx.Provider value={{ set, pending }}>
      <div className={cn("flex flex-wrap items-center gap-2", className)} aria-busy={pending}>
        {children}
      </div>
    </Ctx.Provider>
  );
}

function useFilters() {
  const c = useContext(Ctx);
  if (!c) throw new Error("Filter control outside <LiveFilters>");
  return c;
}

/** Search as you type (debounced). */
export function LiveSearch({ param = "q", placeholder, className }: { param?: string; placeholder: string; className?: string }) {
  const { set, pending } = useFilters();
  const params = useSearchParams();
  const [value, setValue] = useState(params.get(param) ?? "");
  const first = useRef(true);
  useEffect(() => {
    if (first.current) {
      first.current = false;
      return;
    }
    const t = setTimeout(() => set({ [param]: value.trim() || null }), 250);
    return () => clearTimeout(t);
    // eslint-disable-next-line react-hooks/exhaustive-deps -- debounce only on the typed value
  }, [value]);
  return (
    <div className={cn("relative min-w-[220px] flex-1", className)}>
      <Search className="pointer-events-none absolute top-1/2 left-4 size-4 -translate-y-1/2 text-subtle" />
      <input
        value={value}
        onChange={(e) => setValue(e.target.value)}
        placeholder={placeholder}
        aria-label={placeholder}
        className="h-11 w-full rounded-full border border-line bg-surface pr-10 pl-11 text-[14px] outline-none transition-[border-color,box-shadow] placeholder:text-subtle focus:border-ink/50 focus:ring-4 focus:ring-ink/[0.05]"
      />
      <span className="absolute top-1/2 right-3.5 -translate-y-1/2">
        {pending ? (
          <Loader2 className="size-4 animate-spin text-subtle" />
        ) : value ? (
          <button type="button" onClick={() => setValue("")} aria-label="Clear search" className="text-subtle hover:text-ink">
            <X className="size-4" />
          </button>
        ) : null}
      </span>
    </div>
  );
}

/** Pill chips for one parameter (single choice). */
export function FilterChips({ param, options, fallback }: { param: string; options: { value: string; label: string }[]; fallback: string }) {
  const { set } = useFilters();
  const current = useSearchParams().get(param) ?? fallback;
  return (
    <div className="flex flex-wrap gap-1 rounded-full bg-black/[0.04] p-1">
      {options.map((o) => (
        <button
          key={o.value}
          type="button"
          onClick={() => set({ [param]: o.value === fallback ? null : o.value })}
          aria-pressed={current === o.value}
          className={cn("h-8 rounded-full px-3.5 text-[13px] font-medium transition-colors", current === o.value ? "bg-surface text-ink shadow-sm" : "text-muted hover:text-ink")}
        >
          {o.label}
        </button>
      ))}
    </div>
  );
}

/** Compact select for one parameter; empty value clears it. */
export function FilterSelect({
  param,
  label,
  options,
  allLabel,
  allValue = "",
  fallback = "",
}: {
  param: string;
  label: string;
  options: { value: string; label: string }[];
  allLabel: string;
  /** Value the "all" option writes (use when the page has a non-"all" default). */
  allValue?: string;
  /** What the page shows when the param is absent. */
  fallback?: string;
}) {
  const { set } = useFilters();
  const current = useSearchParams().get(param) ?? fallback;
  const active = current !== allValue;
  return (
    <label className={cn("relative inline-flex h-9 items-center rounded-full border px-3.5 text-[13px]", active ? "border-ink bg-ink text-white" : "border-line bg-surface text-ink-2")}>
      <span className="sr-only">{label}</span>
      <select value={current} onChange={(e) => set({ [param]: e.target.value === fallback ? null : e.target.value })} className="cursor-pointer appearance-none bg-transparent pr-1 outline-none">
        <option value={allValue} className="text-ink">{allLabel}</option>
        {options.map((o) => (
          <option key={o.value} value={o.value} className="text-ink">
            {o.label}
          </option>
        ))}
      </select>
    </label>
  );
}

/** On/off toggle chip for a flag parameter (=1). */
export function FilterToggle({ param, label }: { param: string; label: string }) {
  const { set } = useFilters();
  const on = useSearchParams().get(param) === "1";
  return (
    <button
      type="button"
      onClick={() => set({ [param]: on ? null : "1" })}
      aria-pressed={on}
      className={cn("inline-flex h-9 items-center rounded-full border px-3.5 text-[13px] font-medium", on ? "border-ink bg-ink text-white" : "border-line bg-surface text-ink-2 hover:border-ink/40")}
    >
      {label}
    </button>
  );
}

/** from / to date pair (yyyy-mm-dd). */
export function FilterDateRange({ fromParam = "from", toParam = "to", extra }: { fromParam?: string; toParam?: string; extra?: Record<string, string> }) {
  const { set } = useFilters();
  const p = useSearchParams();
  const input = "h-9 rounded-full border border-line bg-surface px-3 text-[13px] text-ink-2 outline-none focus:border-ink/50";
  return (
    <div className="flex items-center gap-1.5 text-[13px] text-muted">
      <input type="date" aria-label="From date" defaultValue={p.get(fromParam) ?? ""} onChange={(e) => set({ [fromParam]: e.target.value || null, ...extra })} className={input} />
      <span>–</span>
      <input type="date" aria-label="To date" defaultValue={p.get(toParam) ?? ""} onChange={(e) => set({ [toParam]: e.target.value || null, ...extra })} className={input} />
    </div>
  );
}

/** Clears every listed parameter. */
export function ClearFilters({ params: keys }: { params: string[] }) {
  const { set } = useFilters();
  const p = useSearchParams();
  if (!keys.some((k) => p.get(k))) return null;
  return (
    <button type="button" onClick={() => set(Object.fromEntries(keys.map((k) => [k, null])))} className="h-9 px-2 text-[13px] font-medium text-muted hover:text-ink">
      Clear filters
    </button>
  );
}

/**
 * Pick one, several or all branches (?branch=id1,id2). Used on every branch-scoped
 * page so the choice works the same everywhere; only the viewer's branches are offered.
 */
export function FilterBranches({ branches, param = "branch" }: { branches: { id: string; name: string }[]; param?: string }) {
  const { set } = useFilters();
  const raw = useSearchParams().get(param) ?? "";
  const chosen = raw.split(",").filter((id) => branches.some((b) => b.id === id));
  const [open, setOpen] = useState(false);
  const box = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const close = (e: MouseEvent) => !box.current?.contains(e.target as Node) && setOpen(false);
    document.addEventListener("mousedown", close);
    return () => document.removeEventListener("mousedown", close);
  }, []);
  if (branches.length < 2) return null;
  const active = chosen.length > 0 && chosen.length < branches.length;
  const write = (ids: string[]) => set({ [param]: ids.length && ids.length < branches.length ? ids.join(",") : null });
  const label = !active ? "All my branches" : chosen.length === 1 ? branches.find((b) => b.id === chosen[0])!.name : `${chosen.length} branches`;
  return (
    <div ref={box} className="relative">
      <button
        type="button"
        onClick={() => setOpen((o) => !o)}
        aria-expanded={open}
        className={cn("inline-flex h-9 items-center gap-1.5 rounded-full border px-3.5 text-[13px]", active ? "border-ink bg-ink text-white" : "border-line bg-surface text-ink-2 hover:border-ink/40")}
      >
        {label}
        <ChevronDown className="size-3.5 opacity-70" />
      </button>
      {open && (
        <div className="absolute left-0 z-30 mt-1.5 w-64 rounded-2xl border border-line bg-surface p-1.5 shadow-lift">
          <label className="flex cursor-pointer items-center gap-2.5 rounded-xl px-3 py-2 text-[13px] font-medium hover:bg-black/[0.04]">
            <input type="checkbox" checked={!active} onChange={() => write([])} className="size-4 accent-[var(--color-ink)]" />
            All my branches
          </label>
          <div className="my-1 h-px bg-line" />
          {branches.map((b) => {
            const on = active && chosen.includes(b.id);
            return (
              <label key={b.id} className="flex cursor-pointer items-center gap-2.5 rounded-xl px-3 py-2 text-[13px] hover:bg-black/[0.04]">
                <input
                  type="checkbox"
                  checked={on}
                  onChange={() => write(on ? chosen.filter((x) => x !== b.id) : [...(active ? chosen : []), b.id])}
                  className="size-4 accent-[var(--color-ink)]"
                />
                {b.name}
              </label>
            );
          })}
        </div>
      )}
    </div>
  );
}
