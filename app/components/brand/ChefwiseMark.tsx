// The Chefwise mark: a pan seen from above that doubles as a "C", with an
// orange yolk in the middle (the yolk is also the camera lens). viewBox 0 0 120 120.
import Svg, { Circle, Path, Rect } from 'react-native-svg';

import { color } from '@/theme';

export type BrandVariant = 'default' | 'onDark' | 'onOrange';

/** Pan + handle share one color; only the yolk differs. */
export const MARK_COLORS: Record<BrandVariant, { pan: string; yolk: string }> =
  {
    default: { pan: color.primary, yolk: color.accent },
    onDark: { pan: color.onDark, yolk: color.accent },
    onOrange: { pan: color.ink, yolk: color.onDark },
  };

export function ChefwiseMark({
  size = 48,
  variant = 'default',
  yolkScale = 1,
}: {
  size?: number;
  variant?: BrandVariant;
  /** for the processing pulse: 1 = normal */
  yolkScale?: number;
}) {
  const c = MARK_COLORS[variant];
  return (
    <Svg
      width={size}
      height={size}
      viewBox="0 0 120 120"
      accessibilityLabel="Chefwise"
    >
      <Path
        d="M76 38.1 A34 34 0 1 0 76 81.9"
        fill="none"
        stroke={c.pan}
        strokeWidth={13}
        strokeLinecap="round"
      />
      <Rect x={88} y={54} width={26} height={12} rx={6} fill={c.pan} />
      <Circle cx={50} cy={60} r={12 * yolkScale} fill={c.yolk} />
    </Svg>
  );
}
