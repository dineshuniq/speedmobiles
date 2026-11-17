import {
  ArrowRight,
  BadgeCheck,
  BatteryCharging,
  Camera,
  Droplets,
  HardDrive,
  Laptop,
  LockKeyhole,
  MapPin,
  Phone,
  QrCode,
  ReceiptText,
  RefreshCw,
  ShieldCheck,
  Smartphone,
  Wifi,
  Wrench,
} from "lucide-react";
import { StatusLookupForm } from "@/components/public/status-lookup-form";
import { ButtonLink } from "@/components/ui/button";
import { branchAddress, getPublicBranches, telHref } from "@/server/queries/branches";

const SERVICES = [
  { icon: Smartphone, title: "Screen & display", body: "Cracked glass, touch faults, flicker or a black screen — restored to factory clarity." },
  { icon: BatteryCharging, title: "Battery & charging", body: "Fast-draining, swollen or overheating batteries, and charging ports that won't connect." },
  { icon: Droplets, title: "Water damage", body: "Careful board-level cleaning and recovery after spills, rain or a drop in the pool." },
  { icon: Camera, title: "Camera, audio & sensors", body: "Blurry cameras, Face ID, speakers, microphones and earpiece receivers." },
  { icon: RefreshCw, title: "Software & updates", body: "Boot loops, crashes, slow performance, OS updates and clean restores." },
  { icon: HardDrive, title: "Data recovery", body: "Recovering photos, contacts and files from devices that won't start." },
  { icon: Wifi, title: "Network & connectivity", body: "No signal, SIM not detected, Wi-Fi and Bluetooth faults." },
  { icon: Laptop, title: "MacBook & laptops", body: "Keyboards, batteries, displays and logic-board repairs for laptops and iPads." },
];

const PROMISES = [
  { icon: ReceiptText, title: "Clear estimates", body: "You approve the cost before we start. No surprises at the counter." },
  { icon: BadgeCheck, title: "Warranty on repairs", body: "Up to 6 months warranty, depending on the repair and part used." },
  { icon: ShieldCheck, title: "Tested before handover", body: "Every device goes through a functional checklist before and after repair." },
  { icon: LockKeyhole, title: "Your privacy, protected", body: "Passcodes are stored encrypted and erased within 5 days of delivery." },
];

const STEPS = [
  { n: "01", title: "Drop off", body: "Visit a branch. We check your device with you and hand you a job sheet with a QR code." },
  { n: "02", title: "Diagnose & repair", body: "Our technicians diagnose the fault. If anything changes, we call you before going ahead." },
  { n: "03", title: "Track & collect", body: "Scan the QR any time to see progress. When it says Done, it's ready for you." },
];

