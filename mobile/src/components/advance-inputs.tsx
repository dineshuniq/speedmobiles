import { Text, View } from "react-native";
import { Chip, Input, Row } from "@/components/ui";
import { UPI_REF } from "@/lib/domain";
import { moneyText } from "@/lib/format";
import { C } from "@/lib/theme";

export type Advance = { advancePaid: string; advanceMode: "" | "upi" | "cash"; advanceReference: string };

const hasAdvance = (a: Advance) => Number(a.advancePaid.replace(/[^\d.]/g, "")) > 0;
/** What is still missing about the advance, or null. */
export function advanceProblem(a: Advance): string | null {
  if (!hasAdvance(a) || a.advanceMode === "cash") return null;
  if (!a.advanceMode) return "Choose how the advance was paid.";
  return !a.advanceReference.trim() || UPI_REF.test(a.advanceReference.trim()) ? null : "The UPI number needs 6 to 35 letters or digits.";
}
export const advanceOk = (a: Advance) => !advanceProblem(a);

/** Advance amount; once there is one, how it was paid, and the transaction number for UPI. */
export function AdvanceInputs({ value, onChange }: { value: Advance; onChange: (v: Partial<Advance>) => void }) {
  return (
    <View style={{ gap: 12 }}>
      <Input label="Advance paid ₹" value={value.advancePaid} onChangeText={(v) => onChange({ advancePaid: moneyText(v) })} keyboardType="decimal-pad" placeholder="0" />
      {hasAdvance(value) && (
        <View style={{ gap: 8 }}>
          <Text style={{ fontSize: 13.5, fontWeight: "600", color: C.ink2 }}>Payment method (required)</Text>
          <Row gap={8}>
            <Chip label="UPI" icon="smartphone" selected={value.advanceMode === "upi"} onPress={() => onChange({ advanceMode: "upi" })} />
            <Chip label="Cash" selected={value.advanceMode === "cash"} onPress={() => onChange({ advanceMode: "cash" })} />
          </Row>
        </View>
      )}
      {hasAdvance(value) && value.advanceMode === "upi" && (
        <Input label="UPI transaction number (optional)" value={value.advanceReference} onChangeText={(v) => onChange({ advanceReference: v.replace(/\s/g, "") })} autoCapitalize="characters" autoCorrect={false} placeholder="e.g. 412345678901" />
      )}
    </View>
  );
}
