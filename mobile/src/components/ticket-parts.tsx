import { Feather } from "@expo/vector-icons";
import * as LocalAuthentication from "expo-local-authentication";
import { useEffect, useState } from "react";
import { Modal, Platform, Pressable, ScrollView, Switch, Text, TextInput, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { api, ApiError } from "@/lib/api";
import { CHECKS, STAGE_LABEL, STAGE_TONE, type CheckResult, type Stage } from "@/lib/domain";
import { timeAgo } from "@/lib/format";
import { error as hapticError, success, tap } from "@/lib/haptics";
import { C, R, S, T } from "@/lib/theme";
import { Button, Card, Label, Row } from "./ui";

/* ── Passcode: biometric gate, auto-hides, every reveal is logged server-side ── */

export function Passcode({ ticketId, hasPassword, hasPattern, purged, lastViewed }: {
  ticketId: string;
  hasPassword: boolean;
  hasPattern: boolean;
  purged: boolean;
  lastViewed: { at: string; by: string | null } | null;
}) {
  const [shown, setShown] = useState<{ password: string | null; pattern: string | null } | null>(null);
  const [left, setLeft] = useState(0);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);

  useEffect(() => {
    if (!shown) return;
    const hide = setTimeout(() => setShown(null), 20_000);
    const tick = setInterval(() => setLeft((s) => Math.max(0, s - 1)), 1000);
    return () => {
      clearTimeout(hide);
      clearInterval(tick);
    };
  }, [shown]);

  async function reveal() {
    setErr(null);
    if (Platform.OS !== "web") {
      const [hw, enrolled] = await Promise.all([LocalAuthentication.hasHardwareAsync(), LocalAuthentication.isEnrolledAsync()]);
      if (hw && enrolled) {
        const r = await LocalAuthentication.authenticateAsync({ promptMessage: "Show device passcode", cancelLabel: "Cancel" });
        // Block on a real cancel/failure; fall through when biometrics just aren't usable
        // here (e.g. Face ID inside Expo Go). The server logs every reveal regardless.
        const unavailable = !r.success && ["not_available", "not_enrolled", "passcode_not_set"].includes(r.error);
        if (!r.success && !unavailable) return;
      }
    }
    setBusy(true);
    try {
      const r = await api<{ password: string | null; pattern: string | null }>(`tickets/${ticketId}/reveal`, { method: "POST" });
      success();
      setLeft(20);
      setShown(r);
    } catch (e) {
      hapticError();
      setErr(e instanceof ApiError ? e.message : "Couldn’t reveal.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <Card style={{ gap: 12 }}>
      <Row style={{ justifyContent: "space-between" }}>
        <Row gap={8}>
          <Feather name="lock" size={16} color={C.accent} />
          <Text style={T.bodyStrong}>Device passcode</Text>
        </Row>
        {shown && <Text style={T.small}>hides in {left}s</Text>}
      </Row>
      {purged ? (
        <Text style={T.small}>Erased automatically after the job closed.</Text>
      ) : !hasPassword && !hasPattern ? (
        <Text style={T.small}>No passcode recorded.</Text>
      ) : shown ? (
        <Row gap={24} style={{ alignItems: "flex-start" }}>
          {shown.password && (
            <View>
              <Label>Password</Label>
              <Text style={{ fontSize: 34, fontWeight: "800", letterSpacing: 6, color: C.ink, fontVariant: ["tabular-nums"] }} selectable>
                {shown.password}
              </Text>
            </View>
          )}
          {shown.pattern && (
            <View style={{ gap: 6 }}>
              <Label>Pattern</Label>
              <PatternGrid value={shown.pattern} size={108} />
            </View>
          )}
        </Row>
      ) : (
        <Button title={busy ? "Checking…" : "Reveal"} icon="eye" variant="secondary" loading={busy} onPress={reveal} />
      )}
      {err && <Text style={{ color: C.bad }}>{err}</Text>}
      {lastViewed && !shown && <Text style={[T.small, { fontSize: 12 }]}>Last viewed by {lastViewed.by ?? "—"} {timeAgo(lastViewed.at)}</Text>}
    </Card>
  );
}

/* ── Pattern lock: read-only display or tap-to-draw input ── */

export function PatternGrid({ value, size = 150, onChange }: { value: string; size?: number; onChange?: (v: string) => void }) {
  const seq = value ? value.split("-").map(Number) : [];
  const cell = size / 3;
  return (
    <View style={{ width: size, height: size, flexDirection: "row", flexWrap: "wrap", backgroundColor: C.bg, borderRadius: R.md }}>
      {[1, 2, 3, 4, 5, 6, 7, 8, 9].map((n) => {
        const i = seq.indexOf(n);
        const on = i >= 0;
        return (
          <Pressable
            key={n}
            disabled={!onChange || on}
            accessibilityLabel={`Dot ${n}${on ? `, step ${i + 1}` : ""}`}
            onPress={() => {
              tap();
              onChange?.([...seq, n].join("-"));
            }}
            style={{ width: cell, height: cell, alignItems: "center", justifyContent: "center" }}
          >
            <View
              style={{
                width: on ? cell * 0.55 : cell * 0.22,
                height: on ? cell * 0.55 : cell * 0.22,
                borderRadius: cell,
                backgroundColor: on ? C.ink : C.lineStrong,
                alignItems: "center",
                justifyContent: "center",
              }}
            >
              {on && <Text style={{ color: "#FFF", fontWeight: "800", fontSize: cell * 0.24 }}>{i + 1}</Text>}
            </View>
          </Pressable>
        );
      })}
    </View>
  );
}

/* ── Checklist ── */

const RESULT_STYLE: Record<CheckResult, { bg: string; fg: string; icon: "check" | "x" | "minus"; text: string }> = {
  working: { bg: C.okSoft, fg: C.ok, icon: "check", text: "Working" },
  not_working: { bg: C.badSoft, fg: C.bad, icon: "x", text: "Faulty" },
  not_tested: { bg: "#EEEEEB", fg: C.muted, icon: "minus", text: "Not tested" },
};

/** 4×2 grid. Tap cycles Working → Faulty → Not tested when editable. */
export function ChecklistGrid({ items, onChange, master = CHECKS }: { items: { key: string; label?: string; result: CheckResult }[]; onChange?: (key: string, r: CheckResult) => void; master?: readonly { key: string; label: string }[] }) {
  const cycle: Record<CheckResult, CheckResult> = { not_tested: "working", working: "not_working", not_working: "not_tested" };
  return (
    <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 8 }}>
      {master.map((c) => {
        const r = items.find((i) => i.key === c.key)?.result ?? "not_tested";
        const s = RESULT_STYLE[r];
        return (
          <Pressable
            key={c.key}
            disabled={!onChange}
            accessibilityLabel={`${c.label}: ${s.text}`}
            onPress={() => {
              tap();
              onChange?.(c.key, cycle[r]);
            }}
            style={{ width: "48.5%", minHeight: 56, borderRadius: R.md, backgroundColor: s.bg, padding: 12, flexDirection: "row", alignItems: "center", gap: 10 }}
          >
            <View style={{ width: 26, height: 26, borderRadius: 13, backgroundColor: s.fg, alignItems: "center", justifyContent: "center" }}>
              <Feather name={s.icon} size={15} color="#FFF" />
            </View>
            <View style={{ flex: 1 }}>
              <Text style={{ fontSize: 15, fontWeight: "700", color: C.ink }}>{c.label}</Text>
              <Text style={{ fontSize: 12.5, color: s.fg, fontWeight: "600" }}>{s.text}</Text>
            </View>
          </Pressable>
        );
      })}
    </View>
  );
}

