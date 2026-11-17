import {
  ArrowRight,
  BadgeCheck,
  BatteryCharging,
  Camera,
  Check,
  Cpu,
  Droplets,
  Layers,
  LockKeyhole,
  MapPin,
  Phone,
  PlugZap,
  ReceiptText,
  RefreshCw,
  ScanFace,
  ShieldCheck,
  Smartphone,
  Volume2,
  Zap,
} from "lucide-react";
import { Faq, faqJsonLd } from "@/components/public/faq";
import { ServiceMenu } from "@/components/public/service-menu";
import { ButtonLink } from "@/components/ui/button";
import { branchAddress, getPublicBranches, telHref } from "@/server/queries/branches";

/** The iPhone repairs we lead with — the issues customers walk in with most. */
const IPHONE_REPAIRS = [
  { icon: Smartphone, title: "Screen replacement", body: "Cracked glass, touch not working, lines on the screen or a black display. We bring back the colour and the touch." },
  { icon: BatteryCharging, title: "Battery replacement", body: "Draining fast, shutting down suddenly or showing a “Service” warning? A new battery gets you through the day again." },
  { icon: Volume2, title: "Speaker & earpiece", body: "Can’t hear the other person, muffled audio or a silent loudspeaker. Get clear calls back." },
  { icon: ScanFace, title: "Face ID & TrueDepth", body: "Face ID not available or won’t set up. We check the TrueDepth parts carefully before touching anything." },
  { icon: Camera, title: "Camera repair", body: "Blurry, shaking or black rear and front cameras, and cracked camera lenses." },
  { icon: PlugZap, title: "Charging port", body: "Cable feels loose, charging is slow or doesn’t start at all. We clean it, repair it or replace it." },
  { icon: Layers, title: "Back glass", body: "Shattered rear glass replaced cleanly, so your iPhone looks and feels like new." },
  { icon: Droplets, title: "Water damage", body: "Ultrasonic cleaning and board-level recovery after spills, rain or a drop in water." },
  { icon: Cpu, title: "Board-level repair", body: "No power, restarting on its own or no network. We repair the board itself, even when others say it can’t be done." },
  { icon: RefreshCw, title: "Software & iOS restore", body: "Stuck on the Apple logo, an update that failed or just a slow iPhone. We try to save your data first." },
];

const PROMISES = [
  { icon: ReceiptText, title: "Approve before we repair", body: "Every job starts with a clear estimate. If anything changes, we call you first." },
  { icon: BadgeCheck, title: "Up to 6 months warranty", body: "It’s written on your job sheet and covers the part we fitted and the work we did." },
  { icon: ShieldCheck, title: "Checked in, tested out", body: "We test touch, Face ID, cameras, speaker, mic, charging and earpiece with you at drop-off, and again before you take it home." },
  { icon: LockKeyhole, title: "Your data stays yours", body: "Passcodes are stored encrypted, seen only by your technician, and erased within 5 days of delivery." },
];

const STEPS = [
  { n: "01", title: "Drop off", body: "Walk into a branch. We check your iPhone with you and hand you a job sheet with a QR code." },
  { n: "02", title: "Diagnose & repair", body: "A specialist finds the real fault. You approve the estimate before any work begins." },
  { n: "03", title: "Track & collect", body: "Scan the QR any time to follow progress. When it says Done, it’s ready for you." },
];

