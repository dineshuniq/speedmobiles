import type { Metadata } from "next";
import { inlineIssues } from "@/lib/issues";
import { getSessionCookie } from "better-auth/cookies";
import { AlertCircle, Check, Phone, ShieldCheck } from "lucide-react";
import { headers } from "next/headers";
import { after, connection } from "next/server";
import { redirect } from "next/navigation";
import { ButtonLink } from "@/components/ui/button";
import { PublicStatusPill } from "@/components/ui/status";
import {
  PUBLIC_STATUS_LABEL,
  STAGE_TO_PUBLIC,
  SERVICE_TYPE_LABEL,
  parseJobSheetNo,
  type PublicStatus,
} from "@/lib/job-sheet";
import { clientIp, hashIp, rateLimit } from "@/lib/request";
import { cn, fmtDate, fmtDateTime, fmtDay, formatINR, timeAgo } from "@/lib/utils";
import { branchAddress, branchTitle, telHref } from "@/server/queries/branches";
import { getPublicTicket, recordLookup, type PublicTicket } from "@/server/queries/public-status";

// Reads the session / request on every load, so this segment renders per request.
export const instant = false;

export const metadata: Metadata = { title: "Service status", robots: { index: false, follow: false } };

const STEPS = ["Received", "In Process", "Done", "Delivered"] as const;

export default async function StatusPage({ params, searchParams }: PageProps<"/status/[jobSheet]">) {
  await connection();
  const { jobSheet } = await params;
  const sp = await searchParams;
  const key = typeof sp.k === "string" ? sp.k : "";
  const jobSheetNo = parseJobSheetNo(decodeURIComponent(jobSheet));
  const back = `/status?no=${encodeURIComponent(jobSheet)}&invalid=1`;

  if (!jobSheetNo || !key) redirect(back);

  const ip = await clientIp();
  const ipHash = hashIp(ip);
  if (!rateLimit(`status:${ipHash}`, 60, 15 * 60_000).ok) redirect(back);

  const t = await getPublicTicket(jobSheetNo, key.toUpperCase());
  if (!t) redirect(back);

  // Count the view for the Front Desk "recently checked" panel — but not staff previews.
  const h = await headers();
  if (!getSessionCookie(h)) {
    const via = sp.src === "manual" ? "manual" : "qr";
    const ua = h.get("user-agent");
    after(() => recordLookup(t.id, via, ipHash, ua));
  }

  const pub = STAGE_TO_PUBLIC[t.stage];
  const closedOther = pub === "returned" || pub === "cancelled";
  const stepIndex = { received: 0, in_process: 1, awaiting_approval: 1, done: 2, delivered: 3, returned: 3, cancelled: 3 }[pub];
  const firstName = t.customer.name.replace(/^(mr|mrs|ms|dr)\.?\s+/i, "").split(/\s+/)[0];
  const balance = t.finalAmount != null ? t.finalAmount - t.advancePaid : null;

  return (
    <div className="mx-auto max-w-3xl px-4 py-12 sm:px-6 md:py-16">
      {/* Header */}
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div>
          <p className="text-[13px] text-muted">Hello {firstName},</p>
          <h1 className="mt-1 text-[30px] font-semibold leading-tight tracking-[-0.03em] sm:text-[36px]">
            {headline(pub)}
          </h1>
        </div>
        <PublicStatusPill stage={t.stage} className="mt-1 h-7 px-3 text-[13px]" />
      </div>

      {/* Progress */}
      <div className="mt-10 rounded-[28px] border border-line/80 bg-surface p-7 shadow-lift sm:p-9">
        {closedOther ? (
          <div className="flex items-start gap-3">
            <AlertCircle className="mt-0.5 size-5 text-muted" />
            <p className="text-[15px] leading-relaxed text-ink-2">
              This job is closed as <strong className="font-semibold">{PUBLIC_STATUS_LABEL[pub].toLowerCase()}</strong>. Please
              contact the branch if you have any questions.
            </p>
          </div>
        ) : (
          <ol className="grid grid-cols-4">
            {STEPS.map((label, i) => {
              const state = i < stepIndex ? "past" : i === stepIndex ? "current" : "future";
              return (
                <li key={label} className="relative flex flex-col items-center text-center">
                  {i > 0 && (
                    <span
                      aria-hidden
                      className={cn("absolute top-[13px] h-[2px]", i <= stepIndex ? "bg-ink" : "bg-line")}
                      style={{ left: "calc(-50% + 18px)", right: "calc(50% + 18px)" }}
                    />
                  )}
                  <span
                    className={cn(
                      "relative z-10 grid size-7 place-items-center rounded-full border-2 text-[11px] font-semibold",
                      state === "past" && "border-ink bg-ink text-white",
                      state === "current" && "border-ink bg-surface text-ink ring-[6px] ring-ink/[0.06]",
                      state === "future" && "border-line bg-surface text-subtle",
                    )}
                  >
                    {state === "past" ? <Check className="size-3.5" strokeWidth={3} /> : i + 1}
                  </span>
                  <span className={cn("mt-3 text-[12px] font-medium sm:text-[13px]", state === "future" ? "text-subtle" : "text-ink")}>
                    {label}
                  </span>
                </li>
              );
            })}
          </ol>
        )}

        {pub === "awaiting_approval" && (
          <div className="mt-8 rounded-2xl bg-warn-soft px-5 py-4 text-[14px] leading-relaxed text-warn">
            We need your go-ahead to continue. Please call the branch to approve the estimate.
          </div>
        )}

        {t.technicianComment && (
          <div className="mt-8 border-t border-line pt-6">
            <p className="text-[12px] font-medium uppercase tracking-[0.08em] text-muted">Comment by technician</p>
            <p className="mt-2 text-[15px] leading-relaxed text-ink">{t.technicianComment.body}</p>
            <p className="mt-1.5 text-[12px] text-subtle">{timeAgo(t.technicianComment.createdAt)}</p>
          </div>
        )}
      </div>

      {/* Details */}
      <div className="mt-6 grid gap-6 md:grid-cols-2">
        <InfoCard title="Your job">
          <Row k="Job sheet no." v={<span className="font-mono">{t.jobSheetNo}</span>} />
          <Row k="Device" v={`${t.brand} ${t.deviceType} ${t.model}`} />
          <Row k="Problem reported" v={inlineIssues(t.problemReported)} />
          <Row k="Received" v={fmtDateTime(t.receivedAt)} />
          <Row k="Service type" v={SERVICE_TYPE_LABEL[t.serviceType]} />
          {pub !== "delivered" && t.expectedDeliveryAt && <Row k="Expected by" v={fmtDay(t.expectedDeliveryAt)} />}
          {t.deliveredAt && <Row k="Delivered" v={fmtDateTime(t.deliveredAt)} />}
        </InfoCard>

        <InfoCard title="Cost & warranty">
          <Row k="Estimated cost" v={formatINR(t.estimatedCost, { decimals: true })} />
          {t.finalAmount != null && <Row k="Final amount" v={formatINR(t.finalAmount, { decimals: true })} />}
          {t.advancePaid > 0 && <Row k="Advance paid" v={formatINR(t.advancePaid, { decimals: true })} />}
          {balance != null && balance > 0 && pub !== "delivered" && (
            <Row k="Balance due" v={<strong className="font-semibold">{formatINR(balance, { decimals: true })}</strong>} />
          )}
          <Row
            k="Warranty"
            v={
              t.warrantyMonths
                ? `${t.warrantyMonths} months${t.warrantyExpiresAt ? ` · until ${fmtDate(t.warrantyExpiresAt)}` : ""}`
                : "Confirmed at completion"
            }
          />
          {t.warrantyNotes && <Row k="" v={<span className="text-muted">{t.warrantyNotes}</span>} />}
        </InfoCard>
      </div>

      {t.otherOpen.length > 0 && <OtherJobs jobs={t.otherOpen} />}

      {/* Branch */}
      <div className="mt-6 flex flex-wrap items-center justify-between gap-5 rounded-3xl border border-line/80 bg-surface px-7 py-6">
        <div>
          <p className="text-[12px] font-medium uppercase tracking-[0.08em] text-muted">
            {branchTitle(t.branch)} · {t.branch.name}
          </p>
          {branchAddress(t.branch) && <p className="mt-1.5 text-[14px] text-ink-2">{branchAddress(t.branch)}</p>}
        </div>
        {t.branch.phone && (
          <ButtonLink href={telHref(t.branch.phone)} variant="secondary">
            <Phone className="size-4" />
            Call branch
          </ButtonLink>
        )}
      </div>

      <p className="mt-8 flex items-center justify-center gap-2 text-[12px] text-subtle">
        <ShieldCheck className="size-3.5" />
        Registered mobile ending {t.customer.mobileLast4} · Updated {timeAgo(t.updatedAt)}
      </p>
    </div>
  );
}

