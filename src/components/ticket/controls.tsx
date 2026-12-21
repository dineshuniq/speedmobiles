"use client";

import { Check, Copy, Eye, EyeOff, LockKeyhole, X } from "lucide-react";
import { useEffect, useState, useTransition } from "react";
import { ActionForm, SubmitButton } from "@/components/ui/action-form";
import { Button } from "@/components/ui/button";
import { Field, Input, Select, Textarea } from "@/components/ui/form";
import { AdvanceFields } from "@/components/desk/advance-fields";
import { PatternPreview } from "@/components/desk/secure-inputs";
import { STAGE_LABEL, WARRANTY_OPTIONS, type TicketStage } from "@/lib/job-sheet";
import type { PaymentMode } from "@/lib/payment";
import { cn } from "@/lib/utils";
import {
  addPart,
  addRemark,
  assignTechnician,
  removePart,
  updateBilling,
  revealCredentials,
  setStage,
  type ActionState,
} from "@/server/actions/tickets";

/* ── Stage ─────────────────────────────────────────────────────────────── */

export function StageControl({ ticketId, current, stages }: { ticketId: string; current: TicketStage; stages: TicketStage[] }) {
  const [to, setTo] = useState<TicketStage>(current);
  return (
    <ActionForm action={setStage.bind(null, ticketId)} resetOnSuccess className="flex flex-col gap-3">
      <div className="flex flex-wrap gap-1.5">
        {stages.map((s) => (
          <button
            key={s}
            type="button"
            onClick={() => setTo(s)}
            className={cn(
              "h-8 rounded-full border px-3 text-[12.5px] font-medium transition-colors",
              to === s ? "border-ink bg-ink text-white" : "border-line text-ink-2 hover:border-ink/40",
              s === current && to !== s && "border-dashed",
            )}
          >
            {STAGE_LABEL[s]}
          </button>
        ))}
      </div>
      <input type="hidden" name="stage" value={to} />
      <Textarea name="note" placeholder="Add a note (optional)" className="min-h-[64px]" />
      <div className="flex flex-wrap items-center justify-between gap-3">
        <label className="flex cursor-pointer items-center gap-2 text-[13px] text-ink-2">
          <input type="checkbox" name="showCustomer" className="size-4 accent-[#1d1d1f]" />
          Show note to customer
        </label>
        <SubmitButton size="sm" pendingText="Updating…">
          {to === current ? "Save note" : `Move to ${STAGE_LABEL[to]}`}
        </SubmitButton>
      </div>
    </ActionForm>
  );
}

/* ── Assignment ────────────────────────────────────────────────────────── */

type TechOpt = { id: string; name: string; branchName: string | null };

export function AssignControl({ ticketId, current, technicians }: { ticketId: string; current: string | null; technicians: TechOpt[] }) {
  const groups = Object.entries(
    technicians.reduce<Record<string, TechOpt[]>>((acc, t) => {
      (acc[t.branchName ?? "No branch"] ??= []).push(t);
      return acc;
    }, {}),
  );
  return (
    <ActionForm action={assignTechnician.bind(null, ticketId)} className="flex gap-2">
      <Select name="technicianId" defaultValue={current ?? ""} className="h-9" aria-label="Technician">
        <option value="">Unassigned</option>
        {groups.map(([branch, techs]) => (
          <optgroup key={branch} label={branch}>
            {techs.map((t) => (
              <option key={t.id} value={t.id}>{t.name}</option>
            ))}
          </optgroup>
        ))}
      </Select>
      <SubmitButton size="sm" variant="secondary" className="h-9">Assign</SubmitButton>
    </ActionForm>
  );
}

/* ── Device password / pattern ─────────────────────────────────────────── */

