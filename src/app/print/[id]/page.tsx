import type { Metadata } from "next";
import { IssueList } from "@/components/desk/issue-blocks";
import { inlineIssues } from "@/lib/issues";
import { toSVG } from "bwip-js/node";
import { notFound } from "next/navigation";
import { after } from "next/server";
import QRCode from "qrcode";
import { PatternPreview } from "@/components/desk/secure-inputs";
import { PrintToolbar } from "@/components/desk/print-toolbar";
import { db } from "@/db";
import { ticketEvents } from "@/db/schema";
import { PUBLIC_STATUS_LABEL, SERVICE_TYPE_LABEL, STAGE_TO_PUBLIC, jobSheetToSlug } from "@/lib/job-sheet";
import { appUrl } from "@/lib/app-url";
import { decryptSecret } from "@/lib/secrets";
import { termsFor } from "@/lib/terms";
import { cn, fmtDate, fmtDateTime, formatINR } from "@/lib/utils";
import { getActor, ticketCaps } from "@/server/access";
import { DESK_ROLES } from "@/lib/permissions";
import { branchAddress, branchTitle } from "@/server/queries/branches";
import { getTicketDetail } from "@/server/queries/tickets";

// Reads the session / request on every load, so this segment renders per request.
export const instant = false;
export const metadata: Metadata = { title: "Print job sheet", robots: { index: false } };

