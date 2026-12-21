import Link from "next/link";
import { IssueList } from "@/components/desk/issue-blocks";
import {
  ArrowRightLeft,
  AtSign,
  BadgeCheck,
  CircleDot,
  ChevronDown,
  ClipboardCheck,
  Eye,
  FilePlus2,
  IndianRupee,
  KeyRound,
  Lock,
  MessageSquareText,
  Pencil,
  Printer,
  ShieldX,
  Tag,
  UserRound,
  Wallet,
  Wrench,
  ReceiptText,
} from "lucide-react";
import { ButtonLink } from "@/components/ui/button";
import { Card, CardHeader, DL } from "@/components/ui/card";
import { Pill, PublicStatusPill, StagePill } from "@/components/ui/status";
import { PUBLIC_STATUS_LABEL, SERVICE_TYPE_LABEL, STAGE_LABEL, STAGE_TO_PUBLIC, jobSheetToSlug } from "@/lib/job-sheet";
import { NO_INFO, PAYMENT_MODE_LABEL } from "@/lib/job-sheet";
import { ROLE_LABEL } from "@/lib/permissions";
import { cn, fmtDate, fmtDateTime, formatINR, paiseToRupeesInput, timeAgo, toDateInput, toTimeInput } from "@/lib/utils";
import type { Actor, TicketCaps } from "@/server/access";
import type { TechOption, TicketDetail } from "@/server/queries/tickets";
import {
  AssignControl,
  BillingForm,
  CopyButton,
  CredentialsReveal,
  RemarkComposer,
  RemovePartButton,
  StageControl,
} from "./controls";
import { PartsPicker, type PickerItem } from "./parts-picker";
import { PaymentPanel, QaPanel, WorkLogControl } from "./workflow";

