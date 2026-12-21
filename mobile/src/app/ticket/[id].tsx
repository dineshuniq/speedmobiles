import { Feather } from "@expo/vector-icons";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Stack, useLocalSearchParams } from "expo-router";
import { useState } from "react";
import { ActivityIndicator, KeyboardAvoidingView, Linking, Pressable, ScrollView, Switch, Text, TextInput, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { StockPicker } from "@/components/stock-picker";
import { ChecklistGrid, Passcode, StageSheet } from "@/components/ticket-parts";
import { useToast } from "@/components/toast";
import { Badge, Button, Card, Chip, Empty, Input, KV, Label, Row, SectionTitle, StagePill } from "@/components/ui";
import { AdvanceInputs, advanceOk, advanceProblem, type Advance } from "@/components/advance-inputs";
import { balanceDue, PaymentBlock, QaBlock } from "@/components/workflow";
import { api, ApiError, ROLE_LABEL, type Tech, type TicketDetail } from "@/lib/api";
import { NEXT_STAGE, STAGE_LABEL, WARRANTY } from "@/lib/domain";
import { dateTime, dayLabel, deviceTitle, exactTime, firstName, inr, isRealDate, isTime, istParts, moneyText, rupeesToPaise, telUrl, timeAgo, whatsappUrl } from "@/lib/format";
import { success } from "@/lib/haptics";
import { confirm, useMoveStage } from "@/lib/hooks";
import { useSession } from "@/lib/session";
import { C, R, S, T } from "@/lib/theme";

export default function TicketScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const { me } = useSession();
  const insets = useSafeAreaInsets();
  const qc = useQueryClient();
  const toast = useToast();
  const move = useMoveStage();
  const [sheet, setSheet] = useState(false);

  const q = useQuery({ queryKey: ["ticket", id], queryFn: () => api<TicketDetail>(`tickets/${id}`) });
  const techs = useQuery({ queryKey: ["technicians"], queryFn: () => api<Tech[]>("technicians"), enabled: !!q.data && (q.data.caps.assign || q.data.caps.tag) });

  const refresh = () => {
    qc.invalidateQueries({ queryKey: ["ticket", id] });
    qc.invalidateQueries({ queryKey: ["stock", id] }); // removing a stocked part restocks it
    qc.invalidateQueries({ queryKey: ["home"] });
  };
  const post = useMutation({
    mutationFn: (v: { path: string; body?: unknown; method?: string }) => api<{ message?: string }>(`tickets/${id}/${v.path}`, { body: v.body ?? {}, method: v.method }),
    onSuccess: (r) => {
      success();
      if (r?.message) toast({ text: r.message, tone: "ok" });
      refresh();
    },
    onError: (e) => toast({ text: e instanceof ApiError ? e.message : "Something went wrong.", tone: "bad" }),
  });

  if (q.isLoading) {
    return (
      <View style={{ flex: 1, alignItems: "center", justifyContent: "center" }}>
        <ActivityIndicator color={C.ink} />
      </View>
    );
  }
  if (!q.data) return <Empty icon="alert-circle" title="Job sheet not available" body={(q.error as Error)?.message} />;

  const t = q.data;
  const caps = t.caps;
  const isTech = me?.role === "technician";
  const isDesk = !isTech;
  // Next obvious move (never Done — only a QA approval grants it).
  const next = NEXT_STAGE[t.stage];
  const canNext = !!next && caps.stages.includes(next);
  const mine = t.assignedTechnician?.id === me?.id;
  const device = deviceTitle(t);
  const due = balanceDue(t);
  const waText =
    t.stage === "done"
      ? `Hi ${firstName(t.customer.name)}, your ${device} (job ${t.jobSheetNo}) is ready for pickup at Speed Mobiles ${t.branch.name}.`
      : `Hi ${firstName(t.customer.name)}, an update on your ${device} (job ${t.jobSheetNo}) from Speed Mobiles: `;

  return (
    <KeyboardAvoidingView style={{ flex: 1, backgroundColor: C.bg }} behavior="padding" keyboardVerticalOffset={insets.top + 56}>
      <Stack.Screen options={{ title: t.jobSheetNo, headerTitleStyle: { fontSize: 16, fontWeight: "700" } }} />
      <ScrollView contentContainerStyle={{ padding: S.xl, paddingBottom: 140, gap: S.md, maxWidth: 760, width: "100%", alignSelf: "center" }} keyboardShouldPersistTaps="handled">
        {/* Hero */}
        <View style={{ gap: 8 }}>
          <Row wrap gap={8}>
            <StagePill stage={t.stage} big />
            <Badge text={`${t.branch.name.toUpperCase()} BRANCH`} tone="accent" />
            {t.customerViewCount > 0 && <Badge text={`Customer checked ${timeAgo(t.lastCustomerViewAt)}`} tone="info" />}
          </Row>
          <Text style={T.hero}>{device}</Text>
          <Text style={[T.body, { fontSize: 18, lineHeight: 25, color: C.ink2 }]}>{t.problemReported}</Text>
          <Text style={T.small}>
            {t.branch.name} · received {dateTime(t.receivedAt)}
          </Text>
          {t.expectedDeliveryAt && (
            <Row gap={6}>
              <Feather name="clock" size={15} color={C.ink2} />
              <Text style={[T.bodyStrong, { fontSize: 15 }]}>
                Expected {dayLabel(t.expectedDeliveryAt)}, {istParts(t.expectedDeliveryAt).hm}
              </Text>
            </Row>
          )}
        </View>

        {/* Who has it — shown to everyone who opens or scans the job */}
        <Card style={{ flexDirection: "row", alignItems: "center", gap: 12, paddingVertical: 12 }}>
          <View style={{ width: 40, height: 40, borderRadius: 20, backgroundColor: mine ? C.accentSoft : "#ECECE9", alignItems: "center", justifyContent: "center" }}>
            <Feather name="tool" size={18} color={mine ? C.accent : C.ink2} />
          </View>
          <View style={{ flex: 1 }}>
            <Text style={T.label}>Assigned specialist</Text>
            <Text style={T.h2}>{t.assignedTechnician ? (mine ? `${t.assignedTechnician.name} (you)` : t.assignedTechnician.name) : "Not assigned yet"}</Text>
          </View>
        </Card>

        {caps.qaLocked && (
          <View style={{ flexDirection: "row", gap: 10, padding: 14, borderRadius: R.md, backgroundColor: C.infoSoft }}>
            <Feather name="lock" size={18} color={C.info} />
            <Text style={{ flex: 1, color: C.info, fontSize: 14.5, lineHeight: 20 }}>
              {isTech ? "With the QA desk — locked until it’s approved or sent back to you." : "Waiting for quality check. Approve to mark it Done, or send it back with a reason."}
            </Text>
          </View>
        )}

        {/* Customer — desk gets one-tap contact */}
        <Card style={{ gap: 12 }}>
          <View>
            <Text style={T.bodyStrong}>{t.customer.name}</Text>
            <Text style={T.mono}>{t.customer.mobile}</Text>
          </View>
          {isDesk && (
            <Row gap={10}>
              <Button title="Call" icon="phone" variant="secondary" style={{ flex: 1 }} onPress={() => Linking.openURL(telUrl(t.customer.mobile))} />
              <Button title="WhatsApp" icon="message-circle" variant="secondary" style={{ flex: 1 }} onPress={() => Linking.openURL(whatsappUrl(t.customer.mobile, waText))} />
            </Row>
          )}
        </Card>

        {/* Claim if it's sitting unassigned */}
        {isTech && !t.assignedTechnicianId && !t.closedAt && (
          <Button title="Pick up this job" icon="plus-circle" variant="accent" size="lg" loading={post.isPending} onPress={() => post.mutate({ path: "claim", method: "POST" })} />
        )}

        {caps.qa && <QaBlock t={t} />}
        {caps.payment && (["done", "delivered"].includes(t.stage) || t.payments.length > 0) && <PaymentBlock t={t} />}

        {caps.revealCredentials && <Passcode ticketId={t.id} {...t.credentials} />}

        <SectionTitle title="Checked at intake" />
        <ChecklistGrid items={t.preRepairChecklist} />

        <Card style={{ paddingVertical: 6 }}>
          <KV k="Serial / IMEI" v={t.serialNumber ?? "Nil"} />
          {t.productConfiguration && <KV k="Configuration" v={t.productConfiguration} />}
          <KV k="Condition" v={t.condition ?? "—"} />
          {isDesk && <KV k="Estimate" v={inr(t.estimatedCost)} />}
          {t.createdBy && <KV k="Created by" v={`${t.createdBy.name} · ${ROLE_LABEL[t.createdBy.role] ?? t.createdBy.role}`} />}
          {t.qaCompletedAt && <KV k="QA passed" v={`${t.qaCompletedBy?.name ?? "—"} · ${exactTime(t.qaCompletedAt)}`} />}
        </Card>

        {caps.assign && <AssignBlock t={t} techs={techs.data ?? []} onAssign={(technicianId) => post.mutate({ path: "assign", body: { technicianId } })} />}
        {caps.billing && <BillingBlock t={t} onSave={(body) => post.mutate({ path: "billing", body })} />}
        <PartsBlock t={t} onAdd={(body) => post.mutate({ path: "parts", body })} onRemove={async (partId, name) => (await confirm("Remove this part?", `${name} comes off the job. If it came from stock, it goes back.`, "Remove", true)) && post.mutate({ path: `parts/${partId}`, method: "DELETE" })} />
        <WorkLogList t={t} />
        {caps.remark && <RemarkBlock t={t} techs={(techs.data ?? []).filter((x) => x.id !== me?.id)} canTag={caps.tag} onPost={(body) => post.mutate({ path: "remarks", body })} busy={post.isPending} />}
        <Timeline t={t} />
      </ScrollView>

      {/* Thumb-zone action bar */}
      {caps.stages.length > 0 && (
        <View style={{ position: "absolute", left: 0, right: 0, bottom: 0, paddingHorizontal: S.xl, paddingTop: 12, paddingBottom: insets.bottom + 12, backgroundColor: C.bg, borderTopWidth: 1, borderTopColor: C.line }}>
          <View style={{ flexDirection: "row", gap: 10, maxWidth: 760, width: "100%", alignSelf: "center" }}>
            <Button title="Stage" icon="sliders" variant="secondary" size="lg" onPress={() => setSheet(true)} />
            {canNext ? (
              <Button
                title={
                  next === "delivered"
                    ? "Hand over · Delivered"
                    : next === "quality_check"
                      ? "Send to QA"
                      : `Move to ${STAGE_LABEL[next!]}`
                }
                icon={next === "delivered" ? "check-circle" : next === "quality_check" ? "shield" : "arrow-right"}
                variant={next === "delivered" ? "success" : "primary"}
                size="lg"
                style={{ flex: 1 }}
                onPress={() => void move(t, next!, { proofRequired: caps.proofRequired })}
              />
            ) : (
              <View style={{ flex: 1, justifyContent: "center" }}>
                <Text style={T.small}>{t.closedAt ? "This job is closed." : t.stage === "quality_check" ? "Waiting for the QA decision above." : "Pick a stage."}</Text>
              </View>
            )}
          </View>
        </View>
      )}
      <StageSheet visible={sheet} onClose={() => setSheet(false)} current={t.stage} stages={caps.stages} onPick={(to, note, showCustomer) => void move(t, to, { note, showCustomer, proofRequired: caps.proofRequired })} />
    </KeyboardAvoidingView>
  );
}

