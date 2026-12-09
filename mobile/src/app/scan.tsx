import { Feather } from "@expo/vector-icons";
import { CameraView, useCameraPermissions } from "expo-camera";
import { router } from "expo-router";
import { useRef, useState } from "react";
import { ActivityIndicator, KeyboardAvoidingView, Platform, Pressable, Text, View } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { Button, Input } from "@/components/ui";
import { api, ApiError } from "@/lib/api";
import { error as hapticError, success } from "@/lib/haptics";
import { C, R, S, T } from "@/lib/theme";

/**
 * Scan the barcode on a device tag or the QR on a job sheet → straight into the job.
 * Typing the number is always one tap away (and the only option on web).
 */
export default function ScanScreen() {
  const [permission, requestPermission] = useCameraPermissions();
  const [manual, setManual] = useState(Platform.OS === "web");
  const [code, setCode] = useState("");
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const locked = useRef(false);

  async function open(raw: string) {
    if (locked.current || !raw.trim()) return;
    locked.current = true;
    setBusy(true);
    setErr(null);
    try {
      const r = await api<{ id: string | null; jobSheetNo: string; assignedTo: string | null; message?: string }>(`lookup?code=${encodeURIComponent(raw.trim())}`);
      if (!r.id) {
        // In my branch but not mine to open: say who has it.
        hapticError();
        setErr(r.message ?? (r.assignedTo ? `${r.jobSheetNo} is with ${r.assignedTo}.` : `${r.jobSheetNo} isn’t assigned yet.`));
        setTimeout(() => (locked.current = false), 1500);
        return;
      }
      success();
      router.replace(`/ticket/${r.id}`);
    } catch (e) {
      hapticError();
      setErr(e instanceof ApiError ? e.message : "Couldn’t open that job sheet.");
      setTimeout(() => (locked.current = false), 1500);
    } finally {
      setBusy(false);
    }
  }

  const close = (
    <Pressable onPress={() => router.back()} accessibilityLabel="Close scanner" hitSlop={10} style={{ width: 44, height: 44, borderRadius: 22, backgroundColor: "rgba(255,255,255,0.16)", alignItems: "center", justifyContent: "center" }}>
      <Feather name="x" size={22} color="#FFF" />
    </Pressable>
  );

  if (manual || !permission?.granted) {
    return (
      <SafeAreaView style={{ flex: 1, backgroundColor: C.ink }}>
        <KeyboardAvoidingView style={{ flex: 1, padding: S.xl }} behavior={Platform.OS === "ios" ? "padding" : undefined}>
          <View style={{ flexDirection: "row", justifyContent: "flex-end" }}>{close}</View>
          <View style={{ flex: 1, justifyContent: "center", gap: S.lg, maxWidth: 480, width: "100%", alignSelf: "center" }}>
            <Text style={[T.hero, { color: "#FFF" }]}>Open a job</Text>
            <Text style={{ color: "#C7C7CC", fontSize: 16 }}>Type the job sheet number from the tag or receipt.</Text>
            <Input
              big
              autoFocus
              value={code}
              onChangeText={setCode}
              autoCapitalize="characters"
              autoCorrect={false}
              placeholder="S1800002026/1784"
              returnKeyType="go"
              onSubmitEditing={() => open(code)}
              style={{ backgroundColor: "#1E1E21", borderColor: "#3A3A3C", color: "#FFF" }}
            />
            {err && <Text style={{ color: "#FF8A80", fontSize: 15 }}>{err}</Text>}
            <Button title="Open job" variant="accent" size="lg" loading={busy} onPress={() => open(code)} full />
            {Platform.OS !== "web" && (
              <Button
                title={permission?.granted ? "Use camera" : "Allow camera to scan"}
                icon="camera"
                variant="ghost"
                onPress={async () => {
                  if (!permission?.granted) {
                    const r = await requestPermission();
                    if (!r.granted) return;
                  }
                  setManual(false);
                }}
                style={{ backgroundColor: "rgba(255,255,255,0.08)" }}
              />
            )}
          </View>
        </KeyboardAvoidingView>
      </SafeAreaView>
    );
  }

  return (
    <View style={{ flex: 1, backgroundColor: "#000" }}>
      <CameraView
        style={{ flex: 1 }}
        facing="back"
        barcodeScannerSettings={{ barcodeTypes: ["qr", "code128"] }}
        onBarcodeScanned={busy ? undefined : (r) => open(r.data)}
      />
      <SafeAreaView style={{ position: "absolute", inset: 0, justifyContent: "space-between", padding: S.xl }} pointerEvents="box-none">
        <View style={{ flexDirection: "row", justifyContent: "space-between", alignItems: "center" }}>
          <Text style={{ color: "#FFF", fontSize: 18, fontWeight: "700" }}>Scan tag or QR</Text>
          {close}
        </View>
        <View style={{ alignItems: "center" }} pointerEvents="none">
          <View style={{ width: 280, height: 170, borderRadius: R.lg, borderWidth: 3, borderColor: "#FFF", backgroundColor: "transparent" }} />
          <Text style={{ color: "#FFF", marginTop: 14, fontSize: 15 }}>Fit the barcode inside the frame</Text>
        </View>
        <View style={{ gap: 10 }}>
          {busy && <ActivityIndicator color="#FFF" />}
          {err && (
            <View style={{ backgroundColor: C.bad, borderRadius: R.md, padding: 12 }}>
              <Text style={{ color: "#FFF", fontSize: 15 }}>{err}</Text>
            </View>
          )}
          <Button title="Type number instead" icon="type" variant="secondary" onPress={() => setManual(true)} />
        </View>
      </SafeAreaView>
    </View>
  );
}
