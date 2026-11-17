/**
 * Speed Mobiles staff app — design tokens.
 * Bright shop floors: high contrast, big type, one accent (the brand's orange) used
 * only for the single primary action on a screen.
 */
export const C = {
  bg: "#F5F5F2",
  surface: "#FFFFFF",
  ink: "#111113",
  ink2: "#3A3A3C",
  muted: "#6E6E73",
  subtle: "#A1A1A6",
  line: "#E6E6E3",
  lineStrong: "#D2D2D7",
  accent: "#F05A28",
  accentSoft: "#FFF1EA",
  ok: "#14804A",
  okSoft: "#E6F5EC",
  warn: "#9A5B06",
  warnSoft: "#FDF1DC",
  bad: "#C0261B",
  badSoft: "#FDEAE8",
  info: "#1F54C4",
  infoSoft: "#EAF0FD",
  overlay: "rgba(17,17,19,0.45)",
} as const;

export const R = { sm: 10, md: 16, lg: 22, xl: 28, pill: 999 } as const;
export const S = { xs: 4, sm: 8, md: 12, lg: 16, xl: 20, xxl: 28 } as const;

/** Type scale (system font). Minimum 13 for anything a customer-facing value. */
export const T = {
  hero: { fontSize: 34, fontWeight: "700", letterSpacing: -0.8, color: C.ink },
  title: { fontSize: 24, fontWeight: "700", letterSpacing: -0.4, color: C.ink },
  h2: { fontSize: 19, fontWeight: "700", letterSpacing: -0.2, color: C.ink },
  body: { fontSize: 16, color: C.ink, lineHeight: 22 },
  bodyStrong: { fontSize: 16, fontWeight: "600", color: C.ink, lineHeight: 22 },
  small: { fontSize: 13.5, color: C.muted, lineHeight: 19 },
  label: { fontSize: 12, fontWeight: "600", letterSpacing: 0.8, textTransform: "uppercase", color: C.muted },
  mono: { fontSize: 14, fontVariant: ["tabular-nums"], letterSpacing: 0.3, color: C.ink2 },
} as const;

/** Minimum touch target (Apple HIG 44pt, Material 48dp) — we use 52 for gloved/wet fingers. */
export const TOUCH = 52;

export const shadow = {
  shadowColor: "#000",
  shadowOpacity: 0.06,
  shadowRadius: 14,
  shadowOffset: { width: 0, height: 6 },
  elevation: 2,
} as const;
