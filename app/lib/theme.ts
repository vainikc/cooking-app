// Compatibility layer: older code imports these names. They now map to the
// ONE design system in app/theme (from the Google Stitch exports).
import { color as c, radius as r, space as s, type as t } from '@/theme';

export const colors = {
  bg: c.background,
  surface: c.tile,
  text: c.text,
  secondary: c.textMuted,
  tertiary: c.outline,
  separator: c.divider,
  accent: c.tertiary,
  accentSoft: c.tertiaryContainer,
  danger: c.error,
  onAccent: c.onPrimary,
};

export const type = {
  largeTitle: { ...t.displayLgMobile, color: c.text },
  title: { ...t.headlineLg, color: c.text },
  headline: { ...t.headlineMd, color: c.text },
  body: { ...t.bodyLg, color: c.text },
  callout: { ...t.bodyMd, color: c.textMuted },
  footnote: { ...t.labelMd, color: c.textMuted },
};

export const space = { xs: s.xs, sm: s.sm, md: s.lg, lg: s.page, xl: s.section + 8 };
export const radius = { md: r.md, lg: r.xl, pill: r.full };
