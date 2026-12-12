import { useState } from 'react';
import { Animated } from 'react-native';

// React Native Web exposes Animated.Value but not the useAnimatedValue hook.
export function useAnimatedValue(initialValue: number) {
  const [value] = useState(() => new Animated.Value(initialValue));
  return value;
}
