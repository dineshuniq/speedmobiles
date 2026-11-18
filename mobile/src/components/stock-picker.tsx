import { Feather } from "@expo/vector-icons";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useMemo, useState } from "react";
import { ActivityIndicator, Pressable, Text, TextInput, View } from "react-native";
import { api, ApiError, type StockPick } from "@/lib/api";
import { inr } from "@/lib/format";
import { error as hapticError, success } from "@/lib/haptics";
import { C, R, T } from "@/lib/theme";
import { useToast } from "./toast";

/**
 * Parts picker on a job: stock that fits this device first, one tap to fit.
 * The server deducts stock atomically and refuses when it's out.
 */
export function StockPicker({ ticketId, device }: { ticketId: string; device: string }) {
  const qc = useQueryClient();
  const toast = useToast();
  const [q, setQ] = useState("");
  const [busy, setBusy] = useState<string | null>(null);
  const stock = useQuery({ queryKey: ["stock", ticketId], queryFn: () => api<StockPick[]>(`tickets/${ticketId}/stock`) });

  const fit = useMutation({
    mutationFn: (itemId: string) => api<{ message: string }>(`tickets/${ticketId}/stock`, { body: { itemId, quantity: 1 } }),
    onSuccess: (r) => {
      success();
      toast({ text: r.message, tone: "ok" });
    },
    onError: (e) => {
      hapticError();
      toast({ text: e instanceof ApiError ? e.message : "Couldn’t add the part.", tone: "bad" });
    },
    onSettled: () => {
      setBusy(null);
      qc.invalidateQueries({ queryKey: ["stock", ticketId] });
      qc.invalidateQueries({ queryKey: ["ticket", ticketId] });
    },
  });

  const items = useMemo(() => stock.data ?? [], [stock.data]);
  const s = q.trim().toLowerCase();
  const shown = (s ? items.filter((i) => `${i.name} ${i.category} ${i.compatibleWith ?? ""}`.toLowerCase().includes(s)) : items.filter((i) => i.fit >= 2)).slice(0, s ? 25 : 6);
  const fitting = items.filter((i) => i.fit >= 2).length;

  return (
    <View style={{ gap: 10 }}>
      <View style={{ flexDirection: "row", alignItems: "center", gap: 8, height: 46, borderRadius: R.md, borderWidth: 1, borderColor: C.lineStrong, backgroundColor: C.surface, paddingHorizontal: 12 }}>
        <Feather name="search" size={17} color={C.muted} />
        <TextInput
          value={q}
          onChangeText={setQ}
          placeholder="Search stock: display, battery…"
          placeholderTextColor={C.subtle}
          autoCorrect={false}
          style={{ flex: 1, fontSize: 16, color: C.ink, height: "100%" }}
          accessibilityLabel="Search stock"
        />
      </View>
      {!s && (
        <Text style={[T.label, { fontSize: 11 }]}>
          {stock.isLoading ? "Checking stock…" : fitting ? `In stock for ${device}` : `Nothing stocked for ${device} — search all stock`}
        </Text>
      )}
      {stock.isLoading && <ActivityIndicator color={C.ink} />}
      {shown.map((i) => {
        const out = i.quantity <= 0;
        return (
          <View key={i.id} style={{ flexDirection: "row", alignItems: "center", gap: 10, padding: 12, borderRadius: R.md, backgroundColor: C.bg }}>
            <View style={{ flex: 1 }}>
              <Text style={T.bodyStrong} numberOfLines={2}>
                {i.name}
              </Text>
              <Text style={T.small} numberOfLines={1}>
                {[i.grade, i.location, inr(i.sellPrice)].filter(Boolean).join(" · ")}
              </Text>
            </View>
            <Text style={{ fontSize: 13, fontWeight: "700", color: out ? C.bad : i.quantity <= 2 ? C.warn : C.muted }}>{out ? "Out" : `${i.quantity} left`}</Text>
            <Pressable
              accessibilityRole="button"
              accessibilityLabel={`Use ${i.name}`}
              disabled={out || !!busy}
              onPress={() => {
                setBusy(i.id);
                fit.mutate(i.id);
              }}
              style={({ pressed }) => ({ height: 40, minWidth: 64, paddingHorizontal: 14, borderRadius: R.pill, backgroundColor: C.ink, alignItems: "center", justifyContent: "center", opacity: out ? 0.3 : pressed ? 0.8 : 1 })}
            >
              {busy === i.id ? <ActivityIndicator color="#FFF" size="small" /> : <Text style={{ color: "#FFF", fontWeight: "700", fontSize: 15 }}>Use</Text>}
            </Pressable>
          </View>
        );
      })}
      {!!s && shown.length === 0 && <Text style={T.small}>No stock matches “{q}”.</Text>}
    </View>
  );
}