export function CredentialsReveal({
  ticketId,
  hasPassword,
  hasPattern,
  hasAccount = false,
  purged,
}: {
  ticketId: string;
  hasPassword: boolean;
  hasPattern: boolean;
  hasAccount?: boolean;
  purged: boolean;
}) {
  const [data, setData] = useState<{ password: string | null; pattern: string | null; account?: string | null } | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [pending, start] = useTransition();
  const [left, setLeft] = useState(0);

  useEffect(() => {
    if (!data) return;
    const t = setInterval(() => setLeft((s) => (s <= 1 ? (setData(null), clearInterval(t), 0) : s - 1)), 1000);
    return () => clearInterval(t);
  }, [data]);

  if (purged) return <p className="text-[13px] text-muted">Erased automatically after the job was closed.</p>;
  if (!hasPassword && !hasPattern && !hasAccount) return <p className="text-[13px] text-muted">No password or pattern recorded.</p>;

  return (
    <div className="flex flex-col gap-3">
      {data ? (
        <div className="flex flex-wrap items-start gap-5">
          {data.password && (
            <div>
              <p className="text-[12px] text-muted">Password</p>
              <p className="mt-0.5 font-mono text-[20px] font-semibold tracking-[0.2em]">{data.password}</p>
            </div>
          )}
          {data.account && (
            <div>
              <p className="text-[12px] text-muted">Account on device</p>
              <p className="mt-0.5 font-mono text-[15px] font-semibold">{data.account}</p>
            </div>
          )}
          {data.pattern && (
            <div>
              <p className="mb-1 text-[12px] text-muted">Pattern</p>
              <PatternPreview value={data.pattern} size={92} />
            </div>
          )}
        </div>
      ) : (
        <div className="flex items-center gap-3 text-[14px]">
          {hasPassword && <span className="font-mono tracking-[0.3em] text-ink-2">••••••</span>}
          {hasPattern && <span className="rounded-full bg-black/[0.05] px-2.5 py-0.5 text-[12px] text-ink-2">Pattern set</span>}
          {hasAccount && <span className="rounded-full bg-black/[0.05] px-2.5 py-0.5 text-[12px] text-ink-2">Account email set</span>}
        </div>
      )}
      {error && <p className="text-[12px] text-bad">{error}</p>}
      <div className="flex items-center gap-3">
        {data ? (
          <Button size="sm" variant="subtle" onClick={() => setData(null)}>
            <EyeOff className="size-3.5" /> Hide ({left}s)
          </Button>
        ) : (
          <Button
            size="sm"
            variant="subtle"
            disabled={pending}
            onClick={() =>
              start(async () => {
                const r = await revealCredentials(ticketId);
                if (r.error) setError(r.error);
                else {
                  setLeft(30);
                  setData(r);
                }
              })
            }
          >
            <Eye className="size-3.5" /> {pending ? "Revealing…" : "Reveal"}
          </Button>
        )}
        <span className="flex items-center gap-1 text-[11px] text-subtle">
          <LockKeyhole className="size-3" /> Every reveal is logged
        </span>
      </div>
    </div>
  );
}

/* ── Parts used ────────────────────────────────────────────────────────── */

export function AddPartForm({ ticketId }: { ticketId: string }) {
  return (
    <ActionForm action={addPart.bind(null, ticketId)} resetOnSuccess hideMessage className="grid grid-cols-[1fr_56px_96px_auto] gap-2">
      <Input name="name" placeholder="Part name" className="h-9" aria-label="Part name" />
      <Input name="quantity" type="number" min={1} defaultValue={1} className="h-9 px-2 text-center" aria-label="Quantity" />
      <Input name="unitPrice" inputMode="decimal" placeholder="₹ each" className="h-9" aria-label="Unit price" />
      <SubmitButton size="sm" variant="secondary" className="h-9">Add</SubmitButton>
    </ActionForm>
  );
}

export function RemovePartButton({ ticketId, partId }: { ticketId: string; partId: string }) {
  const [pending, start] = useTransition();
  return (
    <button
      type="button"
      disabled={pending}
      onClick={() => start(() => removePart(ticketId, partId))}
      className="grid size-7 place-items-center rounded-full text-subtle hover:bg-black/[0.05] hover:text-bad"
      aria-label="Remove part"
    >
      <X className="size-3.5" />
    </button>
  );
}

