import { Feather } from "@expo/vector-icons";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { router, useLocalSearchParams } from "expo-router";
import { StatusBar } from "expo-status-bar";
import { useEffect, useMemo, useState } from "react";
import { BackHandler, KeyboardAvoidingView, Pressable, ScrollView, Text, TextInput, View } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { ChecklistGrid, PatternGrid } from "@/components/ticket-parts";
import { useToast } from "@/components/toast";
import { Button, Card, Chip, Input, KV, Label, Row } from "@/components/ui";
import { AdvanceInputs, advanceProblem } from "@/components/advance-inputs";
import { DevicePicker } from "@/components/device-picker";
import { api, ApiError, type DeviceModel } from "@/lib/api";
import { BRANDS, CHECKS, CONDITIONS, DEVICES, PROBLEMS, type CheckResult } from "@/lib/domain";
import { inr, isoDay, isRealDate, isTime, mobileDigits, moneyText, rupeesToPaise } from "@/lib/format";
import { success } from "@/lib/haptics";
import { confirm } from "@/lib/hooks";
import { C, R, S, T } from "@/lib/theme";

type Options = { branches: { id: string; name: string; nextJobSheetNo: string }[]; defaultBranchId?: string; technicians: { id: string; name: string; branchId: string | null; branchIds?: string[] }[] };
type Found = { id: string; name: string; altMobile: string | null; ticketCount: number; devices: { brand: string; deviceType: string; model: string; serialNumber: string | null; productConfiguration: string | null }[] } | null;

const STEPS = ["Customer", "Device", "Problem", "Passcode", "Price & delivery", "Confirm"] as const;
const FIELD_STEP: Record<string, number> = { mobile: 0, customerName: 0, altMobile: 0, brand: 1, deviceType: 1, model: 1, deviceModelId: 1, problemReported: 2, securityPattern: 3, expectedDelivery: 4, advanceMode: 4, advanceReference: 4, expectedDeliveryTime: 4 };
const TIMES = ["11:00", "13:00", "16:00", "18:00", "20:00"];
const DELIVERY = [
  { label: "Today", d: 0 },
  { label: "Tomorrow", d: 1 },
  { label: "In 2 days", d: 2 },
  { label: "In 3 days", d: 3 },
  { label: "In a week", d: 7 },
];

/** New job sheet — one question per screen, everything reachable by thumb. */
export default function NewJob() {
  const [n, setN] = useState(0);
  return <Wizard key={n} onAnother={() => setN((x) => x + 1)} />;
}