/* ── blocks ─────────────────────────────────────────────────────────── */

function AssignBlock({ t, techs, onAssign }: { t: TicketDetail; techs: Tech[]; onAssign: (id: string | null) => void }) {
  const works = (x: Tech) => x.branchId === t.branch.id || !!x.branchIds?.includes(t.branch.id);
  const sorted = [...techs].filter(works);
  const pick = async (x: Tech) => {
    if (t.assignedTechnicianId !== x.id) return onAssign(x.id);
    if (await confirm(`Take this job off ${x.name}?`, "It goes back to unassigned.", "Unassign", true)) onAssign(null);
  };
  return (
    <>
      <SectionTitle title="Specialist" />
      <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 8 }}>
        {sorted.map((x) => (
          <Chip key={x.id} label={x.name} selected={t.assignedTechnicianId === x.id} onPress={() => void pick(x)} />
        ))}
        {sorted.length === 0 && <Text style={T.small}>No specialists work at {t.branch.name}.</Text>}
      </ScrollView>
    </>
  );
}

function BillingBlock({ t, onSave }: { t: TicketDetail; onSave: (b: object) => void }) {
  const p2r = (p: number | null) => (p == null ? "" : String(p / 100));
  const [est, setEst] = useState(p2r(t.estimatedCost));
  // null: the final amount follows the estimate, until someone types a different one.
  const [ownFin, setOwnFin] = useState<string | null>(t.finalAmount != null && t.finalAmount !== t.estimatedCost ? p2r(t.finalAmount) : null);
  const fin = ownFin ?? est;
  const [advance, setAdvance] = useState<Advance>({ advancePaid: t.advancePaid ? p2r(t.advancePaid) : "", advanceMode: t.advanceMode ?? "", advanceReference: t.advanceReference ?? "" });
  const advOk = advanceOk(advance) || (!t.advanceMode && !advance.advanceMode && rupeesToPaise(advance.advancePaid) === t.advancePaid); // older jobs have no method
  const [warranty, setWarranty] = useState(t.warrantyMonths ?? 0);
  const [partWarranty, setPartWarranty] = useState<Record<string, number>>(() => Object.fromEntries(t.parts.map((p) => [p.id, p.warrantyMonths ?? 0])));
  const due = istParts(t.expectedDeliveryAt);
  const [date, setDate] = useState(due.ymd);
  const [time, setTime] = useState(due.hm || "18:00");
  const paidAtCounter = t.payments.length > 0;
  const total = rupeesToPaise(fin) ?? rupeesToPaise(est) ?? 0;
  const balance = Math.max(0, total - (paidAtCounter ? t.advancePaid : rupeesToPaise(advance.advancePaid) ?? 0));
  const okDate = isRealDate(date) && isTime(time);
  const noPrice = !fin.trim() && !est.trim();
  return (
    <>
      <SectionTitle title="Bill & warranty" right={t.invoiceNo ? <Badge text={`INV ${t.invoiceNo}`} /> : undefined} />
      <Card style={{ gap: 14 }}>
        <Row gap={10}>
          <View style={{ flex: 1 }}>
            <Input label="Estimate ₹" value={est} onChangeText={(v) => setEst(moneyText(v))} keyboardType="decimal-pad" />
          </View>
          <View style={{ flex: 1 }}>
            <Input label="Final ₹" value={fin} onChangeText={(v) => setOwnFin(moneyText(v))} keyboardType="decimal-pad" placeholder="—" />
          </View>
        </Row>
        {paidAtCounter ? (
          <KV k="Paid so far" v={inr(t.advancePaid)} />
        ) : (
          <AdvanceInputs value={advance} onChange={(v) => setAdvance((p) => ({ ...p, ...v }))} />
        )}
        <Row gap={10}>
          <View style={{ flex: 1.4 }}>
            <Input label="Expected date" value={date} onChangeText={setDate} placeholder="YYYY-MM-DD" keyboardType="numbers-and-punctuation" />
          </View>
          <View style={{ flex: 1 }}>
            <Input label="Time" value={time} onChangeText={setTime} placeholder="18:00" keyboardType="numbers-and-punctuation" error={!okDate ? "Check date / time" : undefined} />
          </View>
        </Row>
        <View style={{ gap: 8 }}>
          <Text style={{ fontSize: 13.5, fontWeight: "600", color: C.ink2 }}>Job warranty</Text>
          <Row wrap gap={8}>
            {WARRANTY.map((m) => (
              <Chip key={m} label={m ? `${m} mo` : "None"} selected={warranty === m} onPress={() => setWarranty(m)} />
            ))}
          </Row>
        </View>
        {t.parts.length > 0 && (
          <View style={{ gap: 10 }}>
            <Text style={{ fontSize: 13.5, fontWeight: "600", color: C.ink2 }}>Warranty per part</Text>
            {t.parts.map((p) => (
              <View key={p.id} style={{ gap: 6 }}>
                <Text style={T.body} numberOfLines={1}>
                  {p.name}
                  {p.stockUnit ? ` · ${p.stockUnit.productCode}` : ""}
                </Text>
                <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 6 }}>
                  {WARRANTY.map((m) => (
                    <Chip key={m} label={m ? `${m} mo` : "None"} selected={(partWarranty[p.id] ?? 0) === m} onPress={() => setPartWarranty((cur) => ({ ...cur, [p.id]: m }))} />
                  ))}
                </ScrollView>
              </View>
            ))}
          </View>
        )}
        <Row style={{ justifyContent: "space-between", paddingTop: 4 }}>
          <Text style={T.small}>Balance due</Text>
          <Text style={[T.h2, { fontVariant: ["tabular-nums"] }]}>{noPrice ? "No price yet" : inr(balance)}</Text>
        </Row>
        {!paidAtCounter && !advOk && <Text style={{ color: C.warn, fontSize: 14 }}>{advanceProblem(advance)}</Text>}
        <Button
          title={t.finalAmount != null ? "Update Price" : "Create Price"}
          icon="check"
          variant="success"
          size="lg"
          missing={!okDate ? "Check the date and time." : !paidAtCounter && !advOk && advanceProblem(advance)}
          onPress={() =>
            onSave({
              estimatedCost: est,
              finalAmount: fin,
              ...(paidAtCounter ? {} : advance),
              warrantyMonths: warranty,
              expectedDelivery: date,
              expectedDeliveryTime: time,
              partWarranty,
            })
          }
        />
      </Card>
    </>
  );
}