export default async function HomePage() {
  // Lead with the iPhone-branded branch (Tambaram: "iPhone & iPad Repairs").
  const isIphone = (b: { displayName: string | null }) => /iphone/i.test(b.displayName ?? "");
  const branches = [...(await getPublicBranches())].sort((a, b) => Number(isIphone(b)) - Number(isIphone(a)));
  const tambaram = branches.find((b) => b.phone) ?? branches[0];

  return (
    <>
      {/* ── Hero: iPhone specialists ──────────────────────────────────── */}
      <section className="relative overflow-hidden">
        <div aria-hidden className="pointer-events-none absolute -top-48 right-[-12%] h-[620px] w-[620px] rounded-full bg-speed opacity-[0.12] blur-[130px]" />
        <div className="mx-auto grid max-w-6xl items-center gap-16 px-4 pt-14 pb-20 sm:px-6 md:pt-20 md:pb-28 lg:grid-cols-[1.2fr_1fr]">
          <div>
            <SpecialistBadge />
            <h1 className="mt-6 text-[46px] font-semibold leading-[1.02] tracking-[-0.04em] sm:text-[66px]">
              Your iPhone,
              <br />
              <span className="text-speed">repaired right.</span>
            </h1>
            <p className="mt-6 max-w-xl text-[18px] leading-relaxed text-ink-2">
              Cracked screen, weak battery, Face ID or camera trouble, even board faults. Our iPhone specialists find the real
              problem, fix it properly and test it before it’s back in your hand. Up to 6 months warranty on the repair.
            </p>
            <div className="mt-9 flex flex-wrap items-center gap-3">
              <ButtonLink href="#branches" size="lg">
                Visit a branch
                <ArrowRight className="size-4" />
              </ButtonLink>
              {tambaram?.phone && (
                <ButtonLink href={telHref(tambaram.phone)} size="lg" variant="secondary">
                  <Phone className="size-4" />
                  Call {tambaram.phone}
                </ButtonLink>
              )}
            </div>
            <ul className="mt-10 grid max-w-xl gap-x-6 gap-y-3 text-[14px] text-ink-2 sm:grid-cols-3">
              {["Up to 6 months warranty", "8-point test, in and out", "You approve every rupee"].map((t) => (
                <li key={t} className="flex items-center gap-2">
                  <span className="grid size-5 shrink-0 place-items-center rounded-full bg-ink text-white">
                    <Check className="size-3" strokeWidth={3} />
                  </span>
                  {t}
                </li>
              ))}
            </ul>
          </div>

          <PhoneShowcase />
        </div>
      </section>

      {/* ── iPhone repairs ─────────────────────────────────────────────── */}
      <section id="iphone" className="scroll-mt-20 border-t border-line/60 bg-surface">
        <div className="mx-auto max-w-6xl px-4 py-20 sm:px-6 md:py-28">
          <div className="flex flex-wrap items-end justify-between gap-6">
            <SectionHeading
              eyebrow="iPhone repair"
              title="Every iPhone fault, handled by specialists."
              body="New model or an older iPhone that’s still going strong, we’ll fix it. Often when others say to replace it."
            />
            <ButtonLink href="#branches" variant="secondary">Get an estimate</ButtonLink>
          </div>
          <div className="mt-14 grid gap-px overflow-hidden rounded-3xl border border-line/80 bg-line/80 sm:grid-cols-2 lg:grid-cols-5">
            {IPHONE_REPAIRS.map(({ icon: Icon, title, body }) => (
              <div key={title} className="bg-surface p-6 transition-colors hover:bg-canvas/60">
                <Icon className="size-[22px] text-ink-2" strokeWidth={1.6} />
                <h3 className="mt-5 text-[15px] font-semibold tracking-[-0.01em]">{title}</h3>
                <p className="mt-2 text-[13.5px] leading-relaxed text-muted">{body}</p>
              </div>
            ))}
          </div>
        </div>
      </section>

      {/* ── Why us ─────────────────────────────────────────────────────── */}
      <section className="border-t border-line/60">
        <div className="mx-auto max-w-6xl px-4 py-20 sm:px-6 md:py-28">
          <SectionHeading eyebrow="Why Speed Mobiles" title="Repairs you can trust with your iPhone." />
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

      {/* ── Full service menu ──────────────────────────────────────────── */}
      <section id="services" className="scroll-mt-20 border-t border-line/60 bg-surface">
        <div className="mx-auto max-w-6xl px-4 py-20 sm:px-6 md:py-28">
          <SectionHeading
            eyebrow="All services"
            title="Whatever happened, we’ve seen it before."
            body="Dropped it, got it wet, battery gone or just slow? Here’s everything we fix on your Apple devices, and Android phones too."
          />
          <ServiceMenu callHref={tambaram?.phone ? telHref(tambaram.phone) : undefined} />
        </div>
      </section>

      {/* ── How it works ───────────────────────────────────────────────── */}
      <section id="how-it-works" className="scroll-mt-20 border-t border-line/60">
        <div className="mx-auto max-w-6xl px-4 py-20 sm:px-6 md:py-28">
          <SectionHeading eyebrow="How it works" title="Simple, transparent, tracked." />
          <ol className="mt-14 grid gap-6 md:grid-cols-3">
            {STEPS.map((s) => (
              <li key={s.n} className="rounded-3xl border border-line/80 bg-surface p-8">
                <span className="font-mono text-[13px] text-subtle">{s.n}</span>
                <h3 className="mt-8 text-[19px] font-semibold tracking-[-0.015em]">{s.title}</h3>
                <p className="mt-2 text-[14px] leading-relaxed text-muted">{s.body}</p>
              </li>
            ))}
          </ol>
        </div>
      </section>

      {/* ── FAQ ────────────────────────────────────────────────────────── */}
      <section id="faq" className="scroll-mt-20 border-t border-line/60 bg-surface">
        <div className="mx-auto grid max-w-6xl gap-12 px-4 py-20 sm:px-6 md:py-28 lg:grid-cols-[1fr_1.6fr]">
          <div>
            <SectionHeading eyebrow="FAQ" title="Good questions. Straight answers." />
            <p className="mt-5 max-w-sm text-[15px] leading-relaxed text-muted">
              Still have a question? Just give us a call. We’re happy to explain anything before you hand over your phone.
            </p>
            {tambaram?.phone && (
              <ButtonLink href={telHref(tambaram.phone)} variant="secondary" className="mt-6">
                <Phone className="size-4" /> {tambaram.phone}
              </ButtonLink>
            )}
          </div>
          <Faq />
        </div>
        <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: JSON.stringify(faqJsonLd()) }} />
      </section>

      {/* ── Branches ───────────────────────────────────────────────────── */}
      <section id="branches" className="scroll-mt-20 border-t border-line/60">
        <div className="mx-auto max-w-6xl px-4 py-20 sm:px-6 md:py-28">
          <SectionHeading eyebrow="Branches" title="Walk in. We’ll take it from here." />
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

