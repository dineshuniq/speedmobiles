import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { Stack } from "expo-router";
import { StatusBar } from "expo-status-bar";
import { useState } from "react";
import { ActivityIndicator, View } from "react-native";
import { GestureHandlerRootView } from "react-native-gesture-handler";
import { SafeAreaProvider } from "react-native-safe-area-context";
import { ToastProvider } from "@/components/toast";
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
  const { status, me } = useSession();
  if (status === "loading") {
    return (
      <View style={{ flex: 1, alignItems: "center", justifyContent: "center", backgroundColor: C.bg }}>
        <ActivityIndicator color={C.ink} />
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
        <Stack.Protected guard={role === "admin"}>
          <Stack.Screen name="(admin)" />
          <Stack.Screen name="staff/[id]" options={{ ...sheet, title: "" }} />
          <Stack.Screen name="staff/new" options={{ ...sheet, title: "New staff account", presentation: "modal" }} />
          <Stack.Screen name="branch/[id]" options={{ ...sheet, title: "" }} />
          <Stack.Screen name="inventory/[id]" options={{ ...sheet, title: "Stock item" }} />
          <Stack.Screen name="inventory/new" options={{ ...sheet, title: "Add stock item", presentation: "modal" }} />
        </Stack.Protected>
        <Stack.Protected guard={role === "front_desk" || role === "admin"}>
          <Stack.Screen name="new-job" options={{ presentation: "fullScreenModal", animation: "slide_from_bottom" }} />
          <Stack.Screen name="search" options={{ ...sheet, title: "Job sheets" }} />
        </Stack.Protected>
        <Stack.Screen name="ticket/[id]" options={{ ...sheet, title: "" }} />
        <Stack.Screen name="scan" options={{ presentation: "fullScreenModal", animation: "fade" }} />
      </Stack.Protected>
    </Stack>
  );
}
