import { Feather } from "@expo/vector-icons";
import { forwardRef } from "react";
import {
  ActivityIndicator,
  KeyboardAvoidingView,
  Modal,
  Pressable,
  StyleSheet,
  Text,
  TextInput,
  View,
  type PressableProps,
  type StyleProp,
  type TextInputProps,
  type ViewStyle,
} from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { useToast } from "@/components/toast";
import { STAGE_LABEL, STAGE_TONE, type Stage } from "@/lib/domain";
import { tap } from "@/lib/haptics";
import { C, R, S, T, TOUCH, shadow } from "@/lib/theme";

export type IconName = React.ComponentProps<typeof Feather>["name"];

/* ── Button ──────────────────────────────────────────────────────────── */

type Variant = "primary" | "accent" | "secondary" | "ghost" | "danger" | "success";
const VARIANT: Record<Variant, { bg: string; fg: string; border?: string }> = {
  primary: { bg: C.ink, fg: "#FFFFFF" },
  accent: { bg: C.accent, fg: "#FFFFFF" },
  success: { bg: C.ok, fg: "#FFFFFF" },
  secondary: { bg: C.surface, fg: C.ink, border: C.lineStrong },
  ghost: { bg: "transparent", fg: C.ink2 },
  danger: { bg: C.surface, fg: C.bad, border: "#F2C4BF" },
};

export function Button({
  title,
  icon,
  variant = "primary",
  size = "md",
  loading,
  missing,
  onPress,
  style,
  full,
}: {
  title: string;
  icon?: IconName;
  variant?: Variant;
  size?: "sm" | "md" | "lg";
  loading?: boolean;
  /** What still has to be filled in. The button never greys out: pressing it says this instead. */
  missing?: string | null | false;
  onPress?: () => void;
  style?: StyleProp<ViewStyle>;
  full?: boolean;
}) {
  const toast = useToast();
  const v = VARIANT[variant];
  const h = size === "lg" ? 60 : size === "md" ? TOUCH : 40;
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityState={{ disabled: !!loading, busy: !!loading }}
      disabled={loading}
      onPress={() => {
        tap();
        if (missing) toast({ text: missing, tone: "bad" });
        else onPress?.();
      }}
      style={({ pressed }) => [
        styles.btn,
        {
          height: h,
          paddingHorizontal: size === "sm" ? 14 : 20,
          backgroundColor: v.bg,
          borderColor: v.border ?? v.bg,
          borderWidth: v.border ? 1 : 0,
          opacity: pressed ? 0.82 : 1,
          transform: [{ scale: pressed ? 0.98 : 1 }],
        },
        full && { alignSelf: "stretch" },
        style,
      ]}
    >
      {loading ? (
        <ActivityIndicator color={v.fg} />
      ) : (
        <>
          {icon && <Feather name={icon} size={size === "sm" ? 16 : 19} color={v.fg} />}
          <Text style={{ color: v.fg, fontSize: size === "lg" ? 17 : size === "md" ? 16 : 14, fontWeight: "600" }} numberOfLines={1}>
            {title}
          </Text>
        </>
      )}
    </Pressable>
  );
}

export function IconButton({ icon, onPress, label, tone = "default", size = 44 }: { icon: IconName; onPress: () => void; label: string; tone?: "default" | "dark" | "accent"; size?: number }) {
  const bg = tone === "dark" ? C.ink : tone === "accent" ? C.accent : "#ECECE9";
  const fg = tone === "default" ? C.ink : "#FFFFFF";
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={label}
      hitSlop={8}
      onPress={() => {
        tap();
        onPress();
      }}
      style={({ pressed }) => [{ width: size, height: size, borderRadius: size / 2, backgroundColor: bg, alignItems: "center", justifyContent: "center", opacity: pressed ? 0.75 : 1 }]}
    >
      <Feather name={icon} size={size * 0.45} color={fg} />
    </Pressable>
  );
}

/* ── Surfaces & text ─────────────────────────────────────────────────── */