function PartsBlock({ t, onAdd, onRemove }: { t: TicketDetail; onAdd: (b: object) => void; onRemove: (id: string, name: string) => void }) {
  const [name, setName] = useState("");
  const [price, setPrice] = useState("");
  const [freeText, setFreeText] = useState(false);
  // Specialists fit parts through the work log (with proof); the desk can add them directly.
  const canAdd = t.caps.parts;
  if (!canAdd && t.parts.length === 0) return null;
  const total = t.parts.reduce((s, p) => s + (p.unitPrice ?? 0) * p.quantity, 0);
  return (
    <>
      <SectionTitle title="Parts used" right={total ? <Text style={T.small}>{inr(total)}</Text> : undefined} />
      <Card style={{ gap: 12 }}>
        {t.parts.map((p) => (
          <Row key={p.id} style={{ justifyContent: "space-between", alignItems: "flex-start" }}>
            <View style={{ flex: 1, gap: 2 }}>
              <Text style={T.body}>
                {p.name}
                {p.quantity > 1 ? ` × ${p.quantity}` : ""}
              </Text>
              {p.stockUnit ? (
                <Text style={[T.mono, { fontSize: 12.5 }]}>
                  {p.stockUnit.productCode}
                  {p.stockUnit.batchNo ? ` · batch ${p.stockUnit.batchNo}` : ""}
                </Text>
              ) : p.inventoryItemId ? (
                <Text style={{ fontSize: 12, fontWeight: "700", color: C.ok }}>From stock</Text>
              ) : null}
              {!!p.warrantyMonths && <Text style={{ fontSize: 12.5, color: C.ok, fontWeight: "600" }}>{p.warrantyMonths} mo warranty{p.warrantyExpiresAt ? ` · till ${dayLabel(p.warrantyExpiresAt)}` : " · starts on delivery"}</Text>}
            </View>
            <Text style={T.mono}>{p.unitPrice != null ? inr(p.unitPrice * p.quantity) : ""}</Text>
            {canAdd && (
              <Pressable onPress={() => onRemove(p.id, p.name)} hitSlop={10} accessibilityLabel={`Remove ${p.name}`} style={{ paddingLeft: 8 }}>
                <Feather name="x" size={18} color={C.muted} />
              </Pressable>
            )}
          </Row>
        ))}
        {canAdd && <StockPicker ticketId={t.id} device={deviceTitle(t)} />}
        {canAdd && (
          <Pressable onPress={() => setFreeText((v) => !v)} hitSlop={8}>
            <Text style={{ color: C.ink2, fontWeight: "600", fontSize: 14 }}>{freeText ? "Hide" : "Part not in stock? Add it by name"}</Text>
          </Pressable>
        )}
        {canAdd && freeText && (
          <Row gap={8}>
            <TextInput value={name} onChangeText={setName} placeholder="Part used" placeholderTextColor={C.subtle} style={partInput(2)} />
            <TextInput value={price} onChangeText={(v) => setPrice(moneyText(v))} placeholder="₹" keyboardType="decimal-pad" placeholderTextColor={C.subtle} style={partInput(1)} />
            <Button
              title="Add"
              size="sm"
              missing={!name.trim() && "Enter the part name."}
              onPress={() => {
                onAdd({ name: name.trim(), quantity: 1, unitPrice: price });
                setName("");
                setPrice("");
              }}
            />
          </Row>
        )}
      </Card>
    </>
  );
}
const partInput = (flex: number) => ({ flex, height: 44, borderWidth: 1, borderColor: C.lineStrong, borderRadius: R.sm, paddingHorizontal: 12, fontSize: 15, color: C.ink, backgroundColor: C.surface });

