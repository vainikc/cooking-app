// THE design system, extracted from the Google Stitch exports (design/stitch/*.html).
// Every screen and component reads from here, so the whole app stays consistent.
import type { TextStyle, ViewStyle } from 'react-native';

// ---- Colors (Stitch "light" palette + live/holo palette) ---------------------
export const color = {
  // surfaces
  background: '#F7F7F5', // light-surface / background
  card: '#FFFFFF', // surface-container-lowest
  tile: '#F1F1EE', // surface-container-low
  tileHigh: '#EAEAE6', // surface-container
  dim: '#DADAD8',
  // text
  text: '#1A1C1B', // on-surface
  textMuted: '#5C5E62', // on-surface-variant
  outline: '#75777B',
  divider: '#E2E3E1', // outline-variant
  // roles
  primary: '#1F2429',
  onPrimary: '#FFFFFF',
  primaryPressed: '#2C3136', // primary-container
  secondary: '#9D4324', // warm accent (favorite, timer icon, listening)
  secondaryContainer: '#FFDBD0',
  onSecondaryContainer: '#5D1800',
  tertiary: '#1F6A57', // the teacher / AI voice
  tertiaryContainer: '#D8F2E9',
  onTertiaryContainer: '#00382C',
  error: '#BA1A1A',
  onError: '#FFFFFF',
  errorContainer: '#FFDAD6',
  onErrorContainer: '#93000A',
  star: '#F5C451',
  // ingredient group tags
  tagCarb: '#D6EFF2',
  tagFat: '#FCE4CC',
  tagProtein: '#E5F2C9',
  // live / holographic overlays
  holoBackdrop: '#0F1E1A',
  holoMint: '#579E88',
  holoGlow: '#A9F1D9',
  white: '#FFFFFF',
};

/** rgba() helper for the translucent overlay values Stitch uses (e.g. holo-backdrop/80). */
export function alpha(hex: string, a: number): string {
  const n = parseInt(hex.replace('#', ''), 16);
  return `rgba(${(n >> 16) & 255}, ${(n >> 8) & 255}, ${n & 255}, ${a})`;
}

// ---- Fonts --------------------------------------------------------------------
// Custom font families include their weight (iOS ignores fontWeight with custom fonts).
export const font = {
  display: 'WixMadeforDisplay_700Bold',
  headline: 'WixMadeforDisplay_600SemiBold',
  regular: 'InstrumentSans_400Regular',
  medium: 'InstrumentSans_500Medium',
  semibold: 'InstrumentSans_600SemiBold',
  bold: 'InstrumentSans_700Bold',
  mono: 'SourceCodePro_600SemiBold',
};

// ---- Type scale (Stitch fontSize tokens) ---------------------------------------
export const type = {
  displayLgMobile: { fontFamily: font.display, fontSize: 28, lineHeight: 34, letterSpacing: -0.4 },
  displayLg: { fontFamily: font.display, fontSize: 36, lineHeight: 42, letterSpacing: -0.5 },
  headlineLg: { fontFamily: font.headline, fontSize: 24, lineHeight: 30, letterSpacing: -0.25 },
  headlineMd: { fontFamily: font.headline, fontSize: 20, lineHeight: 26, letterSpacing: -0.15 },
  titleMd: { fontFamily: font.semibold, fontSize: 16, lineHeight: 22, letterSpacing: 0 },
  bodyLg: { fontFamily: font.regular, fontSize: 16, lineHeight: 24, letterSpacing: 0 },
  bodyMd: { fontFamily: font.regular, fontSize: 14, lineHeight: 20, letterSpacing: 0 },
  labelLg: { fontFamily: font.semibold, fontSize: 14, lineHeight: 18, letterSpacing: 0 },
  labelMd: { fontFamily: font.medium, fontSize: 12, lineHeight: 16, letterSpacing: 0.1 },
  labelSm: { fontFamily: font.medium, fontSize: 11, lineHeight: 14, letterSpacing: 0.2 },
  monoTimer: { fontFamily: font.mono, fontSize: 15, lineHeight: 20, letterSpacing: 0.2, fontVariant: ['tabular-nums'] },
} satisfies Record<string, TextStyle>;
export type TypeVariant = keyof typeof type;

// ---- Spacing / radius ---------------------------------------------------------------
export const space = {
  xs: 4, // gutter-xs
  sm: 8, // gutter-sm
  md: 12, // gutter-md
  lg: 16, // gutter-lg
  xl: 20, // gutter-xl
  section: 24,
  page: 20, // page-margin
};

export const radius = {
  sm: 8,
  md: 12, // DEFAULT
  lg: 16, // "md" in Stitch
  xl: 20, // "lg" in Stitch
  xxl: 24, // "xl" in Stitch
  full: 9999,
};

// ---- Shadows (Tailwind shadow-sm / md / lg as used by Stitch) ------------------------
export const shadow = {
  sm: { shadowColor: '#000', shadowOpacity: 0.06, shadowRadius: 2, shadowOffset: { width: 0, height: 1 }, elevation: 1 },
  md: { shadowColor: '#000', shadowOpacity: 0.1, shadowRadius: 6, shadowOffset: { width: 0, height: 4 }, elevation: 4 },
  lg: { shadowColor: '#000', shadowOpacity: 0.14, shadowRadius: 15, shadowOffset: { width: 0, height: 10 }, elevation: 8 },
} satisfies Record<string, ViewStyle>;

// ---- Motion (Stitch transition tokens) ------------------------------------------------
export const motion = {
  stateChange: 120,
  surfaceEnter: 280,
  surfaceExit: 180,
};

// ---- Layout constants seen in the mockups ----------------------------------------------
export const size = {
  iconButton: 44, // w-11 h-11 round icon buttons
  liveControl: 48, // w-12 h-12 live controls
  thumbLg: 64, // recipe row image (w-16)
  thumbMd: 56, // ingredient image (w-14)
  bottomNavIcon: 22,
};