export function TicketWorkspace({
  t,
  caps,
  actor,
  technicians,
  reveals,
  appUrl,
  backHref,
  stock = [],
}: {
  t: TicketDetail;
  caps: TicketCaps;
  actor: Actor;
  technicians: TechOption[];
  reveals: { at: Date; by: string | null }[];
  appUrl: string;
  backHref: string;
  stock?: PickerItem[];
}) {
  const statusUrl = `${appUrl}/status/${jobSheetToSlug(t.jobSheetNo)}?k=${t.statusKey}`;
  const partsTotal = t.parts.reduce((a, p) => a + (p.unitPrice ?? 0) * p.quantity, 0);
  const balance = (t.finalAmount ?? t.estimatedCost ?? 0) - t.advancePaid;
  const pub = STAGE_TO_PUBLIC[t.stage];

  return (
    <>
      {/* Header */}
      <div className="mb-8">
        <Link href={backHref} className="text-[13px] text-muted hover:text-ink">← Back</Link>
        <div className="mt-3 flex flex-wrap items-end justify-between gap-4">
          <div className="min-w-0">
            <p className="text-[13px] text-muted">
              {t.branch.name} · {SERVICE_TYPE_LABEL[t.serviceType]} · Received {fmtDateTime(t.receivedAt)}
            </p>
            <h1 className="mt-1 font-mono text-[28px] font-semibold tracking-[-0.02em]">{t.jobSheetNo}</h1>
            <p className="mt-1.5 flex items-center gap-1.5 text-[14px]">
              <Wrench className="size-4 text-muted" />
              {t.assignedTechnician ? (
                <>
                  <span className="text-muted">Technician</span>
                  <span className="font-semibold">{t.assignedTechnician.name}</span>
                </>
              ) : (
                <span className="text-muted">No technician assigned yet</span>
              )}
            </p>
            <div className="mt-3 flex flex-wrap items-center gap-2">
              <StagePill stage={t.stage} />
              <span className="text-[12px] text-subtle">Customer sees</span>
              <PublicStatusPill stage={t.stage} />
              {t.customerViewCount > 0 && (
                <Pill tone="muted">
                  <Eye className="size-3" /> Checked {timeAgo(t.lastCustomerViewAt)} · {t.customerViewCount}×
                </Pill>
              )}
            </div>
          </div>
          <div className="flex flex-wrap gap-2">
            {caps.print && <CopyButton text={statusUrl} />}
            {caps.editIntake && (
              <ButtonLink href={`/desk/tickets/${t.id}/edit`} variant="secondary">
                <Pencil className="size-4" /> Edit
              </ButtonLink>
            )}
            {caps.print && (
              <ButtonLink href={`/print/label/${t.id}`} target="_blank" variant="secondary">
                <Tag className="size-4" /> Print label
              </ButtonLink>
            )}
            {caps.print && (
              <ButtonLink href={`/print/invoice/${t.id}`} target="_blank" variant="secondary">
                <ReceiptText className="size-4" /> Print invoice
              </ButtonLink>
            )}
            {caps.print && (
              <ButtonLink href={`/print/${t.id}`} target="_blank">
                <Printer className="size-4" /> Print job sheet
              </ButtonLink>
            )}
          </div>
        </div>
      </div>

      <div className="grid gap-6 lg:grid-cols-[minmax(0,1fr)_380px]">
        {/* Main column: what staff fill in, in the order the job moves */}
        <div className="flex min-w-0 flex-col gap-6">
          {caps.qaLocked && !caps.qa && (
            <div className="flex items-start gap-3 rounded-2xl border border-info/20 bg-info-soft px-5 py-4 text-[14px] text-info">
              <Lock className="mt-0.5 size-4 shrink-0" />
              <span>At the QA desk. Editing is locked until the front desk or branch manager approves or sends it back.</span>
            </div>
          )}

          <Card>
            <CardHeader title={`${t.brand} ${t.deviceType} ${t.model}`} description={t.productConfiguration ?? undefined} />
            <div className="px-6 pb-6">
              <div className="rounded-2xl bg-canvas px-5 py-4">
                <p className="text-[12px] font-medium uppercase tracking-[0.08em] text-muted">Problem reported by the customer</p>
                <div className="mt-1.5 text-[15px] leading-relaxed"><IssueList text={t.problemReported} /></div>
              </div>
              <DL
                className="mt-5"
                items={[
                  ["Serial / IMEI", t.serialNumber ? <span className="font-mono">{t.serialNumber}</span> : "Nil"],
                  ["Condition", t.condition ? <IssueList text={t.condition} /> : null],
                  ["Expected by", t.expectedDeliveryAt ? fmtDateTime(t.expectedDeliveryAt) : null],
                  ["Created by", t.createdBy ? `${t.createdBy.name} (${ROLE_LABEL[t.createdBy.role as keyof typeof ROLE_LABEL] ?? t.createdBy.role})` : null],
                  ["QA passed", t.qaCompletedAt ? `${t.qaCompletedBy?.name ?? "—"} · ${fmtDateTime(t.qaCompletedAt)}` : null],
                ]}
              />
            </div>
          </Card>

          {caps.qa && (
            <Card>
              <CardHeader title={<span className="inline-flex items-center gap-2"><ClipboardCheck className="size-4 text-accent" /> Quality check</span>} />
              <div className="px-6 pb-6">
                <QaPanel ticketId={t.id} techName={t.assignedTechnician?.name ?? null} />
              </div>
            </Card>
          )}

          {caps.stages.length > 0 && (
            <Card>
              <CardHeader
                title={caps.proofRequired ? "Update progress" : "Status"}
                description={caps.proofRequired ? "Add what you did and found, then press Next. Anything left blank is saved as “No information”." : `Customer sees “${PUBLIC_STATUS_LABEL[pub]}”.`}
              />
              <div className="px-6 pb-6">
                {caps.proofRequired ? (
                  <WorkLogControl ticketId={t.id} current={t.stage} stages={caps.stages} stock={stock} />
                ) : (
                  <StageControl ticketId={t.id} current={t.stage} stages={caps.stages} />
                )}
              </div>
            </Card>
          )}

          <Card>
            <CardHeader title="Technician" />
            <div className="px-6 pb-6">
              {caps.assign ? (
                <AssignControl ticketId={t.id} current={t.assignedTechnicianId} technicians={technicians} />
              ) : (
                <p className="text-[14px]">{t.assignedTechnician?.name ?? <span className="text-muted">Unassigned</span>}</p>
              )}
              {t.tags.length > 0 && (
                <div className="mt-4 flex flex-wrap gap-1.5">
                  {t.tags.map((g) => (
                    <Pill key={g.id} tone={g.acknowledgedAt ? "muted" : "info"}>
                      <AtSign className="size-3" />
                      {g.taggedUser.name}
                      {g.kind === "handoff" && " · handoff"}
                    </Pill>
                  ))}
                </div>
              )}
            </div>
          </Card>

          <Card>
            <CardHeader
              title="Cost & warranty"
              action={t.invoiceNo ? <Pill tone="neutral">Invoice {t.invoiceNo}</Pill> : null}
            />
            <div className="px-6 pb-6">
              {caps.billing ? (
                <BillingForm
                  ticketId={t.id}
                  values={{
                    estimatedCost: paiseToRupeesInput(t.estimatedCost),
                    finalAmount: paiseToRupeesInput(t.finalAmount),
                    advancePaid: t.advancePaid ? paiseToRupeesInput(t.advancePaid) : "",
                    advanceMode: t.advanceMode,
                    advanceReference: t.advanceReference,
                    warrantyMonths: t.warrantyMonths ?? 0,
                    warrantyNotes: t.warrantyNotes ?? "",
                    expectedDelivery: toDateInput(t.expectedDeliveryAt),
                    expectedDeliveryTime: toTimeInput(t.expectedDeliveryAt),
                  }}
                  parts={t.parts.map((p) => ({ id: p.id, name: p.name, productCode: p.stockUnit?.productCode ?? null, warrantyMonths: p.warrantyMonths }))}
                  paidViaCounter={t.payments.length > 0}
                />
              ) : (
                <DL
                  items={[
                    ["Estimate", formatINR(t.estimatedCost, { decimals: true })],
                    ["Final", t.finalAmount != null ? formatINR(t.finalAmount, { decimals: true }) : null],
                    ["Warranty", t.warrantyMonths ? `${t.warrantyMonths} months` : null],
                  ]}
                />
              )}
              <div className="mt-4 flex justify-between border-t border-line pt-3 text-[13px]">
                <span className="text-muted">
                  Balance{t.warrantyExpiresAt ? ` · warranty until ${fmtDate(t.warrantyExpiresAt)}` : ""}
                </span>
                <span className="font-semibold tabular-nums">{formatINR(Math.max(0, balance), { decimals: true })}</span>
              </div>
            </div>
          </Card>

          {caps.payment && (
            <Card>
              <CardHeader title={<span className="inline-flex items-center gap-2"><Wallet className="size-4 text-accent" /> Payment</span>} />
              <div className="px-6 pb-6">
                {t.finalAmount == null && t.estimatedCost == null ? (
                  <p className="text-[13px] text-muted">Add the price under Cost & warranty first, then take the payment here.</p>
                ) : (
                  <PaymentPanel ticketId={t.id} due={Math.max(0, balance)} />
                )}
                {t.advanceMode && (
                  <p className="mt-4 flex items-center justify-between gap-3 border-t border-line pt-3 text-[13px]">
                    <span><span className="font-medium">Advance · {PAYMENT_MODE_LABEL[t.advanceMode]}</span>{t.advanceMode === "upi" && <span className="ml-1.5 font-mono text-[12px] text-muted">{t.advanceReference ?? NO_INFO}</span>}</span>
                    <span className="font-semibold tabular-nums">{formatINR(t.advancePaid - t.payments.reduce((a, p) => a + p.amount, 0), { decimals: true })}</span>
                  </p>
                )}
                {t.payments.length > 0 && (
                  <ul className="mt-4 divide-y divide-line border-t border-line text-[13px]">
                    {t.payments.map((p) => (
                      <li key={p.id} className="flex items-center justify-between gap-3 py-2">
                        <span className="min-w-0">
                          <span className="font-medium">{PAYMENT_MODE_LABEL[p.mode]}</span>
                          {p.mode === "upi" && <span className="ml-1.5 font-mono text-[12px] text-muted">{p.reference ?? NO_INFO}</span>}
                          <span className="block text-[11px] text-subtle">{p.receivedBy?.name ?? "—"} · {fmtDateTime(p.createdAt)}</span>
                        </span>
                        <span className="font-semibold tabular-nums">{formatINR(p.amount, { decimals: true })}</span>
                      </li>
                    ))}
                  </ul>
                )}
              </div>
            </Card>
          )}

          <Card>
            <CardHeader title="Parts used" description={partsTotal ? `Total ${formatINR(partsTotal, { decimals: true })}` : undefined} />
            <div className="px-6 pb-6">
              {t.parts.length > 0 && (
                <ul className="mb-4 divide-y divide-line">
                  {t.parts.map((p) => (
                    <li key={p.id} className="flex items-center justify-between gap-3 py-2 text-[14px]">
                      <span className="min-w-0">
                        <span className="block truncate">
                          {p.name}
                          {p.quantity > 1 && <span className="text-muted"> × {p.quantity}</span>}
                        </span>
                        {p.inventoryItemId && (
                          <span className="block text-[11px] text-muted">
                            <span className="font-medium text-ok">From stock</span>
                            {p.stockUnit && <span className="font-mono"> · {p.stockUnit.productCode} · batch {p.stockUnit.batchNo}</span>}
                          </span>
                        )}
                        {p.warrantyMonths ? (
                          <span className="block text-[11px] text-muted">
                            Warranty {p.warrantyMonths} mo{p.warrantyExpiresAt ? ` · until ${fmtDate(p.warrantyExpiresAt)}` : ""}
                          </span>
                        ) : null}
                      </span>
                      <span className="flex items-center gap-1">
                        <span className="tabular-nums text-muted">{p.unitPrice != null ? formatINR(p.unitPrice * p.quantity) : ""}</span>
                        {caps.parts && <RemovePartButton ticketId={t.id} partId={p.id} />}
                      </span>
                    </li>
                  ))}
                </ul>
              )}
              {caps.parts && caps.proofRequired ? (
                <p className="text-[12px] text-muted">Parts from stock are fitted through the work log in “Update progress”.</p>
              ) : caps.parts ? (
                <PartsPicker ticketId={t.id} items={stock} device={`${t.deviceType === "Phone" ? t.brand : t.deviceType} ${t.model}`} />
              ) : (
                !t.parts.length && <p className="text-[13px] text-muted">None recorded.</p>
              )}
            </div>
          </Card>
        </div>

        {/* Side column: reference details and the log */}
        <div className="flex min-w-0 flex-col gap-6">
          <Card>
            <CardHeader title="Customer" action={actor.role !== "technician" && <Link href={`/desk/customers/${t.customer.id}`} className="text-[13px] text-muted hover:text-ink">View →</Link>} />
            <div className="px-6 pb-6">
              <DL
                items={[
                  ["Name", t.customer.name],
                  ["Mobile", <span key="m" className="font-mono">{t.customer.mobile}</span>],
                  ...(t.customer.altMobile ? [["Alternate", <span key="a" className="font-mono">{t.customer.altMobile}</span>] as [string, React.ReactNode]] : []),
                ]}
              />
            </div>
          </Card>

          {(caps.revealCredentials || t.credentialsPurgedAt) && (
            <Card>
              <CardHeader title={<span className="inline-flex items-center gap-2"><KeyRound className="size-4 text-accent" /> Device password & pattern</span>} />
              <div className="px-6 pb-6">
                <CredentialsReveal
                  ticketId={t.id}
                  hasPassword={!!t.devicePasswordEnc}
                  hasPattern={!!t.securityPatternEnc}
                  hasAccount={!!t.deviceAccountEnc}
                  purged={!!t.credentialsPurgedAt}
                />
                {reveals.length > 0 && (
                  <p className="mt-3 text-[11px] text-subtle">
                    Last viewed by {reveals[0].by ?? "—"} {timeAgo(reveals[0].at)}
                  </p>
                )}
              </div>
            </Card>
          )}

          <FoldCard title="Pre-repair check" closed={<ChecklistSummary items={t.preRepairChecklist} />}>
            <ul className="grid grid-cols-2 gap-px border-t border-line/80 bg-line/80">
              {t.preRepairChecklist.map((c) => (
                <li key={c.key} className="flex flex-col gap-1.5 bg-surface px-5 py-3">
                  <span className="text-[13px] text-ink-2">{c.label}</span>
                  <span
                    className={cn(
                      "text-[12px] font-medium",
                      c.result === "working" && "text-ok",
                      c.result === "not_working" && "text-bad",
                      c.result === "not_tested" && "text-subtle",
                    )}
                  >
                    {c.result === "working" ? "✓ Working" : c.result === "not_working" ? "✕ Not working" : "— Not tested"}
                  </span>
                </li>
              ))}
            </ul>
          </FoldCard>

          {t.workLogs.length > 0 && (
            <Card>
              <CardHeader title="Work log" description="Action & proof recorded by the technician at every step." />
              <ul className="divide-y divide-line/80 border-t border-line/80">
                {t.workLogs.map((w) => (
                  <li key={w.id} className="px-6 py-4">
                    <div className="flex flex-wrap items-baseline justify-between gap-2 text-[13px]">
                      <span className="font-medium">{w.action}</span>
                      <span className="text-subtle tabular-nums">{fmtDateTime(w.createdAt)}</span>
                    </div>
                    <p className="mt-1 whitespace-pre-wrap text-[14px] text-ink-2">{w.proof}</p>
                    <p className="mt-1 text-[12px] text-muted">
                      {w.author?.name ?? "—"}
                      {w.fromStage && w.toStage && w.fromStage !== w.toStage ? ` · ${STAGE_LABEL[w.fromStage]} → ${STAGE_LABEL[w.toStage]}` : ""}
                    </p>
                  </li>
                ))}
              </ul>
            </Card>
          )}

          <FoldCard title="Remarks & activity" closed={t.events[0] ? <ol><EventItem e={t.events[0]} last /></ol> : "Nothing yet."}>
            <p className="px-6 pb-4 text-[13px] text-muted">Internal unless marked as shown to the customer.</p>
            {caps.remark && (
              <div className="border-y border-line/80 bg-canvas/40 px-6 py-5">
                <RemarkComposer ticketId={t.id} canTag={caps.tag} technicians={technicians} selfId={actor.id} />
              </div>
            )}
            <Timeline t={t} />
          </FoldCard>
        </div>
      </div>
    </>
  );
}