/** Action & Proof log: what was done, how it was checked, by whom and when. */
function WorkLogList({ t }: { t: TicketDetail }) {
  if (!t.workLogs.length && !t.qaReviews.length) return null;
  return (
    <>
      <SectionTitle title="Work & QA log" />
      <Card style={{ gap: 14 }}>
        {t.qaReviews.map((r) => (
          <View key={r.id} style={{ gap: 3 }}>
            <Row gap={6} wrap>
              <Badge text={r.result === "approved" ? "QA APPROVED" : "QA RETURNED"} tone={r.result === "approved" ? "ok" : "bad"} />
              <Text style={T.small}>
                {r.reviewer?.name ?? "—"} · {exactTime(r.createdAt)}
              </Text>
            </Row>
            {r.reason && <Text style={T.body}>{r.reason}</Text>}
          </View>
        ))}
        {t.workLogs.map((w) => (
          <View key={w.id} style={{ gap: 3, borderTopWidth: 1, borderTopColor: C.line, paddingTop: 12 }}>
            <Row gap={6} wrap>
              <Text style={T.bodyStrong}>{w.action}</Text>
              {w.toStage && w.toStage !== w.fromStage && <Badge text={`→ ${STAGE_LABEL[w.toStage]}`} tone="info" />}
            </Row>
            <Text style={[T.body, { color: C.ink2 }]}>Proof: {w.proof}</Text>
            <Text style={T.small}>
              {w.author?.name ?? "—"} · {exactTime(w.createdAt)}
            </Text>
          </View>
        ))}
      </Card>
    </>
  );
}

