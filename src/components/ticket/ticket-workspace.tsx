import Link from "next/link";
import {
  ArrowRightLeft,
  AtSign,
  CircleDot,
  Eye,
  FilePlus2,
  IndianRupee,
  KeyRound,
  MessageSquareText,
  Pencil,
  Printer,
  UserRound,
} from "lucide-react";
import { ButtonLink } from "@/components/ui/button";
import { Card, CardHeader, DL } from "@/components/ui/card";
import { Pill, PublicStatusPill, StagePill } from "@/components/ui/status";
import { PUBLIC_STATUS_LABEL, SERVICE_TYPE_LABEL, STAGE_TO_PUBLIC, jobSheetToSlug } from "@/lib/job-sheet";
import { cn, fmtDate, fmtDateTime, fmtDay, formatINR, paiseToRupeesInput, timeAgo, toDateInput } from "@/lib/utils";
import type { Actor, TicketCaps } from "@/server/access";
import type { TechOption, TicketDetail } from "@/server/queries/tickets";
import {
  AssignControl,
  BillingForm,
  CopyButton,
  CredentialsReveal,
  IssueInvoiceButton,
  RemarkComposer,
  RemovePartButton,
  StageControl,
} from "./controls";
import { PartsPicker, type PickerItem } from "./parts-picker";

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
              <ButtonLink href={`/print/${t.id}`} target="_blank">
                <Printer className="size-4" /> Print job sheet
              </ButtonLink>
            )}
          </div>
        </div>
      </div>

      <div className="grid gap-6 lg:grid-cols-[minmax(0,1fr)_380px]">
        {/* Main column */}
        <div className="flex min-w-0 flex-col gap-6">
          <Card>
            <CardHeader title={`${t.brand} ${t.deviceType} ${t.model}`} description={t.productConfiguration ?? undefined} />
            <div className="px-6 pb-6">
              <div className="rounded-2xl bg-canvas px-5 py-4">
                <p className="text-[12px] font-medium uppercase tracking-[0.08em] text-muted">Problem reported by the customer</p>
                <p className="mt-1.5 text-[15px] leading-relaxed">{t.problemReported}</p>
              </div>
              <DL
                className="mt-5"
                items={[
                  ["Serial / IMEI", t.serialNumber ? <span className="font-mono">{t.serialNumber}</span> : "Nil"],
                  ["Condition", t.condition],
                  ["Expected by", t.expectedDeliveryAt ? fmtDay(t.expectedDeliveryAt) : null],
                  ["Created by", t.createdBy?.name],
                ]}
              />
            </div>
          </Card>

          <Card>
            <CardHeader title="Pre-repair check" description="Recorded at intake with the customer." />
            <ul className="grid grid-cols-2 gap-px border-t border-line/80 bg-line/80 sm:grid-cols-4">
              {t.preRepairChecklist.map((c) => (
                <li key={c.key} className="flex flex-col gap-1.5 bg-surface px-5 py-4">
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
          </Card>

          <Card>
            <CardHeader title="Remarks & activity" description="Internal unless marked as shown to the customer." />
            {caps.remark && (
              <div className="border-y border-line/80 bg-canvas/40 px-6 py-5">
                <RemarkComposer ticketId={t.id} canTag={caps.tag} technicians={technicians} selfId={actor.id} />
              </div>
            )}
            <Timeline t={t} />
          </Card>
        </div>

        {/* Side column */}
        <div className="flex flex-col gap-6">
          {caps.stages.length > 0 && (
            <Card>
              <CardHeader title="Status" description={`Customer sees “${PUBLIC_STATUS_LABEL[pub]}”.`} />
              <div className="px-6 pb-6">
                <StageControl ticketId={t.id} current={t.stage} stages={caps.stages} />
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

          <Card>
            <CardHeader
              title="Cost & warranty"
              action={t.invoiceNo ? <Pill tone="neutral">Invoice {t.invoiceNo}</Pill> : caps.billing ? <IssueInvoiceButton ticketId={t.id} /> : null}
            />
            <div className="px-6 pb-6">
              {caps.billing ? (
                <BillingForm
                  ticketId={t.id}
                  values={{
                    estimatedCost: paiseToRupeesInput(t.estimatedCost),
                    finalAmount: paiseToRupeesInput(t.finalAmount),
                    advancePaid: t.advancePaid ? paiseToRupeesInput(t.advancePaid) : "",
                    warrantyMonths: t.warrantyMonths ?? 0,
                    warrantyNotes: t.warrantyNotes ?? "",
                    expectedDelivery: toDateInput(t.expectedDeliveryAt),
                  }}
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
                        {p.inventoryItemId && <span className="block text-[11px] font-medium text-ok">From stock</span>}
                      </span>
                      <span className="flex items-center gap-1">
                        <span className="tabular-nums text-muted">{p.unitPrice != null ? formatINR(p.unitPrice * p.quantity) : ""}</span>
                        {caps.parts && <RemovePartButton ticketId={t.id} partId={p.id} />}
                      </span>
                    </li>
                  ))}
                </ul>
              )}
              {caps.parts ? (
                <PartsPicker ticketId={t.id} items={stock} device={`${t.deviceType === "Phone" ? t.brand : t.deviceType} ${t.model}`} />
              ) : (
                !t.parts.length && <p className="text-[13px] text-muted">None recorded.</p>
              )}
            </div>
          </Card>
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
} as const;

function Timeline({ t }: { t: TicketDetail }) {
  return (
    <ol className="px-6 py-5">
      {t.events.map((e, i) => {
        const Icon = e.type === "tag" && e.body?.startsWith("Handoff") ? ArrowRightLeft : EVENT_ICON[e.type];
        const isRemark = e.type === "remark";
        return (
          <li key={e.id} className="relative flex gap-4 pb-5 last:pb-0">
            {i < t.events.length - 1 && <span aria-hidden className="absolute top-8 bottom-0 left-[13px] w-px bg-line" />}
            <span className={cn("grid size-7 shrink-0 place-items-center rounded-full", isRemark ? "bg-ink text-white" : "bg-canvas text-muted")}>
              <Icon className="size-3.5" />
            </span>
            <div className="min-w-0 flex-1 pt-0.5">
              <div className="flex flex-wrap items-baseline gap-x-2 text-[13px]">
                <span className="font-medium">{e.author?.name ?? "System"}</span>
                <span className="text-subtle">{timeAgo(e.createdAt)}</span>
                {e.visibility === "customer" && <Pill tone="ok" className="h-5 px-2 text-[11px]">Visible to customer</Pill>}
              </div>
              <p className={cn("mt-0.5 whitespace-pre-wrap text-[14px] leading-relaxed", isRemark ? "text-ink" : "text-ink-2")}>{e.body}</p>
            </div>
          </li>
        );
      })}
    </ol>
  );
}
