import { LockKeyhole } from "lucide-react";
import Link from "next/link";
import { Logo } from "@/components/brand/logo";
import { ButtonLink } from "@/components/ui/button";
import { branchAddress, getPublicBranches, telHref } from "@/server/queries/branches";

export default async function PublicLayout({ children }: { children: React.ReactNode }) {
  const branches = await getPublicBranches();

  return (
    <div className="flex min-h-full flex-1 flex-col bg-canvas">
      <header className="sticky top-0 z-30 border-b border-line/60 bg-canvas/80 backdrop-blur-xl">
        <div className="mx-auto flex h-16 max-w-6xl items-center justify-between gap-6 px-4 sm:px-6">
          <Logo height={30} />
          <nav className="hidden items-center gap-1 text-[14px] text-ink-2 md:flex">
            <Link href="/#iphone" className="rounded-full px-3.5 py-2 hover:bg-black/[0.04]">iPhone repair</Link>
            <Link href="/#services" className="rounded-full px-3.5 py-2 hover:bg-black/[0.04]">All services</Link>
            <Link href="/#faq" className="rounded-full px-3.5 py-2 hover:bg-black/[0.04]">FAQ</Link>
            <Link href="/#branches" className="rounded-full px-3.5 py-2 hover:bg-black/[0.04]">Branches</Link>
          </nav>
          <div className="flex items-center gap-4">
            <Link
              href="/login"
              className="hidden items-center gap-1.5 text-[12.5px] text-muted transition-colors hover:text-ink sm:inline-flex"
            >
              <LockKeyhole className="size-3.5" strokeWidth={1.8} />
              For Employees
            </Link>
            <ButtonLink href="/status" size="sm">Know your Service status</ButtonLink>
          </div>
        </div>
      </header>

      <main className="flex-1">{children}</main>

      <footer className="border-t border-line/70 bg-surface">
        <div className="mx-auto grid max-w-6xl gap-10 px-4 py-14 sm:px-6 md:grid-cols-[1.2fr_2fr]">
          <div>
            <Logo height={38} />
            <p className="mt-4 max-w-xs text-[14px] leading-relaxed text-muted">
              Trusted mobile experts for iPhone, iPad, Android and laptop repairs in Chennai.
            </p>
          </div>
          <div className="grid gap-8 sm:grid-cols-2">
            {branches.map((b) => (
              <div key={b.id} className="text-[14px]">
                <p className="font-semibold">{b.name}</p>
                {b.displayName && <p className="text-muted">{b.displayName}</p>}
                {branchAddress(b) && <p className="mt-2 leading-relaxed text-muted">{branchAddress(b)}</p>}
                <div className="mt-2 flex flex-col gap-0.5">
                  {[b.phone, b.altPhone].filter(Boolean).map((p) => (
                    <a key={p} href={telHref(p!)} className="w-fit text-ink-2 hover:text-ink">
                      {p}
                    </a>
                  ))}
                </div>
              </div>
            ))}
          </div>
        </div>
        <div className="border-t border-line/70">
          <div className="mx-auto flex max-w-6xl flex-wrap items-center justify-between gap-3 px-4 py-5 text-[12px] text-muted sm:px-6">
            <p>© <Year /> Speed Mobiles · speedmobileservice.in</p>
            <Link href="/login" className="hover:text-ink">Staff sign in</Link>
          </div>
          <p className="mx-auto max-w-6xl px-4 pb-6 text-[11px] leading-relaxed text-subtle sm:px-6">
            Speed Mobiles is an independent repair service and is not affiliated with, authorised or endorsed by Apple Inc.
            iPhone, iPad, Apple Watch, MacBook, Face ID and iOS are trademarks of Apple Inc., used here only to describe the
            devices we repair.
          </p>
        </div>
      </footer>
    </div>
  );
}

async function Year() {
  "use cache";
  return new Date().getFullYear();
}