export default async function PrintPage({ params, searchParams }: PageProps<"/print/[id]">) {
  const actor = await getActor(...DESK_ROLES);
  const { id } = await params;
  const sp = await searchParams;
  if (!/^[0-9a-f-]{36}$/i.test(id)) notFound();
  const t = await getTicketDetail(id);
  if (!t) notFound();
  if (!(await ticketCaps(actor, t)).print) notFound();

  const statusUrl = `${appUrl()}/status/${jobSheetToSlug(t.jobSheetNo)}?k=${t.statusKey}`;
  const qr = await QRCode.toString(statusUrl, { type: "svg", margin: 0, errorCorrectionLevel: "M", color: { dark: "#1d1d1f", light: "#ffffff00" } });
  const barcode = toSVG({ bcid: "code128", text: t.jobSheetNo, height: 9, scale: 2, includetext: false });

  const password = decryptSecret(t.devicePasswordEnc);
  const pattern = decryptSecret(t.securityPatternEnc);
  if (password || pattern) {
    after(() =>
      db.insert(ticketEvents).values({ ticketId: t.id, type: "credential_viewed", body: "Printed job sheet (device tag shows password / pattern)", authorId: actor.id }),
    );
  }

  const comment = t.events.find((e) => e.type === "remark" && e.visibility === "customer");
  const terms = termsFor(t.branch.termsText);
  const phones = [t.branch.phone, t.branch.altPhone].filter(Boolean);

  return (
    <div className="min-h-full bg-canvas py-8 print:bg-white print:py-0">
      <PrintToolbar ticketId={t.id} auto={sp.auto === "1"} />

      <article className="mx-auto w-[194mm] bg-white px-[9mm] py-[8mm] text-[10.5px] leading-snug text-ink shadow-lift print:w-auto print:p-0 print:shadow-none">
        {/* Header */}
        <header className="flex items-start justify-between gap-6 border-b border-ink pb-4">
          <div className="flex items-start gap-4">
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img src="/brand/speed-logo-alt.png" alt="Speed Mobiles" className="h-[15mm] w-auto" />
            <div>
              <p className="text-[17px] font-semibold tracking-[-0.01em]">{branchTitle(t.branch)}</p>
              <p className="text-[10px] uppercase tracking-[0.12em] text-muted">by Speed Mobiles</p>
              {branchAddress(t.branch) && <p className="mt-1.5 max-w-[95mm]">{branchAddress(t.branch)}</p>}
              <p className="mt-0.5">
                {phones.length > 0 && <>Mobile: {phones.join(" / ")} · </>}
                {t.branch.website ?? "speedmobileservice.in"}
              </p>
            </div>
          </div>
          <div className="flex shrink-0 flex-col items-center">
            <div className="size-[24mm]" dangerouslySetInnerHTML={{ __html: qr }} />
            <p className="mt-1 text-[9px] font-medium">Scan this to check status</p>
          </div>
        </header>

        {/* Title row */}
        <div className="mt-3 grid grid-cols-4 overflow-hidden rounded-md border border-ink/80">
          <Cell label="Job Sheet No." className="col-span-2">
            <span className="font-mono text-[14px] font-semibold">{t.jobSheetNo}</span>
          </Cell>
          <Cell label="Date & time">{fmtDateTime(t.receivedAt)}</Cell>
          <Cell label="Service type" last>{SERVICE_TYPE_LABEL[t.serviceType]}</Cell>
        </div>

        {/* Customer & device */}
        <Section title="Customer & device">
          <Grid
            items={[
              ["Customer name", t.customer.name],
              ["Mobile number", t.customer.mobile + (t.customer.altMobile ? ` / ${t.customer.altMobile}` : "")],
              ["Brand", t.brand],
              ["Device", t.deviceType],
              ["Device model", t.model],
              ["Serial number", t.serialNumber ?? "Nil"],
              ["Password", password ? "Recorded — see device tag" : "Not provided"],
              ["Security pattern", pattern ? "Recorded — see device tag" : "—"],
              ["Device account", t.deviceAccountEnc ? "Recorded (kept private)" : "—"],
              ["Product configuration", t.productConfiguration ?? "—"],
              ["Condition of the product", inlineIssues(t.condition) || "—"],
            ]}
          />
          <div className="mt-2 rounded-md border border-line-strong px-3 py-2">
            <p className="text-[9px] font-semibold uppercase tracking-[0.1em] text-muted">Problem reported by the customer</p>
            <IssueList text={t.problemReported} className="mt-0.5 text-[11.5px] font-medium" />
          </div>
        </Section>

        {/* Checklist */}
        <Section title="Pre-repair check">
          <div className="grid grid-cols-8 overflow-hidden rounded-md border border-line-strong">
            {t.preRepairChecklist.map((c, i) => (
              <div key={c.key} className={cn("flex flex-col items-center gap-1 px-1 py-2 text-center", i < 7 && "border-r border-line-strong")}>
                <span className="text-[9.5px]">{c.label}</span>
                <span
                  className={cn(
                    "grid size-[4.5mm] place-items-center rounded-[3px] border text-[10px] font-bold",
                    c.result === "working" ? "border-ink bg-ink text-white" : "border-ink/60",
                  )}
                >
                  {c.result === "working" ? "✓" : c.result === "not_working" ? "✕" : ""}
                </span>
              </div>
            ))}
          </div>
          <p className="mt-1 text-[9px] text-muted">✓ working · ✕ not working · blank = not tested</p>
        </Section>

        {/* Service */}
        <Section title="Service">
          <Grid
            items={[
              ["Invoice No.", t.invoiceNo ?? "—"],
              ["Estimated cost", formatINR(t.estimatedCost, { decimals: true })],
              ["Advance paid", t.advancePaid ? formatINR(t.advancePaid, { decimals: true }) : "—"],
              ["Status", PUBLIC_STATUS_LABEL[STAGE_TO_PUBLIC[t.stage]]],
              ["Location", t.branch.name],
              ["Technician", t.assignedTechnician?.name ?? ""],
              ["Expected delivery", t.expectedDeliveryAt ? fmtDate(t.expectedDeliveryAt) : "—"],
              ["Warranty details", t.warrantyMonths ? `${t.warrantyMonths} months warranty${t.warrantyNotes ? ` — ${t.warrantyNotes}` : ""}` : ""],
            ]}
          />
          <Grid
            className="mt-2"
            cols={1}
            items={[
              ["Parts used", t.parts.map((p) => `${p.name}${p.quantity > 1 ? ` × ${p.quantity}` : ""}`).join(", ")],
              ["Comment by technician", comment?.body ?? ""],
            ]}
          />
        </Section>

        {/* Terms */}
        <Section title="Terms & conditions">
          <ol className="list-decimal space-y-0.5 pl-4 text-[8.8px] leading-[1.45] text-ink-2">
            {terms.map((x) => (
              <li key={x}>{x}</li>
            ))}
          </ol>
        </Section>

        {/* Signatures */}
        <div className="mt-6 grid grid-cols-2 gap-16">
          <div>
            <div className="h-[11mm] border-b border-ink" />
            <p className="mt-1 text-[10px]">Customer signature</p>
            {t.termsAcknowledgedAt && <p className="text-[8.5px] text-muted">Terms acknowledged {fmtDateTime(t.termsAcknowledgedAt)}</p>}
          </div>
          <div>
            <div className="h-[11mm] border-b border-ink" />
            <p className="mt-1 text-[10px]">Authorized signature</p>
          </div>
        </div>

        {/* Device tag (tear-off) */}
        <div className="mt-6 flex items-center gap-2 text-[9px] text-muted">
          <span>✂</span>
          <span className="flex-1 border-t border-dashed border-ink/50" />
          <span>Device tag — keep with the device</span>
          <span className="flex-1 border-t border-dashed border-ink/50" />
        </div>
        <section className="mt-3 grid grid-cols-[1fr_auto] gap-6 rounded-md border border-ink/80 p-3">
          <div>
            <div className="h-[11mm] w-[70mm] [&_svg]:h-full [&_svg]:w-full" dangerouslySetInnerHTML={{ __html: barcode }} />
            <p className="mt-1 font-mono text-[13px] font-semibold">{t.jobSheetNo}</p>
            <div className="mt-2 grid grid-cols-2 gap-x-6 gap-y-0.5 text-[10px]">
              <span>
                <span className="text-muted">Model:</span> {t.brand} {t.deviceType} {t.model}
              </span>
              <span>
                <span className="text-muted">Serial:</span> {t.serialNumber ?? "Nil"}
              </span>
              <span>
                <span className="text-muted">Password:</span> <span className="font-mono font-semibold">{password ?? "—"}</span>
              </span>
              <span>
                <span className="text-muted">Delivery:</span> {t.expectedDeliveryAt ? fmtDate(t.expectedDeliveryAt) : "—"}
              </span>
              <span className="col-span-2">
                <span className="text-muted">Customer:</span> {t.customer.name} · {t.customer.mobile}
              </span>
            </div>
          </div>
          <div className="flex flex-col items-center">
            {pattern ? <PatternPreview value={pattern} size={78} /> : <div className="grid size-[78px] place-items-center rounded-xl border border-line text-[9px] text-muted">No pattern</div>}
            <p className="mt-1 text-[9px] text-muted">Security code</p>
          </div>
        </section>
      </article>
    </div>
  );
}

