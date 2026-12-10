"use client";

import { Eye, EyeOff, RotateCcw } from "lucide-react";
import { useState } from "react";
import { Input } from "@/components/ui/form";
import { cn } from "@/lib/utils";

/**
 * Attributes that keep browsers and password managers (Chrome, Safari, 1Password,
 * LastPass, Bitwarden, Dashlane) from filling or saving these fields: they hold
 * the customer's credentials, never the staff member's.
 */
export const NO_AUTOFILL = {
  autoComplete: "off",
  autoCorrect: "off",
  autoCapitalize: "off",
  spellCheck: false,
  "data-1p-ignore": true,
  "data-lpignore": "true",
  "data-bwignore": "true",
  "data-form-type": "other",
} as const;

/**
 * Masked input for the device passcode or account email, with show/hide.
 * Deliberately not type="password" (that is what triggers save-password prompts and
 * autofill); masking is done with CSS instead. Read-only until focused, so nothing
 * can be auto-filled on page load.
 */
export function SecretInput({
  name,
  id,
  defaultValue,
  placeholder,
  kind = "passcode",
}: {
  name: string;
  id?: string;
  defaultValue?: string;
  placeholder?: string;
  kind?: "passcode" | "email";
}) {
  const [show, setShow] = useState(false);
  const [armed, setArmed] = useState(false);
  return (
    <div className="relative">
      <Input
        id={id}
        name={name}
        type="text"
        inputMode={kind === "email" ? "email" : "text"}
        defaultValue={defaultValue}
        placeholder={placeholder}
        readOnly={!armed}
        onFocus={() => setArmed(true)}
        {...NO_AUTOFILL}
        style={show ? undefined : ({ WebkitTextSecurity: "disc" } as React.CSSProperties)}
        className={cn("pr-11 font-mono", kind === "passcode" && "tracking-[0.15em]")}
      />
      <button
        type="button"
        onClick={() => setShow((s) => !s)}
        className="absolute inset-y-0 right-0 grid w-11 place-items-center text-muted hover:text-ink"
        aria-label={show ? "Hide" : "Show"}
      >
        {show ? <EyeOff className="size-4" /> : <Eye className="size-4" />}
      </button>
    </div>
  );
}

const DOTS = [1, 2, 3, 4, 5, 6, 7, 8, 9];
const pos = (n: number) => ({ x: ((n - 1) % 3) * 50 + 25, y: Math.floor((n - 1) / 3) * 50 + 25 });

/** Draw an Android unlock pattern by tapping dots in order. Value: "1-4-7-8-9". */
export function PatternInput({ name, defaultValue = "" }: { name: string; defaultValue?: string }) {
  const [seq, setSeq] = useState<number[]>(defaultValue ? defaultValue.split("-").map(Number) : []);
  const value = seq.join("-");

  return (
    <div className="flex items-center gap-5">
      <input type="hidden" name={name} value={value} />
      <div className="relative size-[150px] shrink-0 rounded-2xl border border-line bg-canvas/70">
        <svg viewBox="0 0 150 150" className="absolute inset-0 size-full">
          {seq.slice(1).map((n, i) => {
            const a = pos(seq[i]);
            const b = pos(n);
            return <line key={i} x1={a.x} y1={a.y} x2={b.x} y2={b.y} stroke="#1d1d1f" strokeWidth={3} strokeLinecap="round" opacity={0.75} />;
          })}
        </svg>
        {DOTS.map((n) => {
          const p = pos(n);
          const idx = seq.indexOf(n);
          return (
            <button
              key={n}
              type="button"
              onClick={() => idx === -1 && setSeq((s) => [...s, n])}
              className={cn(
                "absolute grid size-9 -translate-x-1/2 -translate-y-1/2 place-items-center rounded-full text-[11px] font-semibold transition-all",
                idx === -1 ? "bg-surface text-subtle shadow-[0_0_0_1px_var(--color-line-strong)] hover:shadow-[0_0_0_2px_var(--color-ink)]" : "bg-ink text-white",
              )}
              style={{ left: p.x, top: p.y }}
              aria-label={`Dot ${n}`}
            >
              {idx === -1 ? "" : idx + 1}
            </button>
          );
        })}
      </div>
      <div className="flex min-w-0 flex-col gap-2 text-[13px]">
        <p className="text-muted">Tap the dots in the order the customer draws them.</p>
        <p className="font-mono text-ink">{value || <span className="text-subtle">No pattern</span>}</p>
        {seq.length > 0 && (
          <button type="button" onClick={() => setSeq([])} className="inline-flex w-fit items-center gap-1.5 text-muted hover:text-ink">
            <RotateCcw className="size-3.5" />
            Clear
          </button>
        )}
      </div>
    </div>
  );
}

/** Read-only pattern rendering (ticket view / print). */
export function PatternPreview({ value, size = 96 }: { value: string; size?: number }) {
  const seq = value.split("-").map(Number);
  return (
    <svg viewBox="0 0 150 150" width={size} height={size} className="rounded-xl border border-line bg-surface">
      {seq.slice(1).map((n, i) => {
        const a = pos(seq[i]);
        const b = pos(n);
        return <line key={i} x1={a.x} y1={a.y} x2={b.x} y2={b.y} stroke="#1d1d1f" strokeWidth={4} strokeLinecap="round" />;
      })}
      {DOTS.map((n) => {
        const p = pos(n);
        const idx = seq.indexOf(n);
        return (
          <g key={n}>
            <circle cx={p.x} cy={p.y} r={idx === -1 ? 5 : 13} fill={idx === -1 ? "#d2d2d7" : "#1d1d1f"} />
            {idx !== -1 && (
              <text x={p.x} y={p.y + 4.5} textAnchor="middle" fontSize="13" fontWeight="600" fill="white">
                {idx + 1}
              </text>
            )}
          </g>
        );
      })}
    </svg>
  );
}

/**
 * A field Chrome can neither autofill nor remember (IMEI / serial). Browsers key
 * saved entries on the field's name or id, so the visible box has no name and a
 * per-render id; the value is posted from a hidden input under the real name.
 * It also stays read-only until focused, so nothing is filled on page load.
 */
export function NoAutofillInput({
  name,
  id,
  value,
  onChange,
  className,
  ...props
}: Omit<React.ComponentProps<"input">, "name" | "value" | "onChange" | "id"> & { name: string; id: string; value: string; onChange: (v: string) => void }) {
  const [armed, setArmed] = useState(false);
  return (
    <>
      <input type="hidden" name={name} value={value} />
      <Input
        {...props}
        id={id}
        type="text"
        value={value}
        onChange={(e) => onChange(e.target.value)}
        readOnly={!armed}
        onFocus={() => setArmed(true)}
        onBlur={() => setArmed(false)}
        {...NO_AUTOFILL}
        autoComplete="off"
        className={className}
      />
    </>
  );
}
