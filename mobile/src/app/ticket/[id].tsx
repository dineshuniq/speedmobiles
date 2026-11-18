import { Feather } from "@expo/vector-icons";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Stack, useLocalSearchParams } from "expo-router";
import { useState } from "react";
import { ActivityIndicator, KeyboardAvoidingView, Linking, Platform, Pressable, ScrollView, Switch, Text, TextInput, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { StockPicker } from "@/components/stock-picker";
import { ChecklistGrid, Passcode, StageSheet } from "@/components/ticket-parts";
import { useToast } from "@/components/toast";
import { Badge, Button, Card, Chip, Empty, Input, KV, Label, Row, SectionTitle, StagePill } from "@/components/ui";
import { api, ApiError, type Tech, type TicketDetail } from "@/lib/api";
import { NEXT_STAGE, STAGE_LABEL, WARRANTY } from "@/lib/domain";
import { dateTime, dayLabel, deviceTitle, firstName, inr, rupeesToPaise, telUrl, timeAgo, whatsappUrl } from "@/lib/format";
import { success } from "@/lib/haptics";
import { useMoveStage } from "@/lib/hooks";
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
  const next = NEXT_STAGE[t.stage];
  const canNext = next && caps.stages.includes(next);
  const isDesk = me?.role !== "technician";
  const device = deviceTitle(t);
  const waText =
    t.stage === "done"
      ? `Hi ${firstName(t.customer.name)}, your ${device} (job ${t.jobSheetNo}) is ready for pickup at Speed Mobiles ${t.branch.name}.`
      : `Hi ${firstName(t.customer.name)}, an update on your ${device} (job ${t.jobSheetNo}) from Speed Mobiles: `;

  return (
    <KeyboardAvoidingView style={{ flex: 1, backgroundColor: C.bg }} behavior={Platform.OS === "ios" ? "padding" : undefined} keyboardVerticalOffset={90}>
      <Stack.Screen options={{ title: t.jobSheetNo, headerTitleStyle: { fontSize: 16, fontWeight: "700" } }} />
      <ScrollView contentContainerStyle={{ padding: S.xl, paddingBottom: 140, gap: S.md, maxWidth: 760, width: "100%", alignSelf: "center" }} keyboardShouldPersistTaps="handled">
        {/* Hero */}
        <View style={{ gap: 8 }}>
          <Row wrap gap={8}>
            <StagePill stage={t.stage} big />
            {t.customerViewCount > 0 && <Badge text={`Customer checked ${timeAgo(t.lastCustomerViewAt)}`} tone="info" />}
          </Row>
          <Text style={T.hero}>{device}</Text>
          <Text style={[T.body, { fontSize: 18, lineHeight: 25, color: C.ink2 }]}>{t.problemReported}</Text>
          <Text style={T.small}>
            {t.branch.name} · received {dateTime(t.receivedAt)}
            {t.expectedDeliveryAt ? ` · due ${dayLabel(t.expectedDeliveryAt)}` : ""}
          </Text>
        </View>

        {/* Customer — desk gets one-tap contact */}
        <Card style={{ gap: 12 }}>
          <Row style={{ justifyContent: "space-between" }}>
            <View style={{ flex: 1 }}>
              <Text style={T.bodyStrong}>{t.customer.name}</Text>
              <Text style={T.mono}>{t.customer.mobile}</Text>
            </View>
            {t.assignedTechnician && !isDesk && <Badge text={t.assignedTechnician.id === me?.id ? "YOUR JOB" : t.assignedTechnician.name} tone={t.assignedTechnician.id === me?.id ? "accent" : "neutral"} />}
          </Row>
          {isDesk && (
            <Row gap={10}>
              <Button title="Call" icon="phone" variant="secondary" style={{ flex: 1 }} onPress={() => Linking.openURL(telUrl(t.customer.mobile))} />
              <Button title="WhatsApp" icon="message-circle" variant="secondary" style={{ flex: 1 }} onPress={() => Linking.openURL(whatsappUrl(t.customer.mobile, waText))} />
            </Row>
          )}
        </Card>

        {/* Claim if it's sitting unassigned */}
        {me?.role === "technician" && !t.assignedTechnicianId && !t.closedAt && (
          <Button title="Pick up this job" icon="plus-circle" variant="accent" size="lg" loading={post.isPending} onPress={() => post.mutate({ path: "claim", method: "POST" })} />
        )}

        {caps.revealCredentials && <Passcode ticketId={t.id} {...t.credentials} />}

        <SectionTitle title="Checked at intake" />
        <ChecklistGrid items={t.preRepairChecklist} />

        <Card style={{ paddingVertical: 6 }}>
          <KV k="Serial / IMEI" v={t.serialNumber ?? "Nil"} />
          {t.productConfiguration && <KV k="Configuration" v={t.productConfiguration} />}
          <KV k="Condition" v={t.condition ?? "—"} />
          {isDesk && <KV k="Estimate" v={inr(t.estimatedCost)} />}
        </Card>

        {caps.assign && <AssignBlock t={t} techs={techs.data ?? []} onAssign={(technicianId) => post.mutate({ path: "assign", body: { technicianId } })} />}
        {caps.billing && <BillingBlock t={t} onSave={(body) => post.mutate({ path: "billing", body })} onInvoice={() => post.mutate({ path: "invoice", method: "POST" })} />}
        <PartsBlock t={t} onAdd={(body) => post.mutate({ path: "parts", body })} onRemove={(partId) => post.mutate({ path: `parts/${partId}`, method: "DELETE" })} />
        {caps.remark && <RemarkBlock t={t} techs={(techs.data ?? []).filter((x) => x.id !== me?.id)} canTag={caps.tag} onPost={(body) => post.mutate({ path: "remarks", body })} busy={post.isPending} />}
        <Timeline t={t} />
      </ScrollView>

      {/* Thumb-zone action bar */}
      {caps.stages.length > 0 && (
        <View style={{ position: "absolute", left: 0, right: 0, bottom: 0, paddingHorizontal: S.xl, paddingTop: 12, paddingBottom: insets.bottom + 12, backgroundColor: "rgba(245,245,242,0.96)", borderTopWidth: 1, borderTopColor: C.line }}>
          <View style={{ flexDirection: "row", gap: 10, maxWidth: 760, width: "100%", alignSelf: "center" }}>
            <Button title="Stage" icon="sliders" variant="secondary" size="lg" onPress={() => setSheet(true)} />
            {canNext ? (
              <Button
                title={next === "done" ? "Mark as Done" : next === "delivered" ? "Hand over · Delivered" : `Move to ${STAGE_LABEL[next!]}`}
                icon={next === "done" || next === "delivered" ? "check-circle" : "arrow-right"}
                variant={next === "done" || next === "delivered" ? "success" : "primary"}
                size="lg"
                style={{ flex: 1 }}
                onPress={() => move(t, next!)}
              />
            ) : (
              <View style={{ flex: 1, justifyContent: "center" }}>
                <Text style={T.small}>{t.closedAt ? "This job is closed." : "Next step is with the front desk."}</Text>
              </View>
            )}
          </View>
        </View>
      )}
      <StageSheet visible={sheet} onClose={() => setSheet(false)} current={t.stage} stages={caps.stages} onPick={(to, note, showCustomer) => move(t, to, { note, showCustomer })} />
    </KeyboardAvoidingView>
  );
}

