"use client";

import { LogOut } from "lucide-react";
import { useRouter } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import { authClient } from "@/lib/auth-client";
import { initials } from "@/lib/utils";

export function UserMenu({ name, role, branch }: { name: string; role: string; branch: string | null }) {
  const [open, setOpen] = useState(false);
  const ref = useRef<HTMLDivElement>(null);
  const router = useRouter();

  useEffect(() => {
    const close = (e: MouseEvent) => !ref.current?.contains(e.target as Node) && setOpen(false);
    document.addEventListener("mousedown", close);
    return () => document.removeEventListener("mousedown", close);
  }, []);

  return (
    <div ref={ref} className="relative">
      <button
        type="button"
        onClick={() => setOpen((o) => !o)}
        className="flex items-center gap-3 rounded-full py-1 pr-1 pl-3 outline-none hover:bg-black/[0.04] focus-visible:ring-4 focus-visible:ring-ink/10"
        aria-expanded={open}
      >
        <span className="hidden text-right leading-tight sm:block">
          <span className="block text-[13px] font-medium">{name}</span>
          <span className="block text-[11px] text-muted">
            {role}
            {branch ? ` · ${branch}` : ""}
          </span>
        </span>
        <span className="grid size-8 place-items-center rounded-full bg-ink text-[12px] font-semibold text-white">{initials(name)}</span>
      </button>
      {open && (
        <div className="absolute right-0 mt-2 w-56 rounded-2xl border border-line bg-surface p-1.5 shadow-lift">
          <div className="px-3 py-2 sm:hidden">
            <p className="text-[13px] font-medium">{name}</p>
            <p className="text-[12px] text-muted">{role}</p>
          </div>
          <button
            type="button"
            onClick={async () => {
              await authClient.signOut();
              router.replace("/login");
              router.refresh();
            }}
            className="flex w-full items-center gap-2.5 rounded-xl px-3 py-2 text-left text-[14px] text-ink-2 hover:bg-black/[0.04]"
          >
            <LogOut className="size-4" />
            Sign out
          </button>
        </div>
      )}
    </div>
  );
}
