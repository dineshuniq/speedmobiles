import { createContext, useCallback, useContext, useRef, useState } from "react";
import { Pressable, Text, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { C, R } from "@/lib/theme";

type Toast = { id: number; text: string; tone: "ok" | "bad"; action?: { label: string; run: () => void } };
const Ctx = createContext<(t: Omit<Toast, "id">) => void>(() => undefined);

/** Bottom toast that sits above the dock; optional action (e.g. Undo) for 5s. */
export function ToastProvider({ children }: { children: React.ReactNode }) {
  const [toast, setToast] = useState<Toast | null>(null);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const insets = useSafeAreaInsets();

  const show = useCallback((t: Omit<Toast, "id">) => {
    if (timer.current) clearTimeout(timer.current);
    setToast({ ...t, id: Date.now() });
    timer.current = setTimeout(() => setToast(null), t.action ? 5000 : 2600);
  }, []);

  return (
    <Ctx.Provider value={show}>
      {children}
      {toast && (
        <View
          pointerEvents="box-none"
          style={{ position: "absolute", left: 16, right: 16, bottom: insets.bottom + 96, alignItems: "center" }}
        >
          <View
            accessibilityLiveRegion="polite"
            style={{
              flexDirection: "row",
              alignItems: "center",
              gap: 14,
              backgroundColor: toast.tone === "bad" ? C.bad : C.ink,
              borderRadius: R.lg,
              paddingVertical: 14,
              paddingLeft: 18,
              paddingRight: toast.action ? 8 : 18,
              maxWidth: 520,
              shadowColor: "#000",
              shadowOpacity: 0.25,
              shadowRadius: 16,
              shadowOffset: { width: 0, height: 8 },
              elevation: 8,
            }}
          >
            <Text style={{ color: "#FFF", fontSize: 15, fontWeight: "500", flexShrink: 1 }}>{toast.text}</Text>
            {toast.action && (
              <Pressable
                onPress={() => {
                  toast.action!.run();
                  setToast(null);
                }}
                style={{ paddingHorizontal: 14, height: 36, borderRadius: R.pill, backgroundColor: "rgba(255,255,255,0.16)", justifyContent: "center" }}
              >
                <Text style={{ color: "#FFF", fontWeight: "700", fontSize: 15 }}>{toast.action.label}</Text>
              </Pressable>
            )}
          </View>
        </View>
      )}
    </Ctx.Provider>
  );
}

export const useToast = () => useContext(Ctx);