function Section({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <section className="mt-4 break-inside-avoid">
      <h2 className="mb-1.5 text-[9.5px] font-semibold uppercase tracking-[0.12em] text-muted">{title}</h2>
      {children}
    </section>
  );
}

function Cell({ label, children, className, last }: { label: string; children: React.ReactNode; className?: string; last?: boolean }) {
  return (
    <div className={cn("px-3 py-1.5", !last && "border-r border-ink/80", className)}>
      <p className="text-[8.5px] uppercase tracking-[0.1em] text-muted">{label}</p>
      <p className="text-[11px] font-medium">{children}</p>
    </div>
  );
}

function Grid({ items, cols = 2, className }: { items: [string, React.ReactNode][]; cols?: 1 | 2; className?: string }) {
  return (
    <div className={cn("grid overflow-hidden rounded-md border border-line-strong", cols === 2 ? "grid-cols-2" : "grid-cols-1", className)}>
      {items.map(([k, v], i) => (
        <div
          key={k}
          className={cn(
            "grid grid-cols-[38mm_1fr] items-baseline gap-2 border-line-strong px-3 py-[5px]",
            cols === 2 && i % 2 === 0 && "border-r",
            i >= cols && "border-t",
          )}
        >
          <span className="text-[9.5px] text-muted">{k}</span>
          <span className="min-h-[13px] font-medium">{v}</span>
        </div>
      ))}
    </div>
  );
}