/* ── Remarks & tags ────────────────────────────────────────────────────── */

export function RemarkComposer({
  ticketId,
  canTag,
  technicians,
  selfId,
}: {
  ticketId: string;
  canTag: boolean;
  technicians: TechOpt[];
  selfId: string;
}) {
  const [tags, setTags] = useState<string[]>([]);
  const [kind, setKind] = useState<"collaborate" | "handoff">("collaborate");
  const [picking, setPicking] = useState(false);
  const options = technicians.filter((t) => t.id !== selfId);

  const action = async (prev: ActionState, fd: FormData) => {
    const r = await addRemark(ticketId, prev, fd);
    if (r?.ok) {
      setTags([]);
      setPicking(false);
      setKind("collaborate");
    }
    return r;
  };

  return (
    <ActionForm action={action} resetOnSuccess className="flex flex-col gap-3">
      <Textarea name="body" placeholder="Add a remark, side note or update…" className="min-h-[76px]" />
      {tags.map((id) => <input key={id} type="hidden" name="tag" value={id} />)}
      <input type="hidden" name="kind" value={kind} />

      {canTag && picking && (
        <div className="rounded-2xl border border-line bg-canvas/60 p-3">
          <div className="mb-2.5 flex items-center justify-between gap-2">
            <p className="text-[12px] font-medium text-muted">Tag technicians</p>
            <div className="flex rounded-full bg-black/[0.05] p-0.5 text-[12px]">
              {(["collaborate", "handoff"] as const).map((k) => (
                <button
                  key={k}
                  type="button"
                  onClick={() => {
                    setKind(k);
                    if (k === "handoff") setTags((t) => t.slice(0, 1));
                  }}
                  className={cn("h-6 rounded-full px-2.5 font-medium", kind === k ? "bg-surface text-ink shadow-sm" : "text-muted")}
                >
                  {k === "collaborate" ? "Collaborate" : "Hand off"}
                </button>
              ))}
            </div>
          </div>
          <div className="flex flex-wrap gap-1.5">
            {options.map((t) => {
              const on = tags.includes(t.id);
              return (
                <button
                  key={t.id}
                  type="button"
                  onClick={() =>
                    setTags((cur) => (on ? cur.filter((x) => x !== t.id) : kind === "handoff" ? [t.id] : [...cur, t.id]))
                  }
                  className={cn(
                    "inline-flex h-7 items-center gap-1.5 rounded-full border px-2.5 text-[12px]",
                    on ? "border-ink bg-ink text-white" : "border-line-strong bg-surface text-ink-2 hover:border-ink/40",
                  )}
                >
                  {on && <Check className="size-3" />}
                  {t.name}
                  {t.branchName && <span className={on ? "text-white/60" : "text-subtle"}>· {t.branchName}</span>}
                </button>
              );
            })}
            {!options.length && <p className="text-[12px] text-muted">No other technicians.</p>}
          </div>
          {kind === "handoff" && <p className="mt-2 text-[12px] text-muted">The job is reassigned when they accept.</p>}
        </div>
      )}

      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-4">
          <label className="flex cursor-pointer items-center gap-2 text-[13px] text-ink-2">
            <input type="checkbox" name="showCustomer" className="size-4 accent-[#1d1d1f]" />
            Show to customer
          </label>
          {canTag && (
            <button type="button" onClick={() => setPicking((p) => !p)} className="text-[13px] font-medium text-ink-2 hover:text-ink">
              @ Tag{tags.length ? ` (${tags.length})` : ""}
            </button>
          )}
        </div>
        <SubmitButton size="sm" pendingText="Saving…">Post</SubmitButton>
      </div>
    </ActionForm>
  );
}

/* ── Misc ──────────────────────────────────────────────────────────────── */

export function CopyButton({ text, label = "Copy status link" }: { text: string; label?: string }) {
  const [ok, setOk] = useState(false);
  return (
    <Button
      variant="secondary"
      onClick={async () => {
        await navigator.clipboard.writeText(text);
        setOk(true);
        setTimeout(() => setOk(false), 1600);
      }}
    >
      {ok ? <Check className="size-4" /> : <Copy className="size-4" />}
      {ok ? "Copied" : label}
    </Button>
  );
}