const EVENT_ICON = {
  created: FilePlus2,
  stage_change: CircleDot,
  remark: MessageSquareText,
  assignment: UserRound,
  tag: AtSign,
  estimate_change: IndianRupee,
  credential_viewed: KeyRound,
  work_log: Wrench,
  qa_requested: ClipboardCheck,
  qa_approved: BadgeCheck,
  qa_rejected: ShieldX,
  payment: Wallet,
} as const;

const EVENT_TONE: Partial<Record<keyof typeof EVENT_ICON, string>> = {
  remark: "bg-ink text-white",
  qa_approved: "bg-ok-soft text-ok",
  qa_rejected: "bg-bad-soft text-bad",
  payment: "bg-ok-soft text-ok",
  qa_requested: "bg-info-soft text-info",
};

/** Vertical lifecycle timeline, oldest first, with exact timestamps and who did what. */
function Timeline({ t }: { t: TicketDetail }) {
  const events = [...t.events].reverse();
  return (
    <ol className="px-6 py-5">
      {events.map((e, i) => <EventItem key={e.id} e={e} last={i === events.length - 1} />)}
    </ol>
  );
}

function EventItem({ e, last }: { e: TicketDetail["events"][number]; last: boolean }) {
  const Icon = e.type === "tag" && e.body?.startsWith("Handoff") ? ArrowRightLeft : EVENT_ICON[e.type];
  const isRemark = e.type === "remark";
  return (
    <li className="relative flex gap-4 pb-5 last:pb-0">
      {!last && <span aria-hidden className="absolute top-8 bottom-0 left-[13px] w-px bg-line" />}
      <span className={cn("grid size-7 shrink-0 place-items-center rounded-full", EVENT_TONE[e.type] ?? "bg-canvas text-muted")}>
        <Icon className="size-3.5" />
      </span>
      <div className="min-w-0 flex-1 pt-0.5">
        <div className="flex flex-wrap items-baseline gap-x-2 text-[13px]">
          <span className="font-medium">{e.author?.name ?? "System"}</span>
          {e.author?.role && <span className="text-[12px] text-muted">{ROLE_LABEL[e.author.role as keyof typeof ROLE_LABEL] ?? e.author.role}</span>}
          <time dateTime={e.createdAt.toISOString()} className="tabular-nums text-subtle" title={timeAgo(e.createdAt)}>
            {fmtDateTime(e.createdAt)}
          </time>
          {e.visibility === "customer" && <Pill tone="ok" className="h-5 px-2 text-[11px]">Visible to customer</Pill>}
        </div>
        <p className={cn("mt-0.5 whitespace-pre-wrap text-[14px] leading-relaxed", isRemark ? "text-ink" : "text-ink-2")}>{e.body}</p>
      </div>
    </li>
  );
}

