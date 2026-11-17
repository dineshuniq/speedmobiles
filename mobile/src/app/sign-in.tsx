import { Image } from "expo-image";
import { router } from "expo-router";
import { useRef, useState } from "react";
import { KeyboardAvoidingView, Platform, ScrollView, Text, TextInput, View } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { Button, Input } from "@/components/ui";
import { API_URL, ApiError } from "@/lib/api";
import { error as hapticError, success } from "@/lib/haptics";
import { useSession } from "@/lib/session";
import { C, S, T } from "@/lib/theme";

export default function SignIn() {
  const { signIn } = useSession();
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const pw = useRef<React.ComponentRef<typeof TextInput>>(null);

  async function submit() {
    if (!email || !password) return setErr("Enter your email and password.");
    setBusy(true);
    setErr(null);
    try {
      await signIn(email.trim(), password);
      success();
      router.replace("/");
    } catch (e) {
      hapticError();
      setErr(e instanceof ApiError ? e.message : "Couldn’t sign in. Try again.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <SafeAreaView style={{ flex: 1, backgroundColor: C.bg }}>
      <KeyboardAvoidingView style={{ flex: 1 }} behavior={Platform.OS === "ios" ? "padding" : undefined}>
        <ScrollView contentContainerStyle={{ flexGrow: 1, padding: S.xl, maxWidth: 480, width: "100%", alignSelf: "center" }} keyboardShouldPersistTaps="handled">
          <View style={{ flex: 1, justifyContent: "center", paddingVertical: 32 }}>
            <Image source={require("../../assets/images/speed-logo.png")} style={{ width: 150, height: 67 }} contentFit="contain" accessibilityLabel="Speed Mobiles" />
            <Text style={[T.hero, { marginTop: 36 }]}>Staff sign in</Text>
            <Text style={[T.body, { color: C.muted, marginTop: 6 }]}>Specialists, front desk and admin. Your app adapts to your role.</Text>

            <View style={{ gap: S.lg, marginTop: 32 }}>
              <Input
                label="Email"
                value={email}
                onChangeText={setEmail}
                autoCapitalize="none"
                autoCorrect={false}
                keyboardType="email-address"
                textContentType="username"
                autoComplete="email"
                returnKeyType="next"
                onSubmitEditing={() => pw.current?.focus()}
                placeholder="you@speedmobiles.local"
              />
              <Input
                ref={pw}
                label="Password"
                value={password}
                onChangeText={setPassword}
                secureTextEntry
                textContentType="password"
                autoComplete="password"
                returnKeyType="go"
                onSubmitEditing={submit}
                placeholder="••••••••"
              />
              {err && (
                <View style={{ backgroundColor: C.badSoft, borderRadius: 12, padding: 14 }}>
                  <Text style={{ color: C.bad, fontSize: 15 }}>{err}</Text>
                </View>
              )}
            </View>
          </View>

          <View style={{ gap: 12 }}>
            <Button title="Sign in" size="lg" variant="primary" loading={busy} onPress={submit} full />
            <Text style={[T.small, { textAlign: "center", fontSize: 12 }]}>{API_URL.replace(/^https?:\/\//, "")}</Text>
          </View>
        </ScrollView>
      </KeyboardAvoidingView>
    </SafeAreaView>
  );
}
