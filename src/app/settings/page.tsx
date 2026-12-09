import type { Metadata } from "next";
import Link from "next/link";
import { ArrowUpRight } from "lucide-react";
import { SETTINGS_PAGES } from "@/components/settings/settings-nav";
import { PageHeader } from "@/components/ui/card";
import { getActor } from "@/server/access";

export const metadata: Metadata = { title: "Settings" };

export default async function SettingsHome() {
  const actor = await getActor("manager", "admin");
  const pages = SETTINGS_PAGES.filter((p) => actor.role === "admin" || !p.admin);
  return (
    <>
      <PageHeader eyebrow="Settings" title="Set up the shop" description="Everything that is configured once and used every day." />
      <div className="grid gap-4 sm:grid-cols-2">
        {pages.map((p) => {
          const Icon = p.icon;
          return (
            <Link key={p.href} href={p.href} className="group rounded-2xl border border-line/80 bg-surface p-6 shadow-soft transition-colors hover:border-ink/30">
              <div className="flex items-center justify-between">
                <span className="grid size-10 place-items-center rounded-xl bg-canvas"><Icon className="size-5 text-ink-2" /></span>
                <ArrowUpRight className="size-4 text-subtle transition-transform group-hover:-translate-y-0.5 group-hover:translate-x-0.5" />
              </div>
              <p className="mt-4 text-[16px] font-semibold">{p.label}</p>
              <p className="mt-1 text-[13px] text-muted">{p.hint}</p>
            </Link>
          );
        })}
      </div>
    </>
  );
}
