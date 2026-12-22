import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { Stack } from "expo-router";
import { StatusBar } from "expo-status-bar";
import { useState } from "react";
import { ActivityIndicator, View } from "react-native";
import { GestureHandlerRootView } from "react-native-gesture-handler";
import { SafeAreaProvider } from "react-native-safe-area-context";
import { ToastProvider } from "@/components/toast";
import { Button, Empty } from "@/components/ui";
import { SessionProvider, useSession } from "@/lib/session";
import { C } from "@/lib/theme";

export default function RootLayout() {
  const [qc] = useState(
    () =>
      new QueryClient({
        defaultOptions: {
          queries: { staleTime: 15_000, retry: 1, refetchOnWindowFocus: true },
          mutations: { retry: 0 },
        },
      }),
  );
  return (
    <GestureHandlerRootView style={{ flex: 1, backgroundColor: C.bg }}>
      <SafeAreaProvider>
        <QueryClientProvider client={qc}>
          <SessionProvider>
            <ToastProvider>
              <StatusBar style="dark" />
              <Gate />
            </ToastProvider>
          </SessionProvider>
        </QueryClientProvider>
      </SafeAreaProvider>
    </GestureHandlerRootView>
  );
}

/** Route guards: each role only ever sees its own area. */
function Gate() {
  const { status, me, retry } = useSession();
  const [retrying, setRetrying] = useState(false);
  if (status === "loading") {
    return (
      <View style={{ flex: 1, alignItems: "center", justifyContent: "center", backgroundColor: C.bg }}>
        <ActivityIndicator color={C.ink} />
      </View>
    );
  }
  if (status === "offline") {
    return (
      <View style={{ flex: 1, justifyContent: "center", gap: 20, padding: 32, backgroundColor: C.bg }}>
        <Empty icon="wifi-off" title="Can’t reach the shop server" body="Check your internet. You’re still signed in." />
        <Button
          title="Try again"
          icon="refresh-cw"
          size="lg"
          loading={retrying}
          onPress={() => {
            setRetrying(true);
            void retry().finally(() => setRetrying(false));
          }}
        />
      </View>
    );
  }
  const signedIn = status === "signed-in";
  const role = me?.role;
  const sheet = { headerShown: true, headerShadowVisible: false, headerStyle: { backgroundColor: C.bg }, headerTintColor: C.ink, headerBackButtonDisplayMode: "minimal" as const };

  return (
    <Stack screenOptions={{ headerShown: false, contentStyle: { backgroundColor: C.bg }, animation: "slide_from_right" }}>
      <Stack.Protected guard={!signedIn}>
        <Stack.Screen name="sign-in" />
      </Stack.Protected>

      <Stack.Protected guard={signedIn}>
        <Stack.Screen name="index" />
        <Stack.Protected guard={role === "technician"}>
          <Stack.Screen name="(tech)" />
        </Stack.Protected>
        <Stack.Protected guard={role === "front_desk"}>
          <Stack.Screen name="(desk)" />
        </Stack.Protected>
        <Stack.Protected guard={role === "manager"}>
          <Stack.Screen name="(manage)" />
        </Stack.Protected>
        <Stack.Protected guard={role === "admin"}>
          <Stack.Screen name="(admin)" />
          <Stack.Screen name="staff/[id]" options={{ ...sheet, title: "" }} />
          <Stack.Screen name="staff/new" options={{ ...sheet, title: "New staff account", presentation: "modal" }} />
          <Stack.Screen name="branch/[id]" options={{ ...sheet, title: "" }} />
        </Stack.Protected>
        <Stack.Protected guard={role === "front_desk" || role === "manager" || role === "admin"}>
          <Stack.Screen name="inventory/[id]" options={{ ...sheet, title: "Stock item" }} />
          <Stack.Screen name="inventory/new" options={{ ...sheet, title: "Add stock item", presentation: "modal" }} />
          <Stack.Screen name="inventory/import" options={{ ...sheet, title: "Import stock" }} />
          <Stack.Screen name="inventory/trace" options={{ ...sheet, title: "Trace product code" }} />
          <Stack.Screen name="inventory/audit" options={{ ...sheet, title: "Stock audit log" }} />
        </Stack.Protected>
        <Stack.Protected guard={role === "manager" || role === "admin"}>
          <Stack.Screen name="analytics" options={{ ...sheet, title: "Analytics" }} />
          <Stack.Screen name="action-log" options={{ ...sheet, title: "Action log" }} />
          <Stack.Screen name="person/[id]" options={{ ...sheet, title: "" }} />
          <Stack.Screen name="warranty-search" options={{ ...sheet, title: "Warranty" }} />
          <Stack.Screen name="qa-desk" options={{ ...sheet, title: "QA desk" }} />
        </Stack.Protected>
        <Stack.Protected guard={role === "front_desk" || role === "manager" || role === "admin"}>
          <Stack.Screen name="new-job" options={{ presentation: "fullScreenModal", animation: "slide_from_bottom" }} />
          <Stack.Screen name="search" options={{ ...sheet, title: "Job sheets" }} />
          <Stack.Screen name="job-list" options={{ ...sheet, title: "" }} />
        </Stack.Protected>
        <Stack.Screen name="ticket/[id]" options={{ ...sheet, title: "" }} />
        <Stack.Screen name="notifications" options={{ ...sheet, title: "Notifications" }} />
        <Stack.Screen name="profile" options={{ ...sheet, title: "Profile" }} />
        <Stack.Screen name="scan" options={{ presentation: "fullScreenModal", animation: "fade" }} />
      </Stack.Protected>
    </Stack>
  );
}