export default async function HomePage() {
  const branches = await getPublicBranches();

  return (
    <>
      {/* ── Hero ─────────────────────────────────────────────────────── */}
      <section className="relative overflow-hidden">
        <div
          aria-hidden
          className="pointer-events-none absolute -top-40 right-[-10%] h-[520px] w-[520px] rounded-full bg-speed opacity-[0.10] blur-[120px]"
        />
        <div className="mx-auto grid max-w-6xl items-center gap-14 px-4 pt-16 pb-20 sm:px-6 md:pt-24 md:pb-28 lg:grid-cols-[1.15fr_1fr]">
          <div>
            <p className="inline-flex items-center gap-2 rounded-full border border-line bg-surface px-3 py-1 text-[12px] font-medium text-ink-2">
              <span className="size-1.5 rounded-full bg-speed" />
              iPhone · iPad · Android · MacBook
            </p>
            <h1 className="mt-6 text-[44px] font-semibold leading-[1.04] tracking-[-0.035em] sm:text-[60px]">
              Revive your phone
              <br />
              <span className="text-muted">to perfection.</span>
            </h1>
            <p className="mt-6 max-w-lg text-[17px] leading-relaxed text-ink-2">
              Expert repairs in Tambaram and Pallavaram — honest estimates, quality parts and a warranty on every job.
            </p>
            <div className="mt-9 flex flex-wrap items-center gap-3">
              <ButtonLink href="/status" size="lg">
                Know your Service status
                <ArrowRight className="size-4" />
              </ButtonLink>
              <ButtonLink href="#branches" size="lg" variant="secondary">
                Visit a branch
              </ButtonLink>
            </div>
          </div>

          <div className="rounded-[28px] border border-line/80 bg-surface p-7 shadow-lift sm:p-8">
            <div className="mb-6 flex items-start gap-4">
              <span className="grid size-11 shrink-0 place-items-center rounded-2xl bg-canvas">
                <QrCode className="size-5 text-ink-2" />
              </span>
              <div>
                <h2 className="text-[17px] font-semibold tracking-[-0.01em]">Know your Service status</h2>
                <p className="mt-0.5 text-[13px] text-muted">Use the job sheet number printed on your receipt.</p>
              </div>
            </div>
            <StatusLookupForm compact />
          </div>
        </div>
      </section>

      {/* ── Services ─────────────────────────────────────────────────── */}
      <section id="services" className="scroll-mt-20 border-t border-line/60 bg-surface">
        <div className="mx-auto max-w-6xl px-4 py-20 sm:px-6 md:py-28">
          <SectionHeading eyebrow="Services" title="Everything your device needs." body="From a cracked screen to a board-level fault — diagnosed carefully and repaired properly." />
          <div className="mt-14 grid gap-px overflow-hidden rounded-3xl border border-line/80 bg-line/80 sm:grid-cols-2 lg:grid-cols-4">
            {SERVICES.map(({ icon: Icon, title, body }) => (
              <div key={title} className="group bg-surface p-7 transition-colors hover:bg-canvas/60">
                <Icon className="size-[22px] text-ink-2" strokeWidth={1.6} />
                <h3 className="mt-6 text-[15px] font-semibold tracking-[-0.01em]">{title}</h3>
                <p className="mt-2 text-[14px] leading-relaxed text-muted">{body}</p>
              </div>
            ))}
          </div>
        </div>
      </section>

      {/* ── Promise ──────────────────────────────────────────────────── */}
      <section className="border-t border-line/60">
        <div className="mx-auto max-w-6xl px-4 py-20 sm:px-6 md:py-28">
          <SectionHeading eyebrow="Our promise" title="Quality you can rely on." />
          <div className="mt-14 grid gap-10 sm:grid-cols-2 lg:grid-cols-4">
            {PROMISES.map(({ icon: Icon, title, body }) => (
              <div key={title}>
                <span className="grid size-10 place-items-center rounded-xl border border-line bg-surface">
                  <Icon className="size-[18px] text-ink-2" strokeWidth={1.7} />
                </span>
                <h3 className="mt-5 text-[15px] font-semibold tracking-[-0.01em]">{title}</h3>
                <p className="mt-2 text-[14px] leading-relaxed text-muted">{body}</p>
              </div>
            ))}
          </div>
        </div>
      </section>

      {/* ── How it works ─────────────────────────────────────────────── */}
      <section id="how-it-works" className="scroll-mt-20 border-t border-line/60 bg-surface">
        <div className="mx-auto max-w-6xl px-4 py-20 sm:px-6 md:py-28">
          <SectionHeading eyebrow="How it works" title="Simple, transparent, tracked." />
          <ol className="mt-14 grid gap-6 md:grid-cols-3">
            {STEPS.map((s) => (
              <li key={s.n} className="rounded-3xl border border-line/80 bg-canvas/50 p-8">
                <span className="font-mono text-[13px] text-subtle">{s.n}</span>
                <h3 className="mt-8 text-[19px] font-semibold tracking-[-0.015em]">{s.title}</h3>
                <p className="mt-2 text-[14px] leading-relaxed text-muted">{s.body}</p>
              </li>
            ))}
          </ol>
          <div className="mt-12 flex justify-center">
            <ButtonLink href="/status" size="lg">
              <Wrench className="size-4" />
              Track a repair
            </ButtonLink>
          </div>
        </div>
      </section>

      {/* ── Branches ─────────────────────────────────────────────────── */}
      <section id="branches" className="scroll-mt-20 border-t border-line/60">
        <div className="mx-auto max-w-6xl px-4 py-20 sm:px-6 md:py-28">
          <SectionHeading eyebrow="Branches" title="Walk in. We'll take it from here." />
          <div className="mt-14 grid gap-6 md:grid-cols-2">
            {branches.map((b) => (
              <article key={b.id} className="flex flex-col rounded-3xl border border-line/80 bg-surface p-8 shadow-soft">
                <p className="text-[12px] font-medium uppercase tracking-[0.08em] text-muted">{b.displayName ?? "Speed Mobiles"}</p>
                <h3 className="mt-2 text-[24px] font-semibold tracking-[-0.02em]">{b.name}</h3>
                {branchAddress(b) && (
                  <p className="mt-4 flex gap-2.5 text-[14px] leading-relaxed text-ink-2">
                    <MapPin className="mt-0.5 size-4 shrink-0 text-muted" strokeWidth={1.8} />
                    {branchAddress(b)}
                  </p>
                )}
                <div className="mt-auto flex flex-wrap gap-2 pt-7">
                  {[b.phone, b.altPhone].filter(Boolean).map((p) => (
                    <ButtonLink key={p} href={telHref(p!)} variant="secondary" size="sm">
                      <Phone className="size-3.5" />
                      {p}
                    </ButtonLink>
                  ))}
                  {b.mapUrl && (
                    <ButtonLink href={b.mapUrl} variant="ghost" size="sm" target="_blank" rel="noreferrer">
                      Directions
                    </ButtonLink>
                  )}
                </div>
              </article>
            ))}
          </div>
        </div>
      </section>
    </>
  );
}

function SectionHeading({ eyebrow, title, body }: { eyebrow: string; title: string; body?: string }) {
  return (
    <div className="max-w-2xl">
      <p className="text-[13px] font-medium text-accent">{eyebrow}</p>
      <h2 className="mt-3 text-[34px] font-semibold leading-[1.1] tracking-[-0.03em] sm:text-[42px]">{title}</h2>
      {body && <p className="mt-4 text-[17px] leading-relaxed text-muted">{body}</p>}
    </div>
  );
}