/** Illustrated phone showing a post-repair test report — mirrors our real 8-point checklist. */
function PhoneShowcase() {
  const checks = ["Display & touch", "Face ID", "Main camera", "Front camera", "Speaker", "Microphone", "Charging", "Earpiece"];
  return (
    <div className="relative mx-auto hidden w-full max-w-[380px] sm:block" aria-hidden>
      <div className="relative mx-auto w-[290px] rounded-[54px] bg-ink p-[11px] shadow-[0_40px_80px_-30px_rgb(0_0_0/0.45)]">
        <div className="relative overflow-hidden rounded-[44px] bg-canvas px-5 pt-12 pb-7">
          <div className="absolute top-3 left-1/2 h-[26px] w-[92px] -translate-x-1/2 rounded-full bg-ink" />
          <p className="text-[11px] font-medium uppercase tracking-[0.1em] text-muted">Repair report</p>
          <p className="mt-1 text-[19px] font-semibold tracking-[-0.02em]">iPhone 13</p>
          <p className="text-[12px] text-muted">Earpiece speaker replaced</p>
          <ul className="mt-5 divide-y divide-line rounded-2xl bg-surface px-4 shadow-soft">
            {checks.map((c) => (
              <li key={c} className="flex items-center justify-between py-[9px] text-[12.5px]">
                <span className="text-ink-2">{c}</span>
                <span className="grid size-[18px] place-items-center rounded-full bg-ok text-white">
                  <Check className="size-2.5" strokeWidth={3.5} />
                </span>
              </li>
            ))}
          </ul>
          <div className="mt-5 flex items-center justify-center gap-2 rounded-full bg-ink py-2.5 text-[12.5px] font-medium text-white">
            <span className="size-1.5 rounded-full bg-ok" />
            Passed · Ready for pickup
          </div>
        </div>
      </div>
      <div className="absolute -top-3 -left-2 rounded-2xl border border-line/80 bg-surface/95 px-4 py-3 shadow-lift backdrop-blur sm:-left-6">
        <p className="text-[11px] text-muted">Warranty</p>
        <p className="text-[15px] font-semibold tracking-[-0.01em]">Up to 6 months</p>
      </div>
      <div className="absolute right-0 bottom-20 rounded-2xl border border-line/80 bg-surface/95 px-4 py-3 shadow-lift backdrop-blur sm:-right-4">
        <p className="text-[11px] text-muted">Estimate approved</p>
        <p className="text-[15px] font-semibold tracking-[-0.01em]">Before any work</p>
      </div>
    </div>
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

/** Our own trust mark — deliberately not Apple branding (Speed Mobiles is independent). */
function SpecialistBadge() {
  return (
    <div className="inline-flex items-center gap-3 rounded-full border border-line bg-surface py-1.5 pr-4 pl-1.5 shadow-soft">
      <span className="grid size-8 place-items-center rounded-full bg-speed text-white shadow-[inset_0_-2px_6px_rgb(0_0_0/0.15)]">
        <Zap className="size-4 fill-white" strokeWidth={0} />
      </span>
      <span className="leading-tight">
        <span className="block text-[13px] font-semibold tracking-[-0.01em]">Independent iPhone Specialists</span>
        <span className="block text-[11px] text-muted">Speed Mobiles · Tambaram &amp; Pallavaram</span>
      </span>
    </div>
  );
}
