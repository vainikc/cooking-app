// The Chefwise mark with the yolk gently pulsing (processing / "working on it").
// Honors Reduce Motion: no pulse when it's on.
import { useEffect } from 'react';
import Animated, {
  Easing,
  useAnimatedProps,
  useReducedMotion,
  useSharedValue,
  withRepeat,
  withTiming,
} from 'react-native-reanimated';
import Svg, { Circle, Path, Rect } from 'react-native-svg';

import { BrandVariant, MARK_COLORS } from './ChefwiseMark';

const AnimatedCircle = Animated.createAnimatedComponent(Circle);

export function PulsingMark({
  size = 96,
  variant = 'default',
}: {
  size?: number;
  variant?: BrandVariant;
}) {
  const c = MARK_COLORS[variant];
  const reduce = useReducedMotion();
  const r = useSharedValue(12);
  useEffect(() => {
    if (reduce) {
      r.value = 12;
      return;
    }
    r.value = withRepeat(
      withTiming(15, { duration: 900, easing: Easing.inOut(Easing.ease) }),
      -1,
      true
    );
  }, [reduce, r]);
  const yolk = useAnimatedProps(() => ({ r: r.value }));
  return (
    <Svg
      width={size}
      height={size}
      viewBox="0 0 120 120"
      accessibilityLabel="Working on it"
    >
      <Path
        d="M76 38.1 A34 34 0 1 0 76 81.9"
        fill="none"
        stroke={c.pan}
        strokeWidth={13}
        strokeLinecap="round"
      />
      <Rect x={88} y={54} width={26} height={12} rx={6} fill={c.pan} />
      <AnimatedCircle cx={50} cy={60} fill={c.yolk} animatedProps={yolk} />
    </Svg>
  );
}
