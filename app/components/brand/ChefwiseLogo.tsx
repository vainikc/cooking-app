// Mark + lowercase "chefwise" wordmark, side by side.
// Wordmark: Instrument Sans SemiBold, letter spacing -3% of the font size,
// gap 0.4x the font size, mark height ~1.6x the font size.
import { Text, View } from 'react-native';

import { color, font } from '@/theme';
import { BrandVariant, ChefwiseMark, MARK_COLORS } from './ChefwiseMark';

export function ChefwiseLogo({
  size = 22,
  variant = 'default',
}: {
  /** wordmark font size */
  size?: number;
  variant?: BrandVariant;
}) {
  const word =
    variant === 'default' ? color.primary : MARK_COLORS[variant].pan;
  return (
    <View
      style={{ flexDirection: 'row', alignItems: 'center', gap: size * 0.4 }}
      accessibilityRole="header"
      accessibilityLabel="Chefwise"
    >
      <ChefwiseMark size={size * 1.6} variant={variant} />
      <Text
        style={{
          fontFamily: font.semibold,
          fontSize: size,
          lineHeight: size * 1.2,
          letterSpacing: -0.03 * size,
          color: word,
        }}
      >
        chefwise
      </Text>
    </View>
  );
}