/* ── blocks ─────────────────────────────────────────────────────────── */

function AssignBlock({ t, techs, onAssign }: { t: TicketDetail; techs: Tech[]; onAssign: (id: string | null) => void }) {
  const sorted = [...techs].sort((a, b) => Number(b.branchId === t.branch.id) - Number(a.branchId === t.branch.id));
  return (
    <>
      <SectionTitle title="Specialist" />
      <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 8 }}>
        {sorted.map((x) => (
          <Chip key={x.id} label={x.branchId === t.branch.id ? x.name : `${x.name} · ${x.branchName ?? ""}`} selected={t.assignedTechnicianId === x.id} onPress={() => onAssign(t.assignedTechnicianId === x.id ? null : x.id)} />
        ))}
      </ScrollView>
    </>
  );
}

function BillingBlock({ t, onSave, onInvoice }: { t: TicketDetail; onSave: (b: object) => void; onInvoice: () => void }) {
  const p2r = (p: number | null) => (p == null ? "" : String(p / 100));
  const [est, setEst] = useState(p2r(t.estimatedCost));
  const [fin, setFin] = useState(p2r(t.finalAmount));
  const [adv, setAdv] = useState(t.advancePaid ? p2r(t.advancePaid) : "");
  const [warranty, setWarranty] = useState(t.warrantyMonths ?? 0);
  const total = rupeesToPaise(fin) ?? rupeesToPaise(est) ?? 0;
  const balance = Math.max(0, total - (rupeesToPaise(adv) ?? 0));
  return (
    <>
      <SectionTitle title="Bill & warranty" right={t.invoiceNo ? <Badge text={`INV ${t.invoiceNo}`} /> : <Text style={{ color: C.info, fontWeight: "700" }} onPress={onInvoice}>Issue invoice no.</Text>} />
      <Card style={{ gap: 14 }}>
        <Row gap={10}>
          <View style={{ flex: 1 }}>
            <Input label="Estimate ₹" value={est} onChangeText={setEst} keyboardType="decimal-pad" />
          </View>
          <View style={{ flex: 1 }}>
            <Input label="Final ₹" value={fin} onChangeText={setFin} keyboardType="decimal-pad" placeholder="—" />
          </View>
        </Row>
        <Input label="Advance paid ₹" value={adv} onChangeText={setAdv} keyboardType="decimal-pad" placeholder="0" />
        <View style={{ gap: 8 }}>
          <Text style={{ fontSize: 13.5, fontWeight: "600", color: C.ink2 }}>Warranty</Text>
          <Row wrap gap={8}>
            {WARRANTY.map((m) => (
              <Chip key={m} label={m ? `${m} mo` : "None"} selected={warranty === m} onPress={() => setWarranty(m)} />
            ))}
          </Row>
        </View>
        <Row style={{ justifyContent: "space-between", paddingTop: 4 }}>
          <Text style={T.small}>Balance due</Text>
          <Text style={[T.h2, { fontVariant: ["tabular-nums"] }]}>{inr(balance)}</Text>
        </Row>
        <Button title="Save bill" icon="save" variant="secondary" onPress={() => onSave({ estimatedCost: est, finalAmount: fin, advancePaid: adv, warrantyMonths: warranty, expectedDelivery: t.expectedDeliveryAt?.slice(0, 10) ?? "" })} />
      </Card>
    </>
  );
}