/* ── Stage sheet: every allowed move, with an optional note ── */

export function StageSheet({ visible, onClose, current, stages, onPick }: {
  visible: boolean;
  onClose: () => void;
  current: Stage;
  stages: Stage[];
  onPick: (to: Stage, note: string, showCustomer: boolean) => void;
}) {
  const insets = useSafeAreaInsets();
  const [to, setTo] = useState<Stage | null>(null);
  const [note, setNote] = useState("");
  const [showCustomer, setShowCustomer] = useState(false);
  const close = () => {
    setTo(null);
    setNote("");
    setShowCustomer(false);
    onClose();
  };
  return (
    <Modal visible={visible} animationType="slide" transparent onRequestClose={close}>
      <Pressable style={{ flex: 1, backgroundColor: C.overlay }} onPress={close} accessibilityLabel="Close" />
      <View style={{ backgroundColor: C.surface, borderTopLeftRadius: R.xl, borderTopRightRadius: R.xl, paddingBottom: insets.bottom + 16, maxHeight: "86%" }}>
        <View style={{ alignItems: "center", paddingTop: 10 }}>
          <View style={{ width: 40, height: 5, borderRadius: 3, backgroundColor: C.lineStrong }} />
        </View>
        <ScrollView contentContainerStyle={{ padding: S.xl, gap: 10 }} keyboardShouldPersistTaps="handled">
          <Text style={T.title}>Move job to…</Text>
          {stages
            .filter((s) => s !== current)
            .map((s) => {
              const on = to === s;
              const tone = STAGE_TONE[s];
              return (
                <Pressable
                  key={s}
                  onPress={() => {
                    tap();
                    setTo(s);
                  }}
                  style={{ flexDirection: "row", alignItems: "center", gap: 12, minHeight: 54, paddingHorizontal: 16, borderRadius: R.md, borderWidth: 1.5, borderColor: on ? C.ink : C.line, backgroundColor: on ? "#F2F2EF" : C.surface }}
                >
                  <View style={{ width: 12, height: 12, borderRadius: 6, backgroundColor: tone.fg === "#FFFFFF" ? C.ink : tone.fg }} />
                  <Text style={[T.bodyStrong, { flex: 1 }]}>{STAGE_LABEL[s]}</Text>
                  {on && <Feather name="check" size={20} color={C.ink} />}
                </Pressable>
              );
            })}
          <TextInput
            value={note}
            onChangeText={setNote}
            placeholder="Add a note (optional)"
            placeholderTextColor={C.subtle}
            multiline
            style={{ minHeight: 76, borderWidth: 1, borderColor: C.lineStrong, borderRadius: R.md, padding: 14, fontSize: 16, color: C.ink, textAlignVertical: "top", marginTop: 6 }}
          />
          {note.trim().length > 0 && (
            <Row style={{ justifyContent: "space-between" }}>
              <Text style={T.body}>Show note to customer</Text>
              <Switch value={showCustomer} onValueChange={setShowCustomer} trackColor={{ true: C.ok }} />
            </Row>
          )}
          <Button
            title={to ? `Move to ${STAGE_LABEL[to]}` : "Pick a stage"}
            size="lg"
            disabled={!to}
            onPress={() => {
              if (!to) return;
              onPick(to, note.trim(), showCustomer);
              close();
            }}
            style={{ marginTop: 6 }}
          />
        </ScrollView>
      </View>
    </Modal>
  );
}