export function Card({ children, style, onPress, ...rest }: { children: React.ReactNode; style?: StyleProp<ViewStyle>; onPress?: () => void } & Omit<PressableProps, "style" | "children">) {
  if (!onPress) return <View style={[styles.card, style]}>{children}</View>;
  return (
    <Pressable
      {...rest}
      onPress={() => {
        tap();
        onPress();
      }}
      style={({ pressed }) => [styles.card, style, pressed && { opacity: 0.9, transform: [{ scale: 0.995 }] }]}
    >
      {children}
    </Pressable>
  );
}

export function Label({ children, style }: { children: React.ReactNode; style?: object }) {
  return <Text style={[T.label, style]}>{children}</Text>;
}

export function SectionTitle({ title, right }: { title: string; right?: React.ReactNode }) {
  return (
    <View style={{ flexDirection: "row", alignItems: "center", justifyContent: "space-between", marginTop: S.xxl, marginBottom: S.md }}>
      <Label>{title}</Label>
      {right}
    </View>
  );
}

export function Empty({ icon = "inbox", title, body }: { icon?: IconName; title: string; body?: string }) {
  return (
    <View style={{ alignItems: "center", paddingVertical: 36, paddingHorizontal: 24, gap: 8 }}>
      <View style={{ width: 52, height: 52, borderRadius: 26, backgroundColor: "#ECECE9", alignItems: "center", justifyContent: "center" }}>
        <Feather name={icon} size={22} color={C.muted} />
      </View>
      <Text style={[T.bodyStrong, { textAlign: "center" }]}>{title}</Text>
      {body && <Text style={[T.small, { textAlign: "center" }]}>{body}</Text>}
    </View>
  );
}

/* ── Status ──────────────────────────────────────────────────────────── */

export function StagePill({ stage, big }: { stage: Stage; big?: boolean }) {
  const t = STAGE_TONE[stage];
  return (
    <View style={{ flexDirection: "row", alignItems: "center", gap: 6, backgroundColor: t.bg, paddingHorizontal: big ? 12 : 10, minHeight: big ? 30 : 24, borderRadius: R.pill, alignSelf: "flex-start" }}>
      <View style={{ width: 6, height: 6, borderRadius: 3, backgroundColor: t.fg, opacity: 0.8 }} />
      <Text style={{ color: t.fg, fontSize: big ? 14 : 12.5, fontWeight: "600" }}>{STAGE_LABEL[stage]}</Text>
    </View>
  );
}

export function Badge({ text, tone = "neutral" }: { text: string; tone?: "neutral" | "bad" | "warn" | "ok" | "info" | "accent" }) {
  const map = {
    neutral: ["#EEEEEB", C.ink2],
    bad: [C.badSoft, C.bad],
    warn: [C.warnSoft, C.warn],
    ok: [C.okSoft, C.ok],
    info: [C.infoSoft, C.info],
    accent: [C.accentSoft, C.accent],
  } as const;
  const [bg, fg] = map[tone];
  return (
    <View style={{ backgroundColor: bg, paddingHorizontal: 8, minHeight: 22, borderRadius: 6, justifyContent: "center", alignSelf: "flex-start" }}>
      <Text style={{ color: fg, fontSize: 12, fontWeight: "700" }}>{text}</Text>
    </View>
  );
}

/* ── Inputs ──────────────────────────────────────────────────────────── */

export const Input = forwardRef<React.ComponentRef<typeof TextInput>, TextInputProps & { label?: string; error?: string; big?: boolean }>(function Input(
  { label, error, big, style, ...props },
  ref,
) {
  return (
    <View style={{ gap: 6 }}>
      {label && <Text style={{ fontSize: 13.5, fontWeight: "600", color: C.ink2 }}>{label}</Text>}
      <TextInput
        ref={ref}
        placeholderTextColor={C.subtle}
        style={[
          styles.input,
          big && { height: 64, fontSize: 24, fontWeight: "600", letterSpacing: 0.5 },
          error ? { borderColor: C.bad } : null,
          style,
        ]}
        {...props}
      />
      {error ? <Text style={{ color: C.bad, fontSize: 13 }}>{error}</Text> : null}
    </View>
  );
});

