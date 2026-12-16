// THE design system: Chefwise brand (CHEFWISE_UI.md).
// Every screen and component reads from here, so the whole app stays consistent.
import type { TextStyle, ViewStyle } from 'react-native';

// ---- Colors (Chefwise brand, see CHEFWISE_UI.md) -----------------------------
// The brand tokens (bg, surface, ink, ...) are the source of truth. The older
// names below them are kept so existing screens keep working, mapped onto the
// brand palette.
const brand = {
  bg: '#F7F8F4', // app background (warm off-white)
  surface: '#FFFFFF', // cards, sheets
  ink: '#17251B', // main text
  inkMuted: '#4A5A4E', // secondary text, labels (4.5:1 on bg)
  primary: '#1F5C2E', // brand green: headers, selected states, the pan
  accent: '#FF7A2F', // orange: main call to action, the yolk, live indicators
  onAccent: '#17251B', // text/icons ON orange (never white on orange)
  tint: '#E3F1DA', // light green: chips, highlights, selected rows
  border: '#E4E8E0', // hairlines, input borders
  onDark: '#F7F8F4', // text on green or on the camera feed
  onDarkMuted: '#CFE3C8', // secondary text on green
  danger: '#B42318', // errors only
};

export const color = {
  ...brand,
  // surfaces
  background: brand.bg,
  card: brand.surface,
  tile: '#EFF2EB', // quiet neutral tile (stat boxes, pressed rows)
  tileHigh: brand.border,
  dim: '#D5DBD1',
  // text
  text: brand.ink,
  textMuted: brand.inkMuted,
  outline: brand.inkMuted,
  divider: brand.border,
  // roles
  primaryPressed: '#1C542A', // primary darkened ~8%
  onPrimary: brand.onDark,
  accentPressed: '#EB7029', // accent darkened ~8%
  accentInk: '#A9431A', // orange for TEXT on light backgrounds (5:1 on bg)
  secondary: brand.accent, // warm accent (favorite, timer icon, listening)
  secondaryContainer: '#FFE6D6',
  onSecondaryContainer: brand.ink,
  tertiary: brand.primary, // the teacher / AI voice
  tertiaryContainer: brand.tint,
  onTertiaryContainer: brand.primary,
  error: brand.danger,
  onError: '#FFFFFF',
  errorContainer: '#FDE3E0',
  onErrorContainer: '#7A1A12',
  star: brand.accent,
  // ingredient group tags
  tagCarb: '#F3EBDD',
  tagFat: '#FFE6D6',
  tagProtein: brand.tint,
  // live / camera overlays
  holoBackdrop: brand.ink,
  holoMint: brand.onDarkMuted,
  holoGlow: brand.onDarkMuted,
  scrim: 'rgba(0, 0, 0, 0.6)', // caption pill / controls over the camera
  white: '#FFFFFF',
};

/** rgba() helper for the translucent overlay values Stitch uses (e.g. holo-backdrop/80). */
export function alpha(hex: string, a: number): string {
  const n = parseInt(hex.replace('#', ''), 16);
  return `rgba(${(n >> 16) & 255}, ${(n >> 8) & 255}, ${n & 255}, ${a})`;
}

// ---- Fonts: Instrument Sans only -------------------------------------------------
// Custom font families include their weight (iOS ignores fontWeight with custom fonts).
export const font = {
  regular: 'InstrumentSans_400Regular',
  medium: 'InstrumentSans_500Medium',
  semibold: 'InstrumentSans_600SemiBold',
  bold: 'InstrumentSans_700Bold',
  display: 'InstrumentSans_700Bold',
  headline: 'InstrumentSans_600SemiBold',
  mono: 'InstrumentSans_600SemiBold', // timers/numbers: with tabular-nums
};

const em = (size: number, e: number) => +(size * e).toFixed(2);

// ---- Type scale (Chefwise) ---------------------------------------------------------
const display = { fontFamily: font.bold, fontSize: 34, lineHeight: 40, letterSpacing: em(34, -0.02) };
const title = { fontFamily: font.bold, fontSize: 26, lineHeight: 32, letterSpacing: em(26, -0.02) };
const heading = { fontFamily: font.semibold, fontSize: 20, lineHeight: 26, letterSpacing: em(20, -0.01) };
const body = { fontFamily: font.regular, fontSize: 16, lineHeight: 24, letterSpacing: 0 };
const bodyStrong = { fontFamily: font.semibold, fontSize: 16, lineHeight: 24, letterSpacing: 0 };
const caption = { fontFamily: font.medium, fontSize: 13, lineHeight: 18, letterSpacing: 0 };
const overline = {
  fontFamily: font.semibold,
  fontSize: 12,
  lineHeight: 16,
  letterSpacing: em(12, 0.08),
  textTransform: 'uppercase' as const,
};

export const type = {
  // the Chefwise scale
  display,
  title,
  heading,
  body,
  bodyStrong,
  caption,
  overline,
  // older names used across screens, mapped onto the scale
  displayLgMobile: display,
  displayLg: display,
  headlineLg: title,
  headlineMd: heading,
  titleMd: bodyStrong,
  bodyLg: body,
  bodyMd: { fontFamily: font.regular, fontSize: 15, lineHeight: 22, letterSpacing: 0 },
  labelLg: bodyStrong,
  labelMd: caption,
  labelSm: { fontFamily: font.medium, fontSize: 12, lineHeight: 16, letterSpacing: 0 },
  monoTimer: { fontFamily: font.semibold, fontSize: 15, lineHeight: 20, letterSpacing: 0, fontVariant: ['tabular-nums'] },
} satisfies Record<string, TextStyle>;
export type TypeVariant = keyof typeof type;

// ---- Spacing / radius ---------------------------------------------------------------
// 4/8 grid: 4, 8, 12, 16, 24, 32, 40. Screen side padding 20.
export const space = {
  xs: 4,
  sm: 8,
  md: 12,
  lg: 16,
  xl: 20, // card padding
  section: 24,
  xxl: 32,
  xxxl: 40,
  page: 20,
};

export const radius = {
  sm: 8,
  md: 14, // inputs, small tiles
  lg: 16,
  xl: 20, // recipe card images
  xxl: 24, // cards
  appTile: 27, // app-icon-style tiles
  full: 9999, // buttons, chips
};

// ---- Shadows: none on cards (flat white on bg). Only floating controls over the
// camera get a very soft one (shadow.float). sm/md stay as no-ops so old call
// sites don't need touching.
const none = {} as ViewStyle;
export const shadow = {
  sm: none,
  md: none,
  float: { shadowColor: '#000', shadowOpacity: 0.18, shadowRadius: 12, shadowOffset: { width: 0, height: 4 }, elevation: 6 },
  lg: { shadowColor: '#000', shadowOpacity: 0.18, shadowRadius: 12, shadowOffset: { width: 0, height: 4 }, elevation: 6 },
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
  liveControl: 56, // round controls over the camera
  thumbLg: 64, // recipe row image (w-16)
  thumbMd: 56, // ingredient image (w-14)
  bottomNavIcon: 22,
};
