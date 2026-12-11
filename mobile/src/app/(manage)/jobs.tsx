import { ScrollView, Text } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { JobSearch } from "@/components/job-search";
import { KeyboardAvoid } from "@/components/ui";
import { C, S, T } from "@/lib/theme";

export default function JobsScreen() {
  return (
    <SafeAreaView edges={["top"]} style={{ flex: 1, backgroundColor: C.bg }}>
      <KeyboardAvoid>
        <ScrollView keyboardShouldPersistTaps="handled" automaticallyAdjustKeyboardInsets contentContainerStyle={{ padding: S.xl, paddingBottom: 140, maxWidth: 760, width: "100%", alignSelf: "center", gap: S.md }}>
          <Text style={[T.hero, { marginTop: S.md }]}>Jobs</Text>
          <JobSearch />
        </ScrollView>
      </KeyboardAvoid>
    </SafeAreaView>
  );
}
