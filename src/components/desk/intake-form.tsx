"use client";

import { LockKeyhole, Printer, Tag, UserRoundCheck } from "lucide-react";
import { useId, useState, useTransition } from "react";
import { ActionForm, SubmitButton, useActionResult, useFieldErrors } from "@/components/ui/action-form";
import { Field, FormMessage, Input, Select } from "@/components/ui/form";
import {
  SERVICE_TYPE_LABEL,
  emptyChecklist,
  normalizeMobile,
  type ChecklistEntry,
} from "@/lib/job-sheet";
import { cn } from "@/lib/utils";
import { findCustomerByMobile, type ActionState } from "@/server/actions/tickets";
import { ChecklistInput } from "./checklist-input";
import { DevicePicker } from "./device-picker";
import { IssueBlocks } from "./issue-blocks";

const CONDITION_HINTS = ["No physical damage", "Screen scratched", "Screen cracked", "Back glass cracked", "Frame dented", "Signs of liquid damage", "SIM tray missing"] as const;
const PROBLEM_HINTS = ["Display broken", "Not charging", "Battery drains fast", "Not powering on", "Speaker not working", "Mic not working", "Camera not working", "Network issue"] as const;
import { NoAutofillInput, PatternInput, SecretInput } from "./secure-inputs";

export type IntakeDefaults = {
  branchId?: string;
  serviceType?: keyof typeof SERVICE_TYPE_LABEL;
  mobile?: string;
  altMobile?: string | null;
  customerName?: string;
  brand?: string;
  deviceType?: string;
  model?: string;
  serialNumber?: string | null;
  productConfiguration?: string | null;
  condition?: string | null;
  problemReported?: string;
  checklist?: ChecklistEntry[];
  estimatedCost?: string;
  advancePaid?: string;
  expectedDelivery?: string;
  expectedDeliveryTime?: string;
  deviceModelId?: string | null;
  assignedTechnicianId?: string | null;
};

type Branch = { id: string; name: string; nextJobSheetNo: string };
type Tech = { id: string; name: string; branchId: string | null; branchIds?: string[] };
type Found = Awaited<ReturnType<typeof findCustomerByMobile>>;

