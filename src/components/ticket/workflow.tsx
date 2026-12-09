"use client";

import { Banknote, CheckCircle2, Coins, QrCode, ShieldCheck, Undo2, Wrench } from "lucide-react";
import { useMemo, useState } from "react";
import { ActionForm, SubmitButton, useFieldErrors } from "@/components/ui/action-form";
import { Field, Input, Select, Textarea } from "@/components/ui/form";
import { ChecklistInput } from "@/components/desk/checklist-input";
import { CASH_NOTES, QA_CHECKS, STAGE_LABEL, type TicketStage } from "@/lib/job-sheet";
import { cn, formatINR } from "@/lib/utils";
import { collectPayment, decideQa, setStage } from "@/server/actions/tickets";
import type { PickerItem } from "./parts-picker";

/* ── Technician: Action & Proof log, the only way to move a job ───────── */

const LOG_ONLY = "" as const;

export function WorkLogControl({
  ticketId,
  current,
  stages,
  stock,
}: {
  ticketId: string;
  current: TicketStage;
  stages: TicketStage[];
  stock: PickerItem[];
}) {
  const [to, setTo] = useState<TicketStage | typeof LOG_ONLY>(stages[0] ?? LOG_ONLY);
  const [action, setAction] = useState("");
  const [proof, setProof] = useState("");
  const [itemId, setItemId] = useState("");
  const inStock = stock.filter((i) => i.quantity > 0);
  const ready = action.trim().length >= 3 && proof.trim().length >= 10;

  return (
    <ActionForm
      action={async (prev, fd) => {
        const r = await setStage(ticketId, prev, fd);
        if (r?.ok) {
          setAction("");
          setProof("");
          setItemId("");
        }
        return r;
      }}
      resetOnSuccess
      className="flex flex-col gap-3"
    >
      <div>
        <p className="mb-1.5 text-[12px] font-medium text-muted">Next step</p>
        <div className="flex flex-wrap gap-1.5">
          {stages.map((s) => (
            <StageChip key={s} on={to === s} onClick={() => setTo(s)}>
              {s === "quality_check" ? <span className="inline-flex items-center gap-1"><ShieldCheck className="size-3.5" /> Send to QA</span> : STAGE_LABEL[s]}
            </StageChip>
          ))}
          <StageChip on={to === LOG_ONLY} onClick={() => setTo(LOG_ONLY)}>
            Log work only
          </StageChip>
        </div>
        <p className="mt-1.5 text-[12px] text-subtle">Now: {STAGE_LABEL[current]}</p>
      </div>
      <input type="hidden" name="stage" value={to} />

      <Field label="Action taken" hint="What did you do?">
        <Input name="logAction" value={action} onChange={(e) => setAction(e.target.value)} placeholder="e.g. Replaced display assembly" className="h-9" />
      </Field>
      <Field label="Proof / findings" hint="Test results, readings, what you verified (10+ characters)">
        <Textarea
          name="logProof"
          value={proof}
          onChange={(e) => setProof(e.target.value)}
          placeholder="e.g. Touch tested all corners, True Tone restored, no dead pixels"
          className="min-h-[76px]"
        />
      </Field>

      <details className="rounded-xl border border-line bg-canvas/40 px-3 py-2" open={!!itemId}>
        <summary className="cursor-pointer text-[13px] font-medium text-ink-2">
          <Wrench className="mr-1 inline size-3.5" /> Part replaced from stock
        </summary>
        <div className="mt-2 grid gap-2">
          <Select name="logItemId" value={itemId} onChange={(e) => setItemId(e.target.value)} className="h-9" aria-label="Part from stock">
            <option value="">No part used</option>
            {inStock.map((i) => (
              <option key={i.id} value={i.id}>
                {i.name} · {i.quantity} left{i.fit >= 2 ? " · fits" : ""}
              </option>
            ))}
          </Select>
          {itemId && (
            <Input name="logProductCode" placeholder="Scan / type product code (optional — oldest unit otherwise)" className="h-9 font-mono uppercase" />
          )}
          <p className="text-[11px] text-subtle">One unit is deducted from stock and linked to this job when you submit.</p>
        </div>
      </details>

      <Textarea name="note" placeholder="Note for the job timeline (optional)" className="min-h-[52px]" />
      <div className="flex flex-wrap items-center justify-between gap-3">
        <label className="flex cursor-pointer items-center gap-2 text-[13px] text-ink-2">
          <input type="checkbox" name="showCustomer" className="size-4 accent-[#1d1d1f]" />
          Show note to customer
        </label>
        <SubmitButton size="sm" pendingText="Saving…" disabled={!ready}>
          {to ? (to === "quality_check" ? "Send to QA" : `Log & move to ${STAGE_LABEL[to]}`) : "Save work log"}
        </SubmitButton>
      </div>
    </ActionForm>
  );
}

