import { Feather } from "@expo/vector-icons";
import { useQuery } from "@tanstack/react-query";
import { router } from "expo-router";
import { useEffect, useState } from "react";
import { ActivityIndicator, Pressable, ScrollView, TextInput, View } from "react-native";
import { api, type TicketRow } from "@/lib/api";
import { isoDay } from "@/lib/format";
import { C, R, S } from "@/lib/theme";
import { TicketCard } from "./ticket-card";
import { Chip, Empty } from "./ui";

export function useDebounced<T>(value: T, ms = 250) {
  const [v, setV] = useState(value);
  useEffect(() => {
    const t = setTimeout(() => setV(value), ms);
    return () => clearTimeout(t);
  }, [value, ms]);
  return v;
}

/** The big search pill: type a mobile, name, model or job number — or tap scan. */
export function SearchBar({ value, onChange, autoFocus, placeholder, scan = true }: { value: string; onChange: (v: string) => void; autoFocus?: boolean; placeholder?: string; scan?: boolean }) {
  return (
    <View style={{ flexDirection: "row", alignItems: "center", height: 58, borderRadius: R.pill, backgroundColor: C.surface, borderWidth: 1, borderColor: C.lineStrong, paddingLeft: 18, paddingRight: scan ? 6 : 14, gap: 10 }}>
      <Feather name="search" size={20} color={C.muted} />
      <TextInput
        value={value}
        onChangeText={onChange}
        autoFocus={autoFocus}
        placeholder={placeholder ?? "Mobile, name, model or job no."}
        placeholderTextColor={C.subtle}
        autoCorrect={false}
        autoCapitalize="none"
        returnKeyType="search"
        style={{ flex: 1, fontSize: 17, color: C.ink, height: "100%" }}
        accessibilityLabel="Search job sheets"
      />
      {value ? (
        <Pressable onPress={() => onChange("")} hitSlop={10} accessibilityLabel="Clear search" style={{ padding: 8 }}>
          <Feather name="x-circle" size={20} color={C.subtle} />
        </Pressable>
      ) : null}
      {scan && <Pressable
        onPress={() => router.push("/scan")}
        accessibilityLabel="Scan a tag"
        style={({ pressed }) => ({ width: 46, height: 46, borderRadius: 23, backgroundColor: C.ink, alignItems: "center", justifyContent: "center", opacity: pressed ? 0.8 : 1 })}
      >
        <Feather name="maximize" size={20} color="#FFF" />
      </Pressable>}
    </View>
  );
}

const VIEWS = [
  { v: "open", label: "Open" },
  { v: "done", label: "Ready" },
  { v: "in_progress", label: "On bench" },
  { v: "closed", label: "Closed" },
  { v: "all", label: "All" },
] as const;

const WHEN = [
  { k: "any", label: "Any time", days: null },
  { k: "today", label: "Today", days: 0 },
  { k: "7d", label: "7 days", days: 6 },
  { k: "30d", label: "30 days", days: 29 },
] as const;

/** Full job search with view + quick filters (Front Desk "Jobs" tab, Admin search). */
export function JobSearch({ branch }: { branch?: string }) {
  const [q, setQ] = useState("");
  const [view, setView] = useState<(typeof VIEWS)[number]["v"]>("open");
  const [when, setWhen] = useState<(typeof WHEN)[number]["k"]>("any");
  const [due, setDue] = useState(false);
  const [unassigned, setUnassigned] = useState(false);
  const [apple, setApple] = useState(false);
  const dq = useDebounced(q.trim());
  const days = WHEN.find((w) => w.k === when)?.days;
  const qs = new URLSearchParams({
    q: dq,
    view: dq ? "all" : view,
    ...(branch ? { branch } : {}),
    ...(days != null ? { from: isoDay(-days) } : {}),
    ...(due ? { due: "1" } : {}),
    ...(unassigned ? { tech: "none" } : {}),
    ...(apple ? { brand: "Apple" } : {}),
  });
  const res = useQuery({
    queryKey: ["tickets", qs.toString()],
    queryFn: () => api<TicketRow[]>(`tickets?${qs}`),
  });
  const anyFilter = when !== "any" || due || unassigned || apple;

  return (
    <View style={{ gap: S.md }}>
      <SearchBar value={q} onChange={setQ} />
      {!dq && (
        <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 8 }}>
          {VIEWS.map((x) => (
            <Chip key={x.v} label={x.label} selected={view === x.v} onPress={() => setView(x.v)} />
          ))}
        </ScrollView>
      )}
      <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 8 }}>
        {WHEN.map((w) => (
          <Chip key={w.k} label={w.label} icon={w.k === "any" ? "calendar" : undefined} selected={when === w.k} onPress={() => setWhen(w.k)} />
        ))}
        <Chip label="Balance due" selected={due} onPress={() => setDue(!due)} />
        <Chip label="Unassigned" selected={unassigned} onPress={() => setUnassigned(!unassigned)} />
        <Chip label="Apple" selected={apple} onPress={() => setApple(!apple)} />
      </ScrollView>
      {res.isLoading ? (
        <ActivityIndicator color={C.ink} style={{ marginTop: 24 }} />
      ) : res.data?.length ? (
        res.data.map((t) => <TicketCard key={t.id} t={t} meta={`${t.customerName} · ${t.branchName}${t.techName ? ` · ${t.techName}` : ""}`} />)
      ) : (
        <Empty icon="search" title={dq ? `Nothing matches “${dq}”` : anyFilter ? "Nothing matches these filters" : "No job sheets here"} body={dq ? "Try the mobile number or job sheet number." : undefined} />
      )}
    </View>
  );
}