function Wizard({ onAnother }: { onAnother: () => void }) {
  const params = useLocalSearchParams<{ mobile?: string }>();
  const qc = useQueryClient();
  const toast = useToast();
  const opts = useQuery({ queryKey: ["intake-options"], queryFn: () => api<Options>("intake-options") });

  const [step, setStep] = useState(0);
  const [f, setF] = useState({
    mobile: params.mobile ?? "",
    customerName: "",
    brand: "Apple",
    deviceType: "iPhone",
    model: "",
    serialNumber: "",
    productConfiguration: "",
    condition: "On condition",
    problemReported: "",
    devicePassword: "",
    securityPattern: "",
    estimatedCost: "",
    advancePaid: "",
    advanceMode: "" as "" | "upi" | "cash",
    advanceReference: "",
    expectedDelivery: isoDay(1),
    expectedDeliveryTime: "18:00",
    branchId: "",
    assignedTechnicianId: "",
  });
  const [checks, setChecks] = useState<Record<string, CheckResult>>({});
  const [showPw, setShowPw] = useState(false);
  const [nameEdited, setNameEdited] = useState(false);
  const [created, setCreated] = useState<{ id: string; jobSheetNo: string } | null>(null);
  const [device, setDevice] = useState<DeviceModel | null>(null);
  const set = <K extends keyof typeof f>(k: K, v: (typeof f)[K]) => setF((x) => ({ ...x, [k]: v }));
  const branchId = f.branchId || opts.data?.defaultBranchId || opts.data?.branches[0]?.id;
  const branch = opts.data?.branches.find((b) => b.id === branchId);

  // Returning customer lookup as soon as 10 digits are in.
  const digits = mobileDigits(f.mobile);
  const lookup = useQuery({
    queryKey: ["by-mobile", digits],
    queryFn: () => api<Found>(`customers/by-mobile/${digits}`),
    enabled: digits.length === 10,
  });
  const found = digits.length === 10 ? (lookup.data ?? null) : null;
  // Prefill a returning customer's name until the user types their own.
  const customerName = nameEdited ? f.customerName : (found?.name ?? f.customerName);

  // What each step still needs, in words; null when it is ready.
  const missing = useMemo(
    () => [
      digits.length !== 10 ? (digits.length > 10 ? "That mobile number has too many digits." : "Enter the 10-digit mobile number.") : customerName.trim().length < 2 ? "Enter the customer’s name." : null,
      f.brand.trim() && f.deviceType.trim() && f.model.trim() ? null : "Pick the device, or type its model.",
      f.problemReported.trim().length >= 2 ? null : "Say what’s wrong with it.",
      !f.securityPattern || f.securityPattern.split("-").length >= 4 ? null : "A pattern needs at least 4 dots.",
      advanceProblem(f) ?? (f.estimatedCost && (rupeesToPaise(f.advancePaid) ?? 0) > (rupeesToPaise(f.estimatedCost) ?? 0) ? "The advance is more than the estimate." : null) ?? (!isRealDate(f.expectedDelivery) ? "Check the delivery date." : !isTime(f.expectedDeliveryTime) ? "Check the delivery time." : null),
      null, // confirm step has nothing to fill in
    ],
    [digits, f, customerName],
  );

  const create = useMutation({
    mutationFn: () =>
      api<{ id: string; jobSheetNo: string }>("tickets", {
        body: {
          branchId,
          serviceType: "carry_in",
          mobile: digits,
          customerName: customerName.trim(),
          brand: f.brand,
          deviceType: f.deviceType,
          model: f.model.trim(),
          serialNumber: f.serialNumber,
          productConfiguration: f.productConfiguration,
          condition: f.condition,
          devicePassword: f.devicePassword,
          securityPattern: f.securityPattern,
          problemReported: f.problemReported.trim(),
          checklist: CHECKS.map((c) => ({ key: c.key, result: checks[c.key] ?? "not_tested" })),
          estimatedCost: f.estimatedCost,
          advancePaid: f.advancePaid,
          advanceMode: f.advanceMode,
          advanceReference: f.advanceReference,
          expectedDelivery: f.expectedDelivery,
          expectedDeliveryTime: f.expectedDeliveryTime,
          deviceModelId: device?.id ?? "",
          assignedTechnicianId: f.assignedTechnicianId,
        },
      }),
    onSuccess: (r) => {
      success();
      qc.invalidateQueries({ queryKey: ["home"] });
      qc.invalidateQueries({ queryKey: ["tickets"] });
      setCreated(r);
    },
    onError: (e) => {
      if (e instanceof ApiError && e.errors) {
        const first = Object.keys(e.errors).map((k) => FIELD_STEP[k]).filter((n) => n != null).sort()[0];
        if (first != null) setStep(first);
      }
      toast({ text: e instanceof ApiError ? e.message : "Couldn’t create the job sheet.", tone: "bad" });
    },
  });

  // Close asks first once something is typed; Android's Back goes to the previous step.
  const started = !created && (step > 0 || !!f.mobile || !!f.customerName);
  const close = async () => {
    if (!started || (await confirm("Discard this job?", "What you’ve typed will be lost.", "Discard", true))) router.back();
  };
  useEffect(() => {
    const sub = BackHandler.addEventListener("hardwareBackPress", () => {
      if (!started) return false;
      if (step > 0) setStep(step - 1);
      else void confirm("Discard this job?", "What you’ve typed will be lost.", "Discard", true).then((yes) => yes && router.back());
      return true;
    });
    return () => sub.remove();
  }, [started, step]);

  if (created) return <Created job={created} onAnother={onAnother} />;

  const advance = rupeesToPaise(f.advancePaid) ?? 0;
  const last = step === STEPS.length - 1;

  return (
    <SafeAreaView style={{ flex: 1, backgroundColor: C.bg }}>
      <KeyboardAvoidingView style={{ flex: 1 }} behavior="padding">
        {/* Top: close · progress · step */}
        <View style={{ paddingHorizontal: S.xl, paddingTop: S.sm, gap: 12, maxWidth: 680, width: "100%", alignSelf: "center" }}>
          <Row style={{ justifyContent: "space-between" }}>
            <Pressable onPress={() => void close()} hitSlop={10} accessibilityLabel="Close" style={{ width: 40, height: 40, borderRadius: 20, backgroundColor: "#E9E9E6", alignItems: "center", justifyContent: "center" }}>
              <Feather name="x" size={20} color={C.ink} />
            </Pressable>
            <Text style={T.mono}>{branch?.nextJobSheetNo ?? ""}</Text>
          </Row>
          <View style={{ flexDirection: "row", gap: 5 }}>
            {STEPS.map((s, i) => (
              <Pressable key={s} disabled={i > step} onPress={() => setStep(i)} style={{ flex: 1, height: 5, borderRadius: 3, backgroundColor: i <= step ? C.ink : C.lineStrong }} accessibilityLabel={`Step ${i + 1}: ${s}`} />
            ))}
          </View>
          <Label>
            Step {step + 1} of {STEPS.length} · {STEPS[step]}
          </Label>
        </View>

        <ScrollView keyboardShouldPersistTaps="handled" contentContainerStyle={{ padding: S.xl, gap: S.lg, paddingBottom: 40, maxWidth: 680, width: "100%", alignSelf: "center" }}>
          {step === 0 && (
            <>
              <Text style={T.hero}>Customer’s mobile</Text>
              <Input big autoFocus value={f.mobile} onChangeText={(v) => set("mobile", v.replace(/[^\d ]/g, ""))} keyboardType="number-pad" maxLength={15} placeholder="99401 66443" textContentType="telephoneNumber" />
              {found && (
                <Card style={{ gap: 10, backgroundColor: C.okSoft, borderColor: "#BFE3CC" }}>
                  <Row gap={8}>
                    <Feather name="user-check" size={18} color={C.ok} />
                    <Text style={{ color: C.ok, fontWeight: "700", fontSize: 15 }}>
                      Returning customer · {found.ticketCount} job{found.ticketCount === 1 ? "" : "s"}
                    </Text>
                  </Row>
                  {found.devices.length > 0 && (
                    <>
                      <Text style={T.small}>Same device as before? Tap to fill it in:</Text>
                      <Row wrap gap={8}>
                        {found.devices.map((d) => (
                          <Chip
                            key={`${d.brand}${d.deviceType}${d.model}`}
                            label={`${d.deviceType === "Phone" ? d.brand : d.deviceType} ${d.model}`}
                            onPress={() => {
                              setDevice(null);
                              setF((x) => ({ ...x, brand: d.brand, deviceType: d.deviceType, model: d.model, serialNumber: d.serialNumber ?? "", productConfiguration: d.productConfiguration ?? "" }));
                              setStep(2);
                            }}
                          />
                        ))}
                      </Row>
                    </>
                  )}
                </Card>
              )}
              <Input label="Name" value={customerName} onChangeText={(v) => { setNameEdited(true); set("customerName", v); }} placeholder="Mr Karthick" autoCapitalize="words" textContentType="name" />
            </>
          )}

          {step === 1 && (
            <>
              <Text style={T.hero}>Which device?</Text>
              <DevicePicker
                value={device}
                onChange={(d) => {
                  setDevice(d);
                  if (d) setF((x) => ({ ...x, brand: d.brand, deviceType: d.deviceType, model: d.model }));
                }}
              />
              {!device && (
                <>
                  <Text style={T.small}>Not in the list? Fill it in below — it’s added to the catalogue when you save.</Text>
                  <Label>Brand</Label>
                  <Row wrap gap={8}>
                    {BRANDS.map((b) => (
                      <Chip key={b} label={b} selected={f.brand === b} onPress={() => setF((x) => ({ ...x, brand: b, deviceType: b === "Apple" ? (DEVICES.slice(0, 4).includes(x.deviceType) ? x.deviceType : "iPhone") : "Phone" }))} />
                    ))}
                  </Row>
                  <Label>Device</Label>
                  <Row wrap gap={8}>
                    {(f.brand === "Apple" ? DEVICES.slice(0, 4) : DEVICES.slice(4)).map((d) => (
                      <Chip key={d} label={d} selected={f.deviceType === d} onPress={() => set("deviceType", d)} />
                    ))}
                  </Row>
                  <Input label="Model" value={f.model} onChangeText={(v) => set("model", v)} placeholder={f.brand === "Apple" ? "13 Pro" : "Galaxy S23"} />
                </>
              )}
              <Label>Condition</Label>
              <Row wrap gap={8}>
                {CONDITIONS.map((c) => (
                  <Chip key={c} label={c} selected={f.condition === c} onPress={() => set("condition", c)} />
                ))}
              </Row>
              <Row gap={10}>
                <View style={{ flex: 1 }}>
                  <Input label="Serial / IMEI" value={f.serialNumber} onChangeText={(v) => set("serialNumber", v)} placeholder="Optional" autoCapitalize="characters" />
                </View>
                <View style={{ flex: 1 }}>
                  <Input label="Storage / colour" value={f.productConfiguration} onChangeText={(v) => set("productConfiguration", v)} placeholder="Optional" />
                </View>
              </Row>
            </>
          )}

          {step === 2 && (
            <>
              <Text style={T.hero}>What’s wrong?</Text>
              <Row wrap gap={8}>
                {PROBLEMS.map((p) => (
                  <Chip
                    key={p}
                    label={p}
                    selected={f.problemReported.includes(p)}
                    onPress={() => set("problemReported", f.problemReported.includes(p) ? f.problemReported.replace(new RegExp(`(, )?${p}`), "").replace(/^, /, "") : f.problemReported ? `${f.problemReported}, ${p}` : p)}
                  />
                ))}
              </Row>
              <TextInput
                value={f.problemReported}
                onChangeText={(v) => set("problemReported", v)}
                placeholder="In the customer’s words…"
                placeholderTextColor={C.subtle}
                multiline
                style={{ minHeight: 90, backgroundColor: C.surface, borderWidth: 1, borderColor: C.lineStrong, borderRadius: R.md, padding: 14, fontSize: 17, color: C.ink, textAlignVertical: "top" }}
              />
              <Row style={{ justifyContent: "space-between", marginTop: 8 }}>
                <Label>Test with the customer · tap to change</Label>
                <Text style={{ color: C.ink, fontWeight: "700" }} onPress={() => setChecks(Object.fromEntries(CHECKS.map((c) => [c.key, "working" as const])))}>
                  All working
                </Text>
              </Row>
              <ChecklistGrid items={CHECKS.map((c) => ({ key: c.key, result: checks[c.key] ?? "not_tested" }))} onChange={(k, r) => setChecks((x) => ({ ...x, [k]: r }))} />
            </>
          )}

          {step === 3 && (
            <>
              <Text style={T.hero}>Passcode</Text>
              <Text style={[T.body, { color: C.muted }]}>Encrypted, seen only by staff on this job, every view is logged, erased 5 days after delivery. Skip if none.</Text>
              <View style={{ position: "relative" }}>
                <Input big value={f.devicePassword} onChangeText={(v) => set("devicePassword", v)} secureTextEntry={!showPw} placeholder="Password / PIN" autoCapitalize="none" autoCorrect={false} />
                <Pressable onPress={() => setShowPw((s) => !s)} accessibilityLabel={showPw ? "Hide" : "Show"} style={{ position: "absolute", right: 14, top: 0, bottom: 0, justifyContent: "center" }}>
                  <Feather name={showPw ? "eye-off" : "eye"} size={22} color={C.muted} />
                </Pressable>
              </View>
              <Row style={{ justifyContent: "space-between", marginTop: 8 }}>
                <Label>Pattern lock · tap dots in order</Label>
                {f.securityPattern ? (
                  <Text style={{ color: C.ink, fontWeight: "700" }} onPress={() => set("securityPattern", "")}>
                    Clear
                  </Text>
                ) : null}
              </Row>
              <View style={{ alignItems: "center" }}>
                <PatternGrid value={f.securityPattern} size={240} onChange={(v) => set("securityPattern", v)} />
              </View>
            </>
          )}

          {step === 4 && (
            <>
              <Text style={T.hero}>Price & delivery</Text>
              <Input big label="Estimate ₹" value={f.estimatedCost} onChangeText={(v) => set("estimatedCost", moneyText(v))} keyboardType="decimal-pad" placeholder="3,800" />
              <AdvanceInputs value={f} onChange={(v) => setF((p) => ({ ...p, ...v }))} />
              <Label>Ready by · date (required)</Label>
              <Row wrap gap={8}>
                {DELIVERY.map((d) => (
                  <Chip key={d.label} label={d.label} selected={f.expectedDelivery === isoDay(d.d)} onPress={() => set("expectedDelivery", isoDay(d.d))} />
                ))}
              </Row>
              <Label>Time (required)</Label>
              <Row wrap gap={8}>
                {TIMES.map((t) => (
                  <Chip key={t} label={t} selected={f.expectedDeliveryTime === t} onPress={() => set("expectedDeliveryTime", t)} />
                ))}
              </Row>
              <Row gap={10}>
                <View style={{ flex: 1.3 }}>
                  <Input label="Other date" value={f.expectedDelivery} onChangeText={(v) => set("expectedDelivery", v)} placeholder="YYYY-MM-DD" keyboardType="numbers-and-punctuation" />
                </View>
                <View style={{ flex: 1 }}>
                  <Input
                    label="Other time"
                    value={f.expectedDeliveryTime}
                    onChangeText={(v) => set("expectedDeliveryTime", v)}
                    placeholder="HH:MM"
                    keyboardType="numbers-and-punctuation"
                    error={!isRealDate(f.expectedDelivery) || !isTime(f.expectedDeliveryTime) ? "Check date / time" : undefined}
                  />
                </View>
              </Row>
              {(opts.data?.branches.length ?? 0) > 1 && (
                <>
                  <Label>Branch</Label>
                  <Row wrap gap={8}>
                    {opts.data?.branches.map((b) => (
                      <Chip key={b.id} label={b.name} selected={branchId === b.id} onPress={() => setF((x) => ({ ...x, branchId: b.id, assignedTechnicianId: "" }))} />
                    ))}
                  </Row>
                </>
              )}
              <Label>Specialist (optional)</Label>
              <Row wrap gap={8}>
                <Chip label="Assign later" selected={!f.assignedTechnicianId} onPress={() => set("assignedTechnicianId", "")} />
                {(opts.data?.technicians ?? [])
                  .filter((t) => (t.branchIds?.length ? t.branchIds.includes(branchId ?? "") : !t.branchId || t.branchId === branchId))
                  .map((t) => (
                    <Chip key={t.id} label={t.name} selected={f.assignedTechnicianId === t.id} onPress={() => set("assignedTechnicianId", t.id)} />
                  ))}
              </Row>
            </>
          )}

          {step === 5 && (
            <>
              <Text style={T.hero}>Check & confirm</Text>
              <Card style={{ paddingVertical: 6 }}>
                <KV k="Customer" v={`${customerName} · ${digits}`} />
                <KV k="Device" v={`${f.deviceType === "Phone" ? f.brand : f.deviceType} ${f.model}`} />
                <KV k="Condition" v={f.condition} />
                <KV k="Problem" v={f.problemReported} />
                <KV k="Passcode" v={f.devicePassword || f.securityPattern ? "Recorded" : "None"} />
                <KV k="Estimate" v={inr(rupeesToPaise(f.estimatedCost))} />
                <KV k="Advance" v={advance > 0 ? `${inr(advance)} · ${f.advanceMode === "upi" ? `UPI ${f.advanceReference || "No information"}` : "Cash"}` : "None"} />
                <KV k="Ready by" v={`${DELIVERY.find((d) => isoDay(d.d) === f.expectedDelivery)?.label ?? f.expectedDelivery}, ${f.expectedDeliveryTime}`} />
                <KV k="Specialist" v={opts.data?.technicians.find((t) => t.id === f.assignedTechnicianId)?.name ?? "Assign later"} />
                <KV k="Branch" v={branch?.name} />
              </Card>
            </>
          )}
        </ScrollView>

        {/* Thumb zone */}
        <View style={{ gap: 8, paddingHorizontal: S.xl, paddingVertical: 12, borderTopWidth: 1, borderTopColor: C.line, backgroundColor: C.bg, maxWidth: 680, width: "100%", alignSelf: "center" }}>
          {missing[step] && <Text style={[T.small, { textAlign: "center" }]}>{missing[step]}</Text>}
          <Row gap={10}>
          {step > 0 && <Button title="Back" variant="secondary" size="lg" onPress={() => setStep(step - 1)} />}
          <Button
            title={last ? "Create job sheet" : step === 3 && !f.devicePassword && !f.securityPattern ? "No passcode · next" : "Next"}
            icon={last ? "check" : "arrow-right"}
            variant={last ? "accent" : "primary"}
            size="lg"
            style={{ flex: 1 }}
            missing={missing[step] ?? (last && !branchId && "Choose a branch.")}
            loading={create.isPending}
            onPress={() => (last ? create.mutate() : setStep(step + 1))}
          />
          </Row>
        </View>
      </KeyboardAvoidingView>
    </SafeAreaView>
  );
}