/** A card that starts closed, showing only its latest or summary, with a big arrow to open it. */
function FoldCard({ title, closed, children }: { title: string; closed: React.ReactNode; children: React.ReactNode }) {
  return (
    <Card className="overflow-hidden">
      <details className="group">
        <summary className="flex cursor-pointer list-none items-center justify-between gap-4 px-6 py-5 hover:bg-canvas/50 [&::-webkit-details-marker]:hidden">
          <div className="min-w-0 flex-1">
            <h2 className="text-[15px] font-semibold tracking-[-0.01em]">{title}</h2>
            <div className="mt-2 text-[13px] text-muted group-open:hidden">{closed}</div>
          </div>
          <ChevronDown aria-hidden className="size-8 shrink-0 text-ink-2 transition-transform group-open:rotate-180" />
        </summary>
        {children}
      </details>
    </Card>
  );
}

/** "6 working · 2 not tested", naming anything that was not working. */
function ChecklistSummary({ items }: { items: TicketDetail["preRepairChecklist"] }) {
  const bad = items.filter((c) => c.result === "not_working");
  const ok = items.filter((c) => c.result === "working").length;
  const untested = items.length - ok - bad.length;
  return (
    <>
      {bad.length > 0 && <span className="block font-medium text-bad">Not working: {bad.map((c) => c.label).join(", ")}</span>}
      {[ok && `${ok} working`, untested && `${untested} not tested`].filter(Boolean).join(" · ")}
    </>
  );
}