export function IntakeForm({
  mode,
  action,
  branches,
  branchLocked,
  technicians,
  defaults = {},
  jobSheetNo,
  hasCredentials,
}: {
  mode: "create" | "edit";
  action: (prev: ActionState, form: FormData) => Promise<ActionState>;
  branches: Branch[];
  branchLocked: boolean;
  technicians: Tech[];
  defaults?: IntakeDefaults;
  jobSheetNo?: string;
  hasCredentials?: boolean;
}) {
  const [branchId, setBranchId] = useState(defaults.branchId ?? branches[0]?.id ?? "");
  const [found, setFound] = useState<Found>(null);
  const [lookingUp, startLookup] = useTransition();
  const [credAction, setCredAction] = useState<"keep" | "set" | "clear">(mode === "edit" && hasCredentials ? "keep" : "set");
  const [name, setName] = useState(defaults.customerName ?? "");
  const [altMobile, setAltMobile] = useState(defaults.altMobile ?? "");
  const [device, setDevice] = useState({
    id: (defaults.deviceModelId ?? null) as string | null,
    brand: defaults.brand ?? "",
    deviceType: defaults.deviceType ?? "",
    model: defaults.model ?? "",
    serialNumber: defaults.serialNumber ?? "",
    productConfiguration: defaults.productConfiguration ?? "",
  });
  const branch = branches.find((b) => b.id === branchId);
  const imeiId = `imei-${useId().replace(/[^a-z0-9]/gi, "")}`;

  function onMobile(v: string) {
    const m = normalizeMobile(v);
    if (mode !== "create" || m.length !== 10) {
      setFound(null);
      return;
    }
    startLookup(async () => {
      const c = await findCustomerByMobile(m);
      setFound(c);
      if (c) {
        setName(c.name);
        if (c.altMobile) setAltMobile(c.altMobile);
      }
    });
  }

  const dev = (k: Exclude<keyof typeof device, "id">) => ({
    value: device[k],
    // Typing over brand / device / model unlinks the catalogue entry (the server re-matches or adds it).
    onChange: (e: React.ChangeEvent<HTMLInputElement>) =>
      setDevice((d) => ({ ...d, [k]: e.target.value, ...(k === "brand" || k === "deviceType" || k === "model" ? { id: null } : {}) })),
  });

  return (
    <ActionForm action={action} hideMessage autoComplete="off" className="grid gap-8 lg:grid-cols-[minmax(0,1fr)_340px]">
      <div className="flex min-w-0 flex-col gap-6">
        {/* Customer */}
        <Section n="1" title="Customer" description="Search by mobile — returning customers fill in automatically.">
          <div className="grid gap-4 sm:grid-cols-2">
            <F name="mobile" label="Mobile number">
              <Input
                id="mobile"
                name="mobile"
                inputMode="tel"
                defaultValue={defaults.mobile}
                onChange={(e) => onMobile(e.target.value)}
                placeholder="99401 66443"
                autoComplete="off"
                autoFocus={mode === "create"}
                required
                className="font-mono tracking-wide"
              />
            </F>
            <F name="customerName" label="Name">
              <Input id="customerName" name="customerName" value={name} onChange={(e) => setName(e.target.value)} placeholder="Mr Karthick" required />
            </F>
          </div>
          {(found || lookingUp) && (
            <div className="mt-4 rounded-2xl bg-canvas px-4 py-3">
              {lookingUp ? (
                <p className="text-[13px] text-muted">Looking up…</p>
              ) : found ? (
                <>
                  <p className="flex items-center gap-2 text-[13px] font-medium text-ok">
                    <UserRoundCheck className="size-4" />
                    Returning customer · {found.ticketCount} previous job{found.ticketCount === 1 ? "" : "s"}
                  </p>
                  {found.devices.length > 0 && (
                    <div className="mt-2.5 flex flex-wrap items-center gap-2">
                      <span className="text-[12px] text-muted">Previous devices:</span>
                      {found.devices.map((d) => (
                        <button
                          key={`${d.brand}${d.deviceType}${d.model}`}
                          type="button"
                          onClick={() =>
                            setDevice({
                              id: d.deviceModelId ?? null,
                              brand: d.brand,
                              deviceType: d.deviceType,
                              model: d.model,
                              serialNumber: d.serialNumber ?? "",
                              productConfiguration: d.productConfiguration ?? "",
                            })
                          }
                          className="h-7 rounded-full border border-line-strong bg-surface px-3 text-[12px] font-medium hover:border-ink/50"
                        >
                          {d.brand} {d.deviceType} {d.model}
                        </button>
                      ))}
                    </div>
                  )}
                </>
              ) : null}
            </div>
          )}
          <div className="mt-4 grid gap-4 sm:grid-cols-2">
            <F name="altMobile" label="Alternate number" hint="Optional">
              <Input id="altMobile" name="altMobile" inputMode="tel" value={altMobile} onChange={(e) => setAltMobile(e.target.value)} className="font-mono tracking-wide" />
            </F>
          </div>
        </Section>

        {/* Device */}
        <Section n="2" title="Device" description="Pick from the catalogue so matching stock shows on the job — or create the device inline.">
          <F name="deviceModelId" label="Device model" hint="Start typing (iPhone 13…) and pick from the list. Not there? Add it from the search; duplicates are blocked." className="mb-4">
            <input type="hidden" name="deviceFromCatalogue" value="1" />
            <input type="hidden" name="brand" value={device.brand} />
            <input type="hidden" name="deviceType" value={device.deviceType} />
            <input type="hidden" name="model" value={device.model} />
            <DevicePicker
              // A previous device without a catalogue link: start the search with its name.
              key={device.id ?? `q:${device.brand} ${device.deviceType} ${device.model}`}
              value={{ id: device.id, brand: device.brand, deviceType: device.deviceType, model: device.model }}
              onChange={(v) => setDevice((d) => ({ ...d, ...v }))}
              initialQuery={!device.id ? [device.brand, device.deviceType, device.model].filter(Boolean).join(" ") : undefined}
            />
          </F>
          <div className="grid gap-4 sm:grid-cols-3">
            <F name="serialNumber" htmlFor={imeiId} label="Serial / IMEI" hint="Leave blank if not available">
              <NoAutofillInput
                id={imeiId}
                name="serialNumber"
                className="font-mono"
                value={device.serialNumber}
                onChange={(v) => setDevice((d) => ({ ...d, serialNumber: v }))}
              />
            </F>
            <F name="productConfiguration" label="Product configuration" hint="Storage, colour…" className="sm:col-span-2">
              <Input id="productConfiguration" name="productConfiguration" placeholder="128 GB · Midnight" {...dev("productConfiguration")} />
            </F>
          </div>
          <F name="condition" label="Condition of the product" hint="Type one point, press Enter. Each point can be edited or removed." className="mt-4">
            <IssueBlocks name="condition" defaultValue={defaults.condition} placeholder="e.g. Minor scratches on frame" suggestions={CONDITION_HINTS} />
          </F>
        </Section>

        {/* Security */}
        <Section
          n="3"
          title={
            <span className="inline-flex items-center gap-2">
              Device password & pattern <LockKeyhole className="size-3.5 text-accent" />
            </span>
          }
          description="Encrypted, hidden by default, and erased 5 days after the job is closed."
        >
          {mode === "edit" && hasCredentials && (
            <div className="mb-4 flex flex-wrap gap-2">
              <input type="hidden" name="credentialsAction" value={credAction} />
              {(["keep", "set", "clear"] as const).map((a) => (
                <button
                  key={a}
                  type="button"
                  onClick={() => setCredAction(a)}
                  className={cn(
                    "h-8 rounded-full border px-3.5 text-[13px]",
                    credAction === a ? "border-ink bg-ink text-white" : "border-line-strong text-ink-2 hover:border-ink/50",
                  )}
                >
                  {{ keep: "Keep current", set: "Replace", clear: "Remove" }[a]}
                </button>
              ))}
            </div>
          )}
          {mode === "edit" && !hasCredentials && <input type="hidden" name="credentialsAction" value="set" />}
          {credAction === "set" && (
            <div className="grid gap-6 xl:grid-cols-[minmax(220px,1fr)_auto]">
              <div className="flex max-w-sm flex-col gap-4">
                <F name="devicePassword" label="Password / passcode" hint="Leave blank if none">
                  <SecretInput id="devicePassword" name="devicePassword" placeholder="••••••" />
                </F>
                <F name="deviceAccount" label="Account on the device" hint="Apple ID / Google email, if the customer shares it">
                  <SecretInput id="deviceAccount" name="deviceAccount" placeholder="name@icloud.com" kind="email" />
                </F>
              </div>
              <F name="securityPattern" label="Security pattern">
                <PatternInput name="securityPattern" />
              </F>
            </div>
          )}
          {credAction === "keep" && <p className="text-[13px] text-muted">The stored password / pattern stays as it is.</p>}
          {credAction === "clear" && <p className="text-[13px] text-bad">The stored password / pattern will be removed on save.</p>}
        </Section>

        {/* Problem & checklist */}
        <Section n="4" title="Problem & pre-repair check">
          <F name="problemReported" label="Problems reported by the customer" hint="One problem per block: type it, press Enter.">
            <IssueBlocks name="problemReported" defaultValue={defaults.problemReported} placeholder="e.g. Earpiece not audible during calls" suggestions={PROBLEM_HINTS} />
          </F>
          <div className="mt-6">
            <ChecklistInput name="checklist" initial={defaults.checklist ?? emptyChecklist()} />
          </div>
        </Section>

        {/* Service */}
        <Section n="5" title="Service, estimate & delivery">
          <div className="grid gap-4 sm:grid-cols-2">
            <F name="serviceType" label="Service type">
              <Select id="serviceType" name="serviceType" defaultValue={defaults.serviceType ?? "carry_in"}>
                {Object.entries(SERVICE_TYPE_LABEL).map(([v, l]) => (
                  <option key={v} value={v}>{l}</option>
                ))}
              </Select>
            </F>
            {mode === "create" ? (
              <F name="assignedTechnicianId" label="Technician" hint="Optional — can be assigned later">
                <Select id="assignedTechnicianId" name="assignedTechnicianId" defaultValue="">
                  <option value="">Assign later</option>
                  {technicians
                    .filter((t) => (t.branchIds?.length ? t.branchIds.includes(branchId) : !t.branchId || t.branchId === branchId))
                    .map((t) => (
                      <option key={t.id} value={t.id}>{t.name}</option>
                    ))}
                </Select>
              </F>
            ) : (
              <input type="hidden" name="assignedTechnicianId" value="" />
            )}
            <F name="estimatedCost" label="Estimated cost (₹)">
              <Input id="estimatedCost" name="estimatedCost" inputMode="decimal" defaultValue={defaults.estimatedCost} placeholder="3,800" className="tabular-nums" />
            </F>
            <F name="advancePaid" label="Advance paid (₹)" hint="Optional">
              <Input id="advancePaid" name="advancePaid" inputMode="decimal" defaultValue={defaults.advancePaid} placeholder="0" className="tabular-nums" />
            </F>
            <F name="expectedDelivery" label="Expected delivery date">
              <Input id="expectedDelivery" name="expectedDelivery" type="date" required min={mode === "create" ? todayIst() : undefined} defaultValue={defaults.expectedDelivery} />
            </F>
            <F name="expectedDeliveryTime" label="Expected delivery time">
              <Input id="expectedDeliveryTime" name="expectedDeliveryTime" type="time" required step={900} defaultValue={defaults.expectedDeliveryTime ?? "18:00"} />
            </F>
          </div>
        </Section>
      </div>

      {/* Aside */}
      <aside className="lg:sticky lg:top-24 lg:self-start">
        <div className="rounded-3xl border border-line/80 bg-surface p-6 shadow-soft">
          <p className="text-[12px] font-medium uppercase tracking-[0.08em] text-muted">Job sheet</p>
          <p className="mt-2 font-mono text-[20px] font-semibold tracking-tight">
            {jobSheetNo ?? branch?.nextJobSheetNo ?? "—"}
          </p>
          {mode === "create" && <p className="mt-1 text-[12px] text-subtle">Number is confirmed when you save.</p>}

          <div className="mt-5">
            {branchLocked || mode === "edit" ? (
              <>
                <input type="hidden" name="branchId" value={branchId} />
                <p className="text-[13px] text-muted">
                  Location <span className="ml-1 font-medium text-ink">{branch?.name}</span>
                </p>
              </>
            ) : (
              <F name="branchId" label="Location">
                <Select id="branchId" name="branchId" value={branchId} onChange={(e) => setBranchId(e.target.value)}>
                  {branches.map((b) => (
                    <option key={b.id} value={b.id}>{b.name}</option>
                  ))}
                </Select>
              </F>
            )}
          </div>

          <AsideMessage />
          {mode === "create" ? (
            <>
              <TermsCheckbox />
              <div className="mt-6 flex flex-col gap-2">
                <SubmitButton name="intent" value="print" size="lg" pendingText="Creating…" className="w-full">
                  <Printer className="size-4" />
                  Create & print
                </SubmitButton>
                <SubmitButton name="intent" value="label" variant="secondary" className="w-full">
                  <Tag className="size-4" />
                  Create & print label
                </SubmitButton>
                <SubmitButton name="intent" value="save" variant="ghost" className="w-full">
                  Create without printing
                </SubmitButton>
              </div>
            </>
          ) : (
            <div className="mt-6">
              <input type="hidden" name="termsAcknowledged" value="on" />
              <SubmitButton size="lg" pendingText="Saving…" className="w-full">Save changes</SubmitButton>
            </div>
          )}
        </div>
      </aside>
    </ActionForm>
  );
}