export function Chip({ label, selected, onPress, icon }: { label: string; selected?: boolean; onPress: () => void; icon?: IconName }) {
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityState={{ selected: !!selected }}
      onPress={() => {
        tap();
        onPress();
      }}
      style={({ pressed }) => [
        styles.chip,
        selected ? { backgroundColor: C.ink, borderColor: C.ink } : { backgroundColor: C.surface, borderColor: C.lineStrong },
        pressed && { opacity: 0.8 },
      ]}
    >
      {icon && <Feather name={icon} size={15} color={selected ? "#FFF" : C.ink2} />}
      <Text style={{ color: selected ? "#FFFFFF" : C.ink, fontSize: 15, fontWeight: "600" }}>{label}</Text>
    </Pressable>
  );
}

export function Row({ children, gap = S.sm, wrap, style }: { children: React.ReactNode; gap?: number; wrap?: boolean; style?: StyleProp<ViewStyle> }) {
  return <View style={[{ flexDirection: "row", alignItems: "center", gap, flexWrap: wrap ? "wrap" : "nowrap" }, style]}>{children}</View>;
}

export function KeyboardAvoid({
  children,
  style,
  hasHeader = false,
  offset,
}: {
  children: React.ReactNode;
  style?: StyleProp<ViewStyle>;
  hasHeader?: boolean;
  offset?: number;
}) {
  const insets = useSafeAreaInsets();
  const keyboardVerticalOffset = offset ?? (hasHeader ? insets.top + 56 : 0);
  return (
    <KeyboardAvoidingView style={[{ flex: 1 }, style]} behavior="padding" keyboardVerticalOffset={keyboardVerticalOffset}>
      {children}
    </KeyboardAvoidingView>
  );
}

export function BottomSheet({
  visible,
  onClose,
  maxHeight = "92%",
  children,
}: {
  visible: boolean;
  onClose: () => void;
  maxHeight?: `${number}%` | number;
  children: React.ReactNode;
}) {
  const insets = useSafeAreaInsets();
  return (
    <Modal visible={visible} animationType="slide" transparent onRequestClose={onClose}>
      <KeyboardAvoidingView style={{ flex: 1, justifyContent: "flex-end" }} behavior="padding">
        <Pressable style={{ flex: 1, backgroundColor: C.overlay }} onPress={onClose} accessibilityLabel="Close" />
        <View style={{ backgroundColor: C.surface, borderTopLeftRadius: R.xl, borderTopRightRadius: R.xl, paddingBottom: insets.bottom + 16, maxHeight }}>
          <View style={{ alignItems: "center", paddingTop: 10 }}>
            <View style={{ width: 40, height: 5, borderRadius: 3, backgroundColor: C.lineStrong }} />
          </View>
          {children}
        </View>
      </KeyboardAvoidingView>
    </Modal>
  );
}

export function KV({ k, v }: { k: string; v?: React.ReactNode }) {
  return (
    <View style={{ flexDirection: "row", justifyContent: "space-between", gap: 16, paddingVertical: 8 }}>
      <Text style={[T.small, { flexShrink: 0 }]}>{k}</Text>
      {typeof v === "string" || v == null ? (
        <Text style={[T.body, { flex: 1, textAlign: "right" }]}>{v ?? "—"}</Text>
      ) : (
        <View style={{ flex: 1, alignItems: "flex-end" }}>{v}</View>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  btn: { flexDirection: "row", alignItems: "center", justifyContent: "center", gap: 8, borderRadius: R.pill },
  card: { backgroundColor: C.surface, borderRadius: R.lg, padding: S.lg, borderWidth: StyleSheet.hairlineWidth, borderColor: C.line, ...shadow },
  input: {
    height: TOUCH,
    borderRadius: R.md,
    borderWidth: 1,
    borderColor: C.lineStrong,
    backgroundColor: C.surface,
    paddingHorizontal: 16,
    fontSize: 17,
    color: C.ink,
  },
  chip: { flexDirection: "row", alignItems: "center", gap: 6, height: 44, paddingHorizontal: 16, borderRadius: R.pill, borderWidth: 1 },
});