/* ── Billing & warranty ────────────────────────────────────────────────── */

export type BillingPart = { id: string; name: string; productCode: string | null; warrantyMonths: number | null };

export function BillingForm({
  ticketId,
  values,
  parts = [],
  paidViaCounter = false,
}: {
  ticketId: string;
  values: { estimatedCost: string; finalAmount: string; advancePaid: string; advanceMode: PaymentMode | null; advanceReference: string | null; warrantyMonths: number; warrantyNotes: string; expectedDelivery: string; expectedDeliveryTime: string };
  parts?: BillingPart[];
  /** Payments were taken at the counter: the paid total is no longer typed in. */
  paidViaCounter?: boolean;
}) {
  const [estimate, setEstimate] = useState(values.estimatedCost);
  // null: the final amount follows the estimate, until someone types a different one.
  const [ownFinal, setOwnFinal] = useState<string | null>(values.finalAmount && values.finalAmount !== values.estimatedCost ? values.finalAmount : null);
  return (
    <ActionForm action={updateBilling.bind(null, ticketId)} className="flex flex-col gap-3">
      <div className="grid grid-cols-2 gap-3 sm:grid-cols-3">
        <Field label="Estimated cost (₹)">
          <Input name="estimatedCost" inputMode="decimal" value={estimate} onChange={(e) => setEstimate(e.target.value)} className="h-9 tabular-nums" />
        </Field>
        <Field label="Final amount (₹)">
          <Input name="finalAmount" inputMode="decimal" value={ownFinal ?? estimate} onChange={(e) => setOwnFinal(e.target.value)} className="h-9 tabular-nums" />
        </Field>
        {!paidViaCounter && (
          <AdvanceFields values={values} size="sm" />
        )}
        <Field label="Expected delivery date">
          <Input name="expectedDelivery" type="date" required defaultValue={values.expectedDelivery} className="h-9" />
        </Field>
        <Field label="Time">
          <Input name="expectedDeliveryTime" type="time" required step={900} defaultValue={values.expectedDeliveryTime || "18:00"} className="h-9" />
        </Field>
        <Field label="Job warranty">
          <Select name="warrantyMonths" defaultValue={String(values.warrantyMonths)} className="h-9">
            {WARRANTY_OPTIONS.map((m) => (
              <option key={m} value={m}>{m ? `${m} month${m === 1 ? "" : "s"}` : "No warranty"}</option>
            ))}
          </Select>
        </Field>
        <Field label="Warranty notes">
          <Input name="warrantyNotes" defaultValue={values.warrantyNotes} placeholder="e.g. Display only" className="h-9" />
        </Field>
      </div>
      {parts.length > 0 && (
        <div>
          <p className="mb-1.5 text-[13px] font-medium text-ink-2">Warranty per part</p>
          <ul className="divide-y divide-line overflow-hidden rounded-xl border border-line">
            {parts.map((p) => (
              <li key={p.id} className="flex items-center justify-between gap-3 bg-surface px-3 py-1.5">
                <span className="min-w-0 text-[13px]">
                  <span className="block truncate">{p.name}</span>
                  {p.productCode && <span className="block font-mono text-[11px] text-muted">{p.productCode}</span>}
                </span>
                <Select name={`partWarranty.${p.id}`} defaultValue={String(p.warrantyMonths ?? 0)} className="h-8 w-32 shrink-0 text-[13px]" aria-label={`Warranty for ${p.name}`}>
                  {WARRANTY_OPTIONS.map((m) => (
                    <option key={m} value={m}>{m ? `${m} mo` : "None"}</option>
                  ))}
                </Select>
              </li>
            ))}
          </ul>
        </div>
      )}
      <SubmitButton size="lg" variant="success" pendingText="Saving…" className="mt-1 w-full">
        {values.finalAmount ? "Update Price" : "Create Price"}
      </SubmitButton>
    </ActionForm>
  );
}