function todayIst() {
  return new Date().toLocaleDateString("en-CA", { timeZone: "Asia/Kolkata" });
}

function AsideMessage() {
  const state = useActionResult();
  return state?.message ? <div className="mt-5"><FormMessage state={state} /></div> : null;
}

function TermsCheckbox() {
  const errors = useFieldErrors();
  return (
    <label
      className={cn(
        "mt-6 flex cursor-pointer gap-3 rounded-2xl border p-4 text-[13px] leading-relaxed",
        errors.termsAcknowledged ? "border-bad/40 bg-bad-soft" : "border-line bg-canvas/60",
      )}
    >
      <input type="checkbox" name="termsAcknowledged" className="mt-0.5 size-4 shrink-0 accent-[#1d1d1f]" />
      <span className="text-ink-2">
        Customer has read and accepts the <strong className="font-semibold text-ink">terms & conditions</strong> printed on the job sheet.
      </span>
    </label>
  );
}

function Section({ n, title, description, children }: { n: string; title: React.ReactNode; description?: string; children: React.ReactNode }) {
  return (
    <section className="rounded-3xl border border-line/80 bg-surface p-6 shadow-soft sm:p-7">
      <div className="mb-5 flex items-start gap-3">
        <span className="mt-0.5 grid size-6 shrink-0 place-items-center rounded-full bg-canvas font-mono text-[11px] text-muted">{n}</span>
        <div>
          <h2 className="text-[16px] font-semibold tracking-[-0.01em]">{title}</h2>
          {description && <p className="mt-0.5 text-[13px] text-muted">{description}</p>}
        </div>
      </div>
      {children}
    </section>
  );
}

/** Field wired to ActionForm errors by name. */
function F({ name, ...props }: React.ComponentProps<typeof Field> & { name: string }) {
  const errors = useFieldErrors();
  return <Field htmlFor={name} error={errors[name]} {...props} />;
}
