import { useLocalSearchParams } from "expo-router";
import { ScrollView } from "react-native";
import { JobSearch } from "@/components/job-search";
import { KeyboardAvoid } from "@/components/ui";
import { C, S } from "@/lib/theme";

/** Stack-level job search (Admin opens it from Pulse, optionally scoped to a branch). */
export default function SearchScreen() {
  const { branch } = useLocalSearchParams<{ branch?: string }>();
  return (
    <KeyboardAvoid hasHeader style={{ backgroundColor: C.bg }}>
      <ScrollView keyboardShouldPersistTaps="handled" automaticallyAdjustKeyboardInsets style={{ flex: 1 }} contentContainerStyle={{ padding: S.xl, paddingBottom: 80, maxWidth: 760, width: "100%", alignSelf: "center" }}>
        <JobSearch branch={branch ?? "all"} />
      </ScrollView>
    </KeyboardAvoid>
  );
}