function PartsBlock({ t, onAdd, onRemove }: { t: TicketDetail; onAdd: (b: object) => void; onRemove: (id: string) => void }) {
  const [name, setName] = useState("");
  const [price, setPrice] = useState("");
  const [freeText, setFreeText] = useState(false);
  if (!t.caps.parts && t.parts.length === 0) return null;
  const total = t.parts.reduce((s, p) => s + (p.unitPrice ?? 0) * p.quantity, 0);
  return (
    <>
      <SectionTitle title="Parts used" right={total ? <Text style={T.small}>{inr(total)}</Text> : undefined} />
      <Card style={{ gap: 12 }}>
        {t.parts.map((p) => (
          <Row key={p.id} style={{ justifyContent: "space-between" }}>
            <View style={{ flex: 1 }}>
              <Text style={T.body}>
                {p.name}
                {p.quantity > 1 ? ` × ${p.quantity}` : ""}
              </Text>
              {p.inventoryItemId && <Text style={{ fontSize: 12, fontWeight: "700", color: C.ok }}>From stock</Text>}
            </View>
            <Text style={T.mono}>{p.unitPrice != null ? inr(p.unitPrice * p.quantity) : ""}</Text>
            {t.caps.parts && (
              <Pressable onPress={() => onRemove(p.id)} hitSlop={10} accessibilityLabel={`Remove ${p.name}`} style={{ paddingLeft: 8 }}>
                <Feather name="x" size={18} color={C.muted} />
              </Pressable>
            )}
          </Row>
        ))}
        {t.caps.parts && <StockPicker ticketId={t.id} device={deviceTitle(t)} />}
        {t.caps.parts && (
          <Pressable onPress={() => setFreeText((v) => !v)} hitSlop={8}>
            <Text style={{ color: C.ink2, fontWeight: "600", fontSize: 14 }}>{freeText ? "Hide" : "Part not in stock? Add it by name"}</Text>
          </Pressable>
        )}
        {t.caps.parts && freeText && (
          <Row gap={8}>
            <TextInput value={name} onChangeText={setName} placeholder="Part used" placeholderTextColor={C.subtle} style={partInput(2)} />
            <TextInput value={price} onChangeText={setPrice} placeholder="₹" keyboardType="decimal-pad" placeholderTextColor={C.subtle} style={partInput(1)} />
            <Button
              title="Add"
              size="sm"
              disabled={!name.trim()}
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
            <Text style={T.small}>Show to customer</Text>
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
          disabled={!body.trim() && !tags.length}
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

function Timeline({ t }: { t: TicketDetail }) {
  const icon: Record<string, React.ComponentProps<typeof Feather>["name"]> = {
    created: "file-plus",
    stage_change: "git-commit",
    remark: "message-square",
    assignment: "user",
    tag: "at-sign",
    estimate_change: "credit-card",
    credential_viewed: "key",
  };
  return (
    <>
      <SectionTitle title="Activity" />
      <View style={{ gap: 0 }}>
        {t.events.map((e, i) => (
          <View key={e.id} style={{ flexDirection: "row", gap: 12 }}>
            <View style={{ alignItems: "center" }}>
              <View style={{ width: 30, height: 30, borderRadius: 15, backgroundColor: e.type === "remark" ? C.ink : "#E9E9E6", alignItems: "center", justifyContent: "center" }}>
                <Feather name={icon[e.type] ?? "circle"} size={14} color={e.type === "remark" ? "#FFF" : C.muted} />
              </View>
              {i < t.events.length - 1 && <View style={{ width: 1.5, flex: 1, backgroundColor: C.line, marginVertical: 2 }} />}
            </View>
            <View style={{ flex: 1, paddingBottom: 18, gap: 2 }}>
              <Row gap={6} wrap>
                <Text style={{ fontSize: 14, fontWeight: "700", color: C.ink }}>{e.author?.name ?? "System"}</Text>
                <Text style={T.small}>{timeAgo(e.createdAt)}</Text>
                {e.visibility === "customer" && <Badge text="CUSTOMER SEES" tone="ok" />}
              </Row>
              <Text style={[T.body, { color: e.type === "remark" ? C.ink : C.ink2 }]}>{e.body}</Text>
            </View>
          </View>
        ))}
      </View>
      <Label style={{ textAlign: "center", marginTop: 8 }}>{t.events.length} events</Label>
    </>
  );
}
