import { Feather } from "@expo/vector-icons";
import { router } from "expo-router";
import { Pressable, Text, View } from "react-native";
import { ROLE_LABEL, type ActionLogRow } from "@/lib/api";
import { exactTime } from "@/lib/format";
import { C, T } from "@/lib/theme";
import { Row } from "./ui";

const ICON: Record<string, React.ComponentProps<typeof Feather>["name"]> = {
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
  payment: "dollar-sign",
};

/** One line of the immutable action log: who, what, when (exact), and on which job / stock item. */
export function ActionLogList({ rows }: { rows: ActionLogRow[] }) {
  return (
    <View>
      {rows.map((r, i) => (
        <Pressable
          key={`${r.source}-${r.id}`}
          disabled={!r.ticketId && !r.itemId}
          onPress={() => router.push(r.ticketId ? `/ticket/${r.ticketId}` : `/inventory/${r.itemId}`)}
          style={{ flexDirection: "row", gap: 12, paddingVertical: 10, borderTopWidth: i ? 1 : 0, borderTopColor: C.line }}
        >
          <View style={{ width: 28, height: 28, borderRadius: 14, backgroundColor: r.source === "stock" ? C.warnSoft : "#ECECE9", alignItems: "center", justifyContent: "center", marginTop: 2 }}>
            <Feather name={r.source === "stock" ? "package" : (ICON[r.type] ?? "circle")} size={13} color={r.source === "stock" ? C.warn : C.ink2} />
          </View>
          <View style={{ flex: 1, gap: 1 }}>
            <Row gap={6} wrap>
              <Text style={{ fontSize: 14, fontWeight: "700", color: C.ink }}>{r.authorName ?? "System"}</Text>
              {r.authorRole && <Text style={T.small}>{ROLE_LABEL[r.authorRole]}</Text>}
              {r.jobSheetNo && <Text style={[T.mono, { fontSize: 12.5 }]}>{r.jobSheetNo}</Text>}
            </Row>
            <Text style={[T.body, { fontSize: 15, color: C.ink2 }]}>{r.body ?? r.type.replace(/_/g, " ")}</Text>
            <Text style={[T.small, { fontVariant: ["tabular-nums"] }]}>
              {exactTime(r.at)}
              {r.branchName ? ` · ${r.branchName}` : ""}
            </Text>
          </View>
        </Pressable>
      ))}
    </View>
  );
}
