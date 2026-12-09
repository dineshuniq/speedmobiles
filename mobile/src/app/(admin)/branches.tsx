import { Feather } from "@expo/vector-icons";
import { useQuery } from "@tanstack/react-query";
import { router } from "expo-router";
import { RefreshControl, ScrollView, Text, View } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { AppHeader } from "@/components/app-header";
import { Badge, Card, Row } from "@/components/ui";
import { api } from "@/lib/api";
import { C, S, T } from "@/lib/theme";

export type BranchRow = {
  id: string;
  name: string;
  displayName: string | null;
  addressLine: string | null;
  city: string | null;
  phone: string | null;
  altPhone: string | null;
  jobSheetPrefix: string;
  jobSheetNextSeq: number;
  invoicePrefix: string | null;
  invoiceNextSeq: number;
  isActive: boolean;
  nextJobSheetNo: string;
  locationCode: string | null;
  jobIdReset: "monthly" | "yearly" | "never";
};

export default function BranchesScreen() {
  const { data = [], refetch, isRefetching } = useQuery({ queryKey: ["branches"], queryFn: () => api<BranchRow[]>("admin/branches") });
  return (
    <SafeAreaView edges={["top"]} style={{ flex: 1, backgroundColor: C.bg }}>
      <ScrollView
        contentContainerStyle={{ padding: S.xl, paddingBottom: 140, gap: S.md, maxWidth: 760, width: "100%", alignSelf: "center" }}
        refreshControl={<RefreshControl refreshing={isRefetching} onRefresh={() => void refetch()} tintColor={C.ink} />}
      >
        <AppHeader headline={`${data.length} branches`} />
        {data.map((b) => (
          <Card key={b.id} onPress={() => router.push(`/branch/${b.id}`)} style={{ gap: 10 }}>
            <Row style={{ justifyContent: "space-between" }}>
              <View style={{ flex: 1 }}>
                <Text style={T.h2}>{b.name}</Text>
                <Text style={T.small}>{b.displayName ?? "Speed Mobiles"}</Text>
              </View>
              {!b.isActive && <Badge text="INACTIVE" />}
              <Feather name="chevron-right" size={18} color={C.subtle} />
            </Row>
            <Row gap={10}>
              <Feather name="hash" size={15} color={C.muted} />
              <Text style={T.small}>Next job sheet</Text>
              <Text style={[T.mono, { fontWeight: "700", color: C.ink }]}>{b.locationCode ? `${b.locationCode}-MM-YYYY-####` : b.nextJobSheetNo}</Text>
            </Row>
          </Card>
        ))}
        <Text style={[T.small, { textAlign: "center", marginTop: S.md }]}>Addresses and printed terms are edited on the web admin.</Text>
      </ScrollView>
    </SafeAreaView>
  );
}