function RemarkBlock({ t, techs, canTag, onPost, busy }: { t: TicketDetail; techs: Tech[]; canTag: boolean; onPost: (b: object) => void; busy: boolean }) {
  const [body, setBody] = useState("");
  const [showCustomer, setShowCustomer] = useState(false);
  const [tags, setTags] = useState<string[]>([]);
  const [handoff, setHandoff] = useState(false);
  const [tagging, setTagging] = useState(false);
  const toggle = (id: string) => setTags((cur) => (cur.includes(id) ? cur.filter((x) => x !== id) : handoff ? [id] : [...cur, id]));
  return (
    <>
      <SectionTitle title="Remarks" />
      <Card style={{ gap: 12 }}>
        <TextInput
          value={body}
          onChangeText={setBody}
          placeholder="What did you find or do? (tap the mic on your keyboard to dictate)"
          placeholderTextColor={C.subtle}
          multiline
          style={{ minHeight: 84, fontSize: 16, color: C.ink, textAlignVertical: "top" }}
        />
        {tagging && (
          <View style={{ gap: 8 }}>
            <Row gap={8}>
              <Chip label="Ask for help" selected={!handoff} onPress={() => setHandoff(false)} />
              <Chip
                label="Hand over"
                icon="repeat"
                selected={handoff}
                onPress={() => {
                  setHandoff(true);
                  setTags((cur) => cur.slice(0, 1));
                }}
              />
            </Row>
            <Row wrap gap={8}>
              {techs.map((x) => (
                <Chip key={x.id} label={x.name} icon={tags.includes(x.id) ? "check" : undefined} selected={tags.includes(x.id)} onPress={() => toggle(x.id)} />
              ))}
            </Row>
          </View>
        )}
        <Row style={{ justifyContent: "space-between" }}>
          <Row gap={8}>
            <Switch value={showCustomer} onValueChange={setShowCustomer} trackColor={{ true: C.ok }} accessibilityLabel="Show to customer" />
            <Text style={T.small} onPress={() => setShowCustomer((v) => !v)}>Show to customer</Text>
          </Row>
          {canTag && (
            <Pressable onPress={() => setTagging((v) => !v)} hitSlop={8}>
              <Text style={{ color: C.ink, fontWeight: "700", fontSize: 15 }}>@ Tag{tags.length ? ` (${tags.length})` : ""}</Text>
            </Pressable>
          )}
        </Row>
        <Button
          title={tags.length ? (handoff ? "Post & hand over" : "Post & tag") : "Post remark"}
          icon="send"
          loading={busy}
          missing={!body.trim() && !tags.length && "Write a remark first."}
          onPress={() => {
            onPost({ body: body.trim(), showCustomer, tags, kind: handoff ? "handoff" : "collaborate" });
            setBody("");
            setTags([]);
            setTagging(false);
            setShowCustomer(false);
          }}
        />
      </Card>
    </>
  );
}

