import * as Haptics from "expo-haptics";
import { Platform } from "react-native";

/** Fire-and-forget haptics; silently no-op where unsupported (web, simulators). */
const safe = (fn: () => Promise<unknown>) => {
  if (Platform.OS === "web") return;
  fn().catch(() => undefined);
};

export const tap = () => safe(() => Haptics.selectionAsync());
export const bump = () => safe(() => Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium));
export const success = () => safe(() => Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success));
export const warning = () => safe(() => Haptics.notificationAsync(Haptics.NotificationFeedbackType.Warning));
export const error = () => safe(() => Haptics.notificationAsync(Haptics.NotificationFeedbackType.Error));