function Created({ job, onAnother }: { job: { id: string; jobSheetNo: string }; onAnother: () => void }) {
  return (
    <SafeAreaView style={{ flex: 1, backgroundColor: C.ink }}>
      <StatusBar style="light" />
      <View style={{ flex: 1, padding: S.xl, justifyContent: "center", gap: S.lg, maxWidth: 520, width: "100%", alignSelf: "center" }}>
        <View style={{ width: 64, height: 64, borderRadius: 32, backgroundColor: C.ok, alignItems: "center", justifyContent: "center" }}>
          <Feather name="check" size={34} color="#FFF" />
        </View>
        <Text style={{ color: "#C7C7CC", fontSize: 17 }}>Job sheet created</Text>
        <Text
          style={{ color: "#FFF", fontSize: 30, fontWeight: "800", letterSpacing: -0.5, fontVariant: ["tabular-nums"] }}
          numberOfLines={1}
          adjustsFontSizeToFit
          minimumFontScale={0.6}
          selectable
        >
          {job.jobSheetNo}
        </Text>
        <Text style={{ color: "#C7C7CC", fontSize: 15 }}>Print the job sheet and the TSC device labels from the web counter (Print label on the job).</Text>
      </View>
      <View style={{ padding: S.xl, gap: 10, maxWidth: 520, width: "100%", alignSelf: "center" }}>
        <Button title="Open job" icon="arrow-right" variant="accent" size="lg" full onPress={() => router.replace(`/ticket/${job.id}`)} />
        <Row gap={10}>
          <Button title="Another job" variant="secondary" size="lg" style={{ flex: 1 }} onPress={onAnother} />
          <Button title="Done" variant="secondary" size="lg" style={{ flex: 1 }} onPress={() => router.back()} />
        </Row>
      </View>
    </SafeAreaView>
  );
}