/** Vertical timeline, oldest first, with the exact time and who did it. */
function Timeline({ t }: { t: TicketDetail }) {
  const icon: Record<string, React.ComponentProps<typeof Feather>["name"]> = {
    created: "file-plus",
    stage_change: "git-commit",
    remark: "message-square",
    assignment: "user",
    tag: "at-sign",
    estimate_change: "credit-card",
    credential_viewed: "key",
    work_log: "tool",
    qa_requested: "shield",
    qa_approved: "check-circle",
    qa_rejected: "corner-up-left",
    payment: "check-square",
    part_added: "package",
  };
  const tone: Record<string, string> = { qa_approved: C.ok, qa_rejected: C.bad, payment: C.ok, qa_requested: C.info };
  const events = [...t.events].reverse();
  return (
    <>
      <SectionTitle title="Timeline" />
      <View style={{ gap: 0 }}>
        {events.map((e, i) => {
          const strong = e.type === "remark";
          const bg = tone[e.type] ?? (strong ? C.ink : "#E9E9E6");
          const fg = tone[e.type] || strong ? "#FFF" : C.muted;
          return (
            <View key={e.id} style={{ flexDirection: "row", gap: 12 }}>
              <View style={{ alignItems: "center" }}>
                <View style={{ width: 30, height: 30, borderRadius: 15, backgroundColor: bg, alignItems: "center", justifyContent: "center" }}>
                  <Feather name={icon[e.type] ?? "circle"} size={14} color={fg} />
                </View>
                {i < events.length - 1 && <View style={{ width: 1.5, flex: 1, backgroundColor: C.line, marginVertical: 2 }} />}
              </View>
              <View style={{ flex: 1, paddingBottom: 18, gap: 2 }}>
                <Row gap={6} wrap>
                  <Text style={{ fontSize: 14, fontWeight: "700", color: C.ink }}>{e.author?.name ?? "System"}</Text>
                  {e.author?.role && <Text style={T.small}>{ROLE_LABEL[e.author.role]}</Text>}
                  {e.visibility === "customer" && <Badge text="CUSTOMER SEES" tone="ok" />}
                </Row>
                <Text style={[T.small, { fontVariant: ["tabular-nums"] }]}>{exactTime(e.createdAt)}</Text>
                <Text style={[T.body, { color: strong ? C.ink : C.ink2 }]}>{e.body}</Text>
              </View>
            </View>
          );
        })}
      </View>
      <Label style={{ textAlign: "center", marginTop: 8 }}>{t.events.length} events</Label>
    </>
  );
}
