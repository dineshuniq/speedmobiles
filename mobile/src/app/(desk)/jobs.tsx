import { ScrollView, Text } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { JobSearch } from "@/components/job-search";
import { C, S, T } from "@/lib/theme";

export default function JobsScreen() {
  return (
    <SafeAreaView edges={["top"]} style={{ flex: 1, backgroundColor: C.bg }}>
      <ScrollView keyboardShouldPersistTaps="handled" contentContainerStyle={{ padding: S.xl, paddingBottom: 140, maxWidth: 760, width: "100%", alignSelf: "center", gap: S.md }}>
        <Text style={[T.hero, { marginTop: S.md }]}>Jobs</Text>
        <JobSearch />
      </ScrollView>
    </SafeAreaView>
  );
}