function StageChip({ on, onClick, children }: { on: boolean; onClick: () => void; children: React.ReactNode }) {
  return (
    <button
      type="button"
      onClick={onClick}
      className={cn(
        "h-8 rounded-full border px-3 text-[12.5px] font-medium transition-colors",
        on ? "border-ink bg-ink text-white" : "border-line text-ink-2 hover:border-ink/40",
      )}
    >
      {children}
    </button>
  );
}

/* ── QA desk ──────────────────────────────────────────────────────────── */

export function QaPanel({ ticketId, techName }: { ticketId: string; techName: string | null }) {
  const [mode, setMode] = useState<"approve" | "reject">("approve");
  return (
    <ActionForm action={decideQa.bind(null, ticketId)} className="flex flex-col gap-4">
      <p className="text-[13px] text-ink-2">
        {techName ? `${techName} sent this job for a quality check.` : "This job is waiting for a quality check."} The technician can’t edit it until you decide.
      </p>
      <div className="flex rounded-full bg-black/[0.05] p-0.5 text-[13px]">
        {(["approve", "reject"] as const).map((m) => (
          <button
            key={m}
            type="button"
            onClick={() => setMode(m)}
            className={cn("h-8 flex-1 rounded-full font-medium", mode === m ? "bg-surface text-ink shadow-sm" : "text-muted")}
          >
            {m === "approve" ? "Approve" : "Send back"}
          </button>
        ))}
      </div>
      <ChecklistInput name="checklist" initial={QA_CHECKS.map((c) => ({ key: c.key, label: c.label, result: "not_tested" as const }))} />
      {mode === "reject" ? (
        <>
          <Field label="Reason for sending back">
            <Textarea name="reason" required minLength={5} placeholder="What failed? The technician sees this." className="min-h-[70px]" />
          </Field>
          <input type="hidden" name="result" value="rejected" />
          <SubmitButton variant="secondary" pendingText="Sending back…">
            <Undo2 className="size-4" /> Reject & reopen for technician
          </SubmitButton>
        </>
      ) : (
        <>
          <input type="hidden" name="result" value="approved" />
          <p className="text-[12px] text-subtle">“Reported problem fixed” must be marked Working. Approval stamps your name and the time.</p>
          <SubmitButton pendingText="Approving…">
            <CheckCircle2 className="size-4" /> Approve — ready for pickup
          </SubmitButton>
        </>
      )}
    </ActionForm>
  );
}

/* ── Payment counter ──────────────────────────────────────────────────── */

const UPI_REF = /^[A-Za-z0-9]{6,35}$/;

export function PaymentPanel({ ticketId, due }: { ticketId: string; due: number }) {
  const [mode, setMode] = useState<"upi" | "cash">("upi");
  const [ref, setRef] = useState("");
  const [count, setCount] = useState<Record<number, string>>({});
  const [coins, setCoins] = useState("");

  const tendered = useMemo(
    () => CASH_NOTES.reduce((a, n) => a + n * (Number(count[n]) || 0), 0) * 100 + Math.round((Number(coins) || 0) * 100),
    [count, coins],
  );
  const change = tendered - due;
  const upiOk = UPI_REF.test(ref.trim());
  const cashOk = tendered >= due;

  if (due <= 0) return <p className="flex items-center gap-2 text-[13px] text-ok"><CheckCircle2 className="size-4" /> Fully paid.</p>;

  return (
    <ActionForm
      action={async (prev, fd) => {
        const r = await collectPayment(ticketId, prev, fd);
        if (r?.ok) {
          setRef("");
          setCount({});
          setCoins("");
        }
        return r;
      }}
      className="flex flex-col gap-4"
    >
      <div className="flex items-baseline justify-between">
        <span className="text-[13px] text-muted">Payable now</span>
        <span className="text-[22px] font-semibold tabular-nums">{formatINR(due, { decimals: true })}</span>
      </div>
      <input type="hidden" name="mode" value={mode} />
      <div className="grid grid-cols-2 gap-2">
        <ModeButton on={mode === "upi"} onClick={() => setMode("upi")} icon={<QrCode className="size-4" />}>UPI</ModeButton>
        <ModeButton on={mode === "cash"} onClick={() => setMode("cash")} icon={<Banknote className="size-4" />}>Cash</ModeButton>
      </div>

      {mode === "upi" ? (
        <Field label="UPI transaction / reference ID" hint="Required. Find it in the customer’s payment app (UTR).">
          <Input
            name="reference"
            value={ref}
            onChange={(e) => setRef(e.target.value.replace(/\s/g, ""))}
            placeholder="e.g. 412345678901"
            className="h-10 font-mono uppercase"
            autoComplete="off"
          />
        </Field>
      ) : (
        <CashCounter count={count} setCount={setCount} coins={coins} setCoins={setCoins} tendered={tendered} change={change} />
      )}

      <SubmitButton pendingText="Recording…" disabled={mode === "upi" ? !upiOk : !cashOk}>
        Complete payment
      </SubmitButton>
      {mode === "cash" && !cashOk && tendered > 0 && (
        <p className="text-[12px] text-bad">Short by {formatINR(due - tendered, { decimals: true })}.</p>
      )}
    </ActionForm>
  );
}

