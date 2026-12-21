import { PAYMENT_MODE_LABEL } from "@/lib/job-sheet";

export type PaymentMode = keyof typeof PAYMENT_MODE_LABEL;
export const UPI_REF = /^[A-Za-z0-9]{6,35}$/;
export const isPaymentMode = (v: unknown): v is PaymentMode => typeof v === "string" && v in PAYMENT_MODE_LABEL;

/**
 * How an advance was paid. Needs a method; the UPI transaction number may be left blank.
 * An older advance with no method may be left as it is, so old jobs can still be saved.
 */
export function readAdvance(
  input: { amount: number; mode?: string | null; reference?: string | null },
  before?: { advancePaid: number; advanceMode: PaymentMode | null },
): { values: { advancePaid: number; advanceMode: PaymentMode | null; advanceReference: string | null } } | { errors: Record<string, string[]> } {
  const { amount } = input;
  if (amount <= 0) return { values: { advancePaid: 0, advanceMode: null, advanceReference: null } };
  if (!isPaymentMode(input.mode)) {
    if (before && !before.advanceMode && before.advancePaid === amount) return { values: { advancePaid: amount, advanceMode: null, advanceReference: null } };
    return { errors: { advanceMode: ["Choose how the advance was paid."] } };
  }
  const ref = (input.reference ?? "").replace(/\s/g, "").toUpperCase();
  if (input.mode === "upi" && ref && !UPI_REF.test(ref)) return { errors: { advanceReference: ["Check the UPI transaction number: 6 to 35 letters or digits."] } };
  return { values: { advancePaid: amount, advanceMode: input.mode, advanceReference: input.mode === "upi" ? ref || null : null } };
}

/** When the advance was taken: first time there is one. Correcting it later keeps the day. */
export const advanceDate = (amount: number, before?: { advancePaid: number; advanceAt: Date | null }) =>
  amount <= 0 ? null : before && before.advancePaid > 0 ? before.advanceAt : new Date();

/** "UPI · Ref 412345678901" */
export const paymentText = (mode: PaymentMode, reference?: string | null) => `${PAYMENT_MODE_LABEL[mode]}${reference ? ` · Ref ${reference}` : ""}`;

/** An advance above the price is a typo, and it would inflate the money collected. */
export const advanceOverBill = (advance: number, bill: number | null) =>
  bill != null && advance > bill ? "The advance is more than the price. Check both amounts." : null;
