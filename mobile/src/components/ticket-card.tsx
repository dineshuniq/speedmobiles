import { Feather } from "@expo/vector-icons";
import { router } from "expo-router";
import { Pressable, Text, View } from "react-native";
import type { TicketRow } from "@/lib/api";
import { NEXT_STAGE, RAIL, STAGE_LABEL, type Stage } from "@/lib/domain";
import { dayLabel, deviceTitle, timeAgo } from "@/lib/format";
import { tap } from "@/lib/haptics";
import { C, R, S, T } from "@/lib/theme";
import { Badge, StagePill } from "./ui";

export type Urgency = "overdue" | "today" | "ready" | "normal";

export function urgencyOf(t: Pick<TicketRow, "stage" | "expectedDeliveryAt">): Urgency {
  if (t.stage === "done") return "ready";
  if (!t.expectedDeliveryAt) return "normal";
  const due = new Date(t.expectedDeliveryAt);
  const now = new Date();
  if (due < now && dayLabel(due) !== "Today") return "overdue";
  if (dayLabel(due) === "Today") return "today";
  return "normal";
}

/** Sort for the bench: overdue → due today → soonest due → oldest received. */
export function benchSort(a: TicketRow, b: TicketRow) {
  const rank = { overdue: 0, today: 1, normal: 2, ready: 3 } as const;
  const d = rank[urgencyOf(a)] - rank[urgencyOf(b)];
  if (d) return d;
  const ad = a.expectedDeliveryAt ? new Date(a.expectedDeliveryAt).getTime() : Infinity;
  const bd = b.expectedDeliveryAt ? new Date(b.expectedDeliveryAt).getTime() : Infinity;
  return ad - bd || new Date(a.receivedAt).getTime() - new Date(b.receivedAt).getTime();
}

function Rail({ stage }: { stage: Stage }) {
  const idx = RAIL.indexOf(stage === "awaiting_approval" || stage === "awaiting_parts" ? "diagnosing" : stage);
  return (
    <View style={{ flexDirection: "row", gap: 4 }} accessibilityElementsHidden>
      {RAIL.slice(0, 5).map((s, i) => (
        <View key={s} style={{ flex: 1, height: 4, borderRadius: 2, backgroundColor: i <= idx ? (stage === "done" ? C.ok : C.ink) : "#E6E6E3" }} />
      ))}
    </View>
  );
}

export function TicketCard({
  t,
  onAdvance,
  showCustomer = true,
  meta,
}: {
  t: TicketRow;
  /** Present on the bench: big one-tap "next stage" button. */
  onAdvance?: (t: TicketRow, to: Stage) => void;
  showCustomer?: boolean;
  meta?: string;
}) {
  const u = urgencyOf(t);
  const next = NEXT_STAGE[t.stage];
  const canAdvance = onAdvance && next && next !== "delivered";
  const due = dayLabel(t.expectedDeliveryAt);

  return (
    <View
      style={{
        backgroundColor: C.surface,
        borderRadius: R.lg,
        borderWidth: u === "overdue" ? 1.5 : 1,
        borderColor: u === "overdue" ? "#F2B8B2" : C.line,
        overflow: "hidden",
      }}
    >
      {/* Tappable body (opens the job) and the action button are siblings: no nested buttons. */}
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={`${deviceTitle(t)}, ${STAGE_LABEL[t.stage]}${u === "overdue" ? ", overdue" : ""}. Open job.`}
        onPress={() => {
          tap();
          router.push(`/ticket/${t.id}`);
        }}
        style={({ pressed }) => ({ padding: S.lg, paddingBottom: canAdvance ? S.md : S.lg, gap: 10, backgroundColor: pressed ? "#FAFAF8" : C.surface })}
      >
        <View style={{ flexDirection: "row", alignItems: "center", gap: 8, flexWrap: "wrap" }}>
          <StagePill stage={t.stage} />
          {u === "overdue" && <Badge text="OVERDUE" tone="bad" />}
          {u === "today" && <Badge text="DUE TODAY" tone="warn" />}
          {u === "normal" && due && <Badge text={`Due ${due}`} />}
        </View>
        <View style={{ gap: 3 }}>
          <Text style={[T.h2, { fontSize: 21 }]} numberOfLines={2}>
            {deviceTitle(t)}
          </Text>
          <Text style={[T.body, { color: C.ink2 }]} numberOfLines={2}>
            {t.problemReported}
          </Text>
        </View>
        <Rail stage={t.stage} />
        <View style={{ flexDirection: "row", alignItems: "center", justifyContent: "space-between", gap: 10 }}>
          <Text style={T.mono}>{t.jobSheetNo}</Text>
          <Text style={[T.small, { flexShrink: 1, textAlign: "right" }]} numberOfLines={1}>
            {meta ?? [showCustomer ? t.customerName : null, `received ${timeAgo(t.receivedAt)}`].filter(Boolean).join(" · ")}
          </Text>
        </View>
      </Pressable>

      {canAdvance && (
        <View style={{ paddingHorizontal: S.lg, paddingBottom: S.lg }}>
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={`Move ${deviceTitle(t)} to ${STAGE_LABEL[next!]}`}
            onPress={() => onAdvance!(t, next!)}
            style={({ pressed }) => ({
              flexDirection: "row",
              alignItems: "center",
              justifyContent: "space-between",
              height: 52,
              paddingHorizontal: 16,
              borderRadius: R.md,
              backgroundColor: next === "done" ? C.ok : C.ink,
              opacity: pressed ? 0.85 : 1,
            })}
          >
            <Text style={{ color: "#FFF", fontSize: 16, fontWeight: "700" }}>{next === "done" ? "Mark as Done" : `Move to ${STAGE_LABEL[next!]}`}</Text>
            <Feather name={next === "done" ? "check-circle" : "arrow-right"} size={20} color="#FFF" />
          </Pressable>
        </View>
      )}
    </View>
  );
}
