import { Feather } from "@expo/vector-icons";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useState } from "react";
import { Modal, Pressable, ScrollView, Text, TextInput, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { api, ApiError, type StockPick, type TicketDetail } from "@/lib/api";
import { CASH_NOTES, QA_CHECKS, STAGE_LABEL, STAGE_TONE, UPI_REF, type CheckResult, type Stage } from "@/lib/domain";
import { inr } from "@/lib/format";
import { error as hapticError, success, tap } from "@/lib/haptics";
import { C, R, S, T } from "@/lib/theme";
import { ChecklistGrid } from "./ticket-parts";
import { useToast } from "./toast";
import { Badge, Button, Card, Chip, Input, Row, SectionTitle } from "./ui";

/** Shared mutation plumbing: toast + refresh the job, home and lists. */
function useTicketPost<T extends { message?: string }>(ticketId: string, path: string) {
  const qc = useQueryClient();
  const toast = useToast();
  return useMutation({
    mutationFn: (body: object) => api<T>(`tickets/${ticketId}/${path}`, { body }),
    onSuccess: (r) => {
      success();
      if (r?.message) toast({ text: r.message, tone: "ok" });
    },
    onError: (e) => {
      hapticError();
      toast({ text: e instanceof ApiError ? e.message : "Something went wrong.", tone: "bad" });
    },
    onSettled: () => {
      qc.invalidateQueries({ queryKey: ["ticket", ticketId] });
      qc.invalidateQueries({ queryKey: ["stock", ticketId] });
      qc.invalidateQueries({ queryKey: ["home"] });
      qc.invalidateQueries({ queryKey: ["tickets"] });
      qc.invalidateQueries({ queryKey: ["qa"] });
    },
  });
}

export const balanceDue = (t: Pick<TicketDetail, "finalAmount" | "estimatedCost" | "advancePaid">) =>
  Math.max(0, (t.finalAmount ?? t.estimatedCost ?? 0) - (t.advancePaid ?? 0));

/* ── Action & Proof work log (technicians) ─────────────────────────────── */

/**
 * Technicians don't pick a free stage: every move is a logged action with proof.
 * "Log only" records work without moving. A part chosen here is deducted from
 * stock in the same transaction as the log entry.
 */
export function WorkLogSheet({ t, visible, onClose }: { t: TicketDetail; visible: boolean; onClose: () => void }) {
  const insets = useSafeAreaInsets();
  const [to, setTo] = useState<Stage | null>(null);
  const [action, setAction] = useState("");
  const [proof, setProof] = useState("");
  const [part, setPart] = useState<StockPick | null>(null);
  const [code, setCode] = useState("");
  const [pickPart, setPickPart] = useState(false);
  const [q, setQ] = useState("");
  const stock = useQuery({ queryKey: ["stock", t.id], queryFn: () => api<StockPick[]>(`tickets/${t.id}/stock`), enabled: visible && t.caps.parts });
  const post = useTicketPost(t.id, "stage");

  const reset = () => {
    setTo(null);
    setAction("");
    setProof("");
    setPart(null);
    setCode("");
    setPickPart(false);
    setQ("");
  };
  const close = () => {
    reset();
    onClose();
  };

  const okAction = action.trim().length >= 3;
  const okProof = proof.trim().length >= 10;
  const s = q.trim().toLowerCase();
  const items = (stock.data ?? []).filter((i) => i.quantity > 0 && (s ? `${i.name} ${i.category} ${i.compatibleWith ?? ""}`.toLowerCase().includes(s) : i.fit >= 2)).slice(0, 12);

  return (
    <Modal visible={visible} animationType="slide" transparent onRequestClose={close}>
      <Pressable style={{ flex: 1, backgroundColor: C.overlay }} onPress={close} accessibilityLabel="Close" />
      <View style={{ backgroundColor: C.surface, borderTopLeftRadius: R.xl, borderTopRightRadius: R.xl, paddingBottom: insets.bottom + 16, maxHeight: "92%" }}>
        <View style={{ alignItems: "center", paddingTop: 10 }}>
          <View style={{ width: 40, height: 5, borderRadius: 3, backgroundColor: C.lineStrong }} />
        </View>
        <ScrollView contentContainerStyle={{ padding: S.xl, gap: 12 }} keyboardShouldPersistTaps="handled">
          <Text style={T.title}>Log work</Text>
          <Text style={T.small}>Every step needs what you did and how you checked it. Your name and the time are saved with it.</Text>

          <Text style={sub}>Then move the job to</Text>
          <Row wrap gap={8}>
            <Chip label="Stay here (log only)" selected={to === null} onPress={() => setTo(null)} />
            {t.caps.stages.map((st) => (
              <Chip key={st} label={st === "quality_check" ? "Send to QA" : STAGE_LABEL[st]} icon={st === "quality_check" ? "shield" : undefined} selected={to === st} onPress={() => setTo(st)} />
            ))}
          </Row>
          {to === "quality_check" && (
            <View style={{ padding: 12, borderRadius: R.md, backgroundColor: C.infoSoft }}>
              <Text style={{ color: C.info, fontSize: 14, lineHeight: 20 }}>The job goes to the QA desk and is locked for you until it’s approved or sent back.</Text>
            </View>
          )}

          <Input label="Action taken" value={action} onChangeText={setAction} placeholder="Replaced battery, cleaned charging port…" error={action && !okAction ? "At least 3 characters." : undefined} />
          <Input
            label="Proof / test result"
            value={proof}
            onChangeText={setProof}
            multiline
            style={{ height: 100, textAlignVertical: "top", paddingTop: 12 }}
            placeholder="Charged 20→45% in 30 min, battery health 100%, no heating"
            error={proof && !okProof ? "Describe the check in at least 10 characters." : undefined}
          />

          {t.caps.parts && (
            <View style={{ gap: 8 }}>
              <Row style={{ justifyContent: "space-between" }}>
                <Text style={sub}>Part used (optional)</Text>
                {part ? (
                  <Text style={link} onPress={() => setPart(null)}>Remove</Text>
                ) : (
                  <Text style={link} onPress={() => setPickPart((v) => !v)}>{pickPart ? "Hide" : "Pick from stock"}</Text>
                )}
              </Row>
              {part && (
                <Card style={{ gap: 8, backgroundColor: C.bg }}>
                  <Text style={T.bodyStrong}>{part.name}</Text>
                  <Text style={T.small}>Deducted from stock when you save · {part.quantity} left now</Text>
                  <Input label="Product code on the part" value={code} onChangeText={(v) => setCode(v.toUpperCase())} autoCapitalize="characters" placeholder="Leave blank to use the oldest unit" />
                </Card>
              )}
              {!part && pickPart && (
                <View style={{ gap: 8 }}>
                  <TextInput value={q} onChangeText={setQ} placeholder="Search stock…" placeholderTextColor={C.subtle} style={field} />
                  {stock.isLoading && <Text style={T.small}>Checking stock…</Text>}
                  {items.map((i) => (
                    <Pressable
                      key={i.id}
                      onPress={() => {
                        tap();
                        setPart(i);
                        setPickPart(false);
                      }}
                      style={{ flexDirection: "row", alignItems: "center", gap: 10, padding: 12, borderRadius: R.md, backgroundColor: C.bg }}
                    >
                      <View style={{ flex: 1 }}>
                        <Text style={T.bodyStrong} numberOfLines={2}>{i.name}</Text>
                        <Text style={T.small}>{[i.category, i.grade, inr(i.sellPrice)].filter(Boolean).join(" · ")}</Text>
                      </View>
                      <Text style={{ fontSize: 13, fontWeight: "700", color: i.quantity <= 2 ? C.warn : C.muted }}>{i.quantity} left</Text>
                    </Pressable>
                  ))}
                  {!stock.isLoading && items.length === 0 && <Text style={T.small}>{s ? `No stock matches “${q}”.` : "Nothing stocked for this device — search all stock."}</Text>}
                </View>
              )}
            </View>
          )}

          <Button
            title={to ? (to === "quality_check" ? "Save & send to QA" : `Save & move to ${STAGE_LABEL[to]}`) : "Save work log"}
            icon="check"
            size="lg"
            disabled={!okAction || !okProof}
            loading={post.isPending}
            onPress={() =>
              post.mutate(
                { stage: to, workLog: { action: action.trim(), proof: proof.trim(), itemId: part?.id ?? null, productCode: code.trim() || null } },
                { onSuccess: close },
              )
            }
            style={{ marginTop: 6 }}
          />
        </ScrollView>
      </View>
    </Modal>
  );
}

/* ── QA decision (job creator, manager, admin) ─────────────────────────── */

export function QaBlock({ t }: { t: TicketDetail }) {
  const [result, setResult] = useState<"approved" | "rejected">("approved");
  const [checks, setChecks] = useState<Record<string, CheckResult>>(() => Object.fromEntries(QA_CHECKS.map((c) => [c.key, "not_tested" as CheckResult])));
  const [reason, setReason] = useState("");
  const post = useTicketPost(t.id, "qa");
  const fixed = checks.repair_verified === "working";
  const failed = QA_CHECKS.filter((c) => checks[c.key] === "not_working").map((c) => c.label);
  const canSubmit = result === "approved" ? fixed : reason.trim().length >= 5;

  return (
    <>
      <SectionTitle title="Quality check" right={<Badge text={t.assignedTechnician ? `By ${t.assignedTechnician.name}` : "QA"} tone="info" />} />
      <Card style={{ gap: 14 }}>
        <Row gap={8}>
          <Chip label="Approve" icon="check-circle" selected={result === "approved"} onPress={() => setResult("approved")} />
          <Chip label="Send back" icon="corner-up-left" selected={result === "rejected"} onPress={() => setResult("rejected")} />
        </Row>
        <ChecklistGrid master={QA_CHECKS} items={QA_CHECKS.map((c) => ({ key: c.key, label: c.label, result: checks[c.key] }))} onChange={(k, r) => setChecks((cur) => ({ ...cur, [k]: r }))} />
        {result === "approved" && !fixed && <Text style={{ color: C.warn, fontSize: 13.5 }}>Mark “Problem fixed” as working to approve.</Text>}
        {result === "approved" && failed.length > 0 && <Text style={{ color: C.warn, fontSize: 13.5 }}>Not working: {failed.join(", ")}. These will be noted on the job.</Text>}
        <Input
          label={result === "rejected" ? "Reason (sent to the specialist)" : "Note (optional)"}
          value={reason}
          onChangeText={setReason}
          multiline
          style={{ height: 88, textAlignVertical: "top", paddingTop: 12 }}
          placeholder={result === "rejected" ? "Earpiece still crackles on calls" : ""}
          error={result === "rejected" && reason && reason.trim().length < 5 ? "Say what needs fixing." : undefined}
        />
        <Button
          title={result === "approved" ? "Approve · mark Done" : "Reject · reopen job"}
          icon={result === "approved" ? "check-circle" : "corner-up-left"}
          variant={result === "approved" ? "success" : "danger"}
          disabled={!canSubmit}
          loading={post.isPending}
          onPress={() => post.mutate({ result, reason: reason.trim() || null, checklist: QA_CHECKS.map((c) => ({ key: c.key, result: checks[c.key] })) })}
        />
      </Card>
    </>
  );
}

/* ── Payment: UPI reference or cash denomination counter ───────────────── */

export function PaymentBlock({ t }: { t: TicketDetail }) {
  const due = balanceDue(t);
  const [mode, setMode] = useState<"upi" | "cash">("upi");
  const [ref, setRef] = useState("");
  const [notes, setNotes] = useState<Record<string, number>>({});
  const [coins, setCoins] = useState("");
  const post = useTicketPost<{ message?: string; change?: number }>(t.id, "payment");

  const counted = CASH_NOTES.reduce((a, n) => a + n * (notes[n] ?? 0) * 100, 0) + Math.round((Number(coins) || 0) * 100);
  const change = counted - due;
  const okUpi = UPI_REF.test(ref.trim());
  const step = (n: number, d: number) => setNotes((cur) => ({ ...cur, [n]: Math.max(0, (cur[n] ?? 0) + d) }));

  return (
    <>
      <SectionTitle title="Collect payment" right={<Text style={[T.h2, { fontVariant: ["tabular-nums"] }]}>{inr(due)}</Text>} />
      <Card style={{ gap: 14 }}>
        {due <= 0 ? (
          <Row gap={8}>
            <Feather name="check-circle" size={18} color={C.ok} />
            <Text style={T.body}>Fully paid.</Text>
          </Row>
        ) : (
          <>
            <Row gap={8}>
              <Chip label="UPI" icon="smartphone" selected={mode === "upi"} onPress={() => setMode("upi")} />
              <Chip label="Cash" icon="dollar-sign" selected={mode === "cash"} onPress={() => setMode("cash")} />
            </Row>
            {mode === "upi" ? (
              <Input
                label="UPI transaction / reference ID"
                value={ref}
                onChangeText={(v) => setRef(v.replace(/\s/g, "").toUpperCase())}
                autoCapitalize="characters"
                autoCorrect={false}
                placeholder="412345678901"
                error={ref && !okUpi ? "6–35 letters or digits." : undefined}
              />
            ) : (
              <View style={{ gap: 8 }}>
                {CASH_NOTES.map((n) => (
                  <Row key={n} style={{ justifyContent: "space-between" }}>
                    <Text style={[T.bodyStrong, { width: 70 }]}>₹{n}</Text>
                    <Row gap={6}>
                      <Stepper icon="minus" onPress={() => step(n, -1)} label={`One less ₹${n}`} />
                      <TextInput
                        value={notes[n] ? String(notes[n]) : ""}
                        onChangeText={(v) => setNotes((cur) => ({ ...cur, [n]: Math.max(0, Math.floor(Number(v.replace(/\D/g, "")) || 0)) }))}
                        keyboardType="number-pad"
                        placeholder="0"
                        placeholderTextColor={C.subtle}
                        accessibilityLabel={`Number of ₹${n} notes`}
                        style={[field, { width: 64, textAlign: "center" }]}
                      />
                      <Stepper icon="plus" onPress={() => step(n, 1)} label={`One more ₹${n}`} />
                    </Row>
                    <Text style={[T.mono, { width: 80, textAlign: "right" }]}>{inr(n * (notes[n] ?? 0) * 100)}</Text>
                  </Row>
                ))}
                <Input label="Coins ₹" value={coins} onChangeText={setCoins} keyboardType="decimal-pad" placeholder="0" />
                <View style={{ padding: 12, borderRadius: R.md, backgroundColor: change < 0 ? C.warnSoft : C.okSoft, gap: 2 }}>
                  <Row style={{ justifyContent: "space-between" }}>
                    <Text style={T.body}>Counted</Text>
                    <Text style={[T.bodyStrong, { fontVariant: ["tabular-nums"] }]}>{inr(counted)}</Text>
                  </Row>
                  <Row style={{ justifyContent: "space-between" }}>
                    <Text style={T.body}>{change < 0 ? "Short by" : "Change to give"}</Text>
                    <Text style={[T.bodyStrong, { color: change < 0 ? C.warn : C.ok, fontVariant: ["tabular-nums"] }]}>{inr(Math.abs(change))}</Text>
                  </Row>
                </View>
              </View>
            )}
            <Button
              title={`Received ${inr(due)}`}
              icon="check"
              variant="success"
              disabled={mode === "upi" ? !okUpi : change < 0}
              loading={post.isPending}
              onPress={() =>
                post.mutate(mode === "upi" ? { mode, reference: ref.trim() } : { mode, notes, coins: Number(coins) || 0 }, {
                  onSuccess: () => {
                    setRef("");
                    setNotes({});
                    setCoins("");
                  },
                })
              }
            />
          </>
        )}
        {t.payments.map((p) => (
          <Row key={p.id} style={{ justifyContent: "space-between", borderTopWidth: 1, borderTopColor: C.line, paddingTop: 10 }}>
            <View style={{ flex: 1 }}>
              <Text style={T.bodyStrong}>
                {p.mode === "upi" ? "UPI" : "Cash"} · {inr(p.amount)}
              </Text>
              <Text style={T.small}>
                {p.mode === "upi" ? `Ref ${p.reference}` : p.changeGiven ? `Got ${inr(p.tendered)}, change ${inr(p.changeGiven)}` : "Exact cash"}
                {p.receivedBy ? ` · ${p.receivedBy.name}` : ""}
              </Text>
            </View>
          </Row>
        ))}
      </Card>
    </>
  );
}

function Stepper({ icon, onPress, label }: { icon: "plus" | "minus"; onPress: () => void; label: string }) {
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={label}
      onPress={() => {
        tap();
        onPress();
      }}
      hitSlop={4}
      style={({ pressed }) => ({ width: 40, height: 40, borderRadius: 20, backgroundColor: pressed ? "#E2E2DE" : "#ECECE9", alignItems: "center", justifyContent: "center" })}
    >
      <Feather name={icon} size={18} color={C.ink} />
    </Pressable>
  );
}

/* ── small shared bits ─────────────────────────────────────────────────── */

export function StageDot({ stage }: { stage: Stage }) {
  const tone = STAGE_TONE[stage];
  return <View style={{ width: 10, height: 10, borderRadius: 5, backgroundColor: tone.fg === "#FFFFFF" ? C.ink : tone.fg }} />;
}

const sub = { fontSize: 13.5, fontWeight: "600" as const, color: C.ink2 };
const link = { color: C.info, fontWeight: "700" as const, fontSize: 14 };
const field = { height: 44, borderWidth: 1, borderColor: C.lineStrong, borderRadius: R.sm, paddingHorizontal: 12, fontSize: 16, color: C.ink, backgroundColor: C.surface };