function headline(s: PublicStatus) {
  switch (s) {
    case "received":
      return "We've received your device.";
    case "in_process":
      return "Your repair is in progress.";
    case "awaiting_approval":
      return "We need your approval.";
    case "done":
      return "Your device is ready for pickup.";
    case "delivered":
      return "Delivered. Thank you!";
    default:
      return "This job is closed.";
  }
}

function InfoCard({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <section className="rounded-3xl border border-line/80 bg-surface p-7">
      <h2 className="text-[13px] font-semibold uppercase tracking-[0.08em] text-muted">{title}</h2>
      <dl className="mt-5 flex flex-col gap-3.5 text-[14px]">{children}</dl>
    </section>
  );
}

function Row({ k, v }: { k: string; v: React.ReactNode }) {
  return (
    <div className="flex justify-between gap-6">
      <dt className="shrink-0 text-muted">{k}</dt>
      <dd className="text-right text-ink">{v}</dd>
    </div>
  );
}

function OtherJobs({ jobs }: { jobs: PublicTicket["otherOpen"] }) {
  return (
    <section className="mt-6 rounded-3xl border border-line/80 bg-surface p-7">
      <h2 className="text-[13px] font-semibold uppercase tracking-[0.08em] text-muted">Your other open jobs</h2>
      <ul className="mt-4 divide-y divide-line">
        {jobs.map((j) => (
          <li key={j.jobSheetNo} className="flex items-center justify-between gap-4 py-3 text-[14px]">
            <div className="min-w-0">
              <p className="truncate">{`${j.brand} ${j.deviceType} ${j.model}`}</p>
              <p className="font-mono text-[12px] text-muted">{j.jobSheetNo}</p>
            </div>
            <PublicStatusPill stage={j.stage} />
          </li>
        ))}
      </ul>
    </section>
  );
}