function ModeButton({ on, onClick, icon, children }: { on: boolean; onClick: () => void; icon: React.ReactNode; children: React.ReactNode }) {
  return (
    <button
      type="button"
      onClick={onClick}
      aria-pressed={on}
      className={cn(
        "flex h-11 items-center justify-center gap-2 rounded-xl border text-[14px] font-medium transition-colors",
        on ? "border-ink bg-ink text-white" : "border-line text-ink-2 hover:border-ink/40",
      )}
    >
      {icon}
      {children}
    </button>
  );
}

function CashCounter({
  count,
  setCount,
  coins,
  setCoins,
  tendered,
  change,
}: {
  count: Record<number, string>;
  setCount: (f: (c: Record<number, string>) => Record<number, string>) => void;
  coins: string;
  setCoins: (v: string) => void;
  tendered: number;
  change: number;
}) {
  const errors = useFieldErrors();
  return (
    <div className="flex flex-col gap-2">
      <ul className="divide-y divide-line overflow-hidden rounded-xl border border-line">
        {CASH_NOTES.map((n) => {
          const c = Number(count[n]) || 0;
          return (
            <li key={n} className="grid grid-cols-[72px_1fr_auto] items-center gap-3 bg-surface px-3 py-1.5">
              <span className="font-semibold tabular-nums">₹{n}</span>
              <div className="flex items-center gap-1.5">
                <button type="button" aria-label={`One less ₹${n}`} onClick={() => setCount((x) => ({ ...x, [n]: String(Math.max(0, c - 1)) }))} className="grid size-7 place-items-center rounded-full bg-black/[0.05] text-[15px]">−</button>
                <Input
                  name={`note_${n}`}
                  inputMode="numeric"
                  value={count[n] ?? ""}
                  onChange={(e) => setCount((x) => ({ ...x, [n]: e.target.value.replace(/\D/g, "").slice(0, 4) }))}
                  placeholder="0"
                  className="h-8 w-14 px-1 text-center tabular-nums"
                  aria-label={`Number of ₹${n} notes`}
                />
                <button type="button" aria-label={`One more ₹${n}`} onClick={() => setCount((x) => ({ ...x, [n]: String(c + 1) }))} className="grid size-7 place-items-center rounded-full bg-black/[0.05] text-[15px]">+</button>
              </div>
              <span className="w-20 text-right text-[13px] tabular-nums text-muted">{c ? formatINR(c * n * 100) : ""}</span>
            </li>
          );
        })}
        <li className="grid grid-cols-[72px_1fr_auto] items-center gap-3 bg-surface px-3 py-1.5">
          <span className="inline-flex items-center gap-1 font-semibold"><Coins className="size-3.5" /> Coins</span>
          <Input name="coins" inputMode="decimal" value={coins} onChange={(e) => setCoins(e.target.value.replace(/[^\d.]/g, ""))} placeholder="₹ total" className="h-8 w-24 tabular-nums" aria-label="Coins total in rupees" />
          <span />
        </li>
      </ul>
      <div className="flex justify-between rounded-xl bg-canvas px-3 py-2 text-[14px]">
        <span className="text-muted">Counted</span>
        <span className="font-semibold tabular-nums">{formatINR(tendered, { decimals: true })}</span>
      </div>
      {change > 0 && (
        <div className="flex justify-between rounded-xl bg-warn-soft px-3 py-2 text-[14px] text-warn">
          <span>Give change</span>
          <span className="font-semibold tabular-nums">{formatINR(change, { decimals: true })}</span>
        </div>
      )}
      {errors.cash && <p className="text-[12px] text-bad">{errors.cash[0]}</p>}
    </div>
  );
}
