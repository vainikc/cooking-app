// Clean, minimal, Apple-like: white background, one warm accent, large type.
export const colors = {
  bg: '#FFFFFF',
  surface: '#F5F5F7', // cards, inputs
  text: '#1C1C1E',
  secondary: '#6E6E73',
  tertiary: '#AEAEB2',
  separator: '#E5E5EA',
  accent: '#E8783A', // the one warm accent
  accentSoft: '#FCEBDF', // accent tint for "estimated" badges, selected states
  danger: '#D93025',
  onAccent: '#FFFFFF',
};

export const type = {
  largeTitle: { fontSize: 34, fontWeight: '700' as const, letterSpacing: 0.2, color: colors.text },
  title: { fontSize: 24, fontWeight: '700' as const, color: colors.text },
  headline: { fontSize: 19, fontWeight: '600' as const, color: colors.text },
  body: { fontSize: 17, lineHeight: 24, color: colors.text },
  callout: { fontSize: 16, lineHeight: 22, color: colors.secondary },
  footnote: { fontSize: 13, lineHeight: 18, color: colors.secondary },
};

export const space = { xs: 4, sm: 8, md: 16, lg: 24, xl: 32 };
export const radius = { md: 14, lg: 20, pill: 999 };
