// Small shared UI pieces in the app's style.
import { Ionicons } from '@expo/vector-icons';
import { router } from 'expo-router';
import { ReactNode } from 'react';
import {
  ActivityIndicator,
  Pressable,
  StyleProp,
  StyleSheet,
  Text,
  View,
  ViewStyle,
} from 'react-native';
import { colors, radius, space, type } from '@/lib/theme';

export function PrimaryButton(props: {
  title: string;
  onPress: () => void;
  disabled?: boolean;
  loading?: boolean;
  style?: StyleProp<ViewStyle>;
  variant?: 'accent' | 'plain';
}) {
  const plain = props.variant === 'plain';
  return (
    <Pressable
      onPress={props.onPress}
      disabled={props.disabled || props.loading}
      style={({ pressed }) => [
        styles.button,
        plain ? styles.buttonPlain : styles.buttonAccent,
        (props.disabled || pressed) && { opacity: props.disabled ? 0.4 : 0.85 },
        props.style,
      ]}
    >
      {props.loading ? (
        <ActivityIndicator color={plain ? colors.accent : colors.onAccent} />
      ) : (
        <Text style={[styles.buttonText, plain && { color: colors.accent }]}>
          {props.title}
        </Text>
      )}
    </Pressable>
  );
}

export function BackButton({ label = 'Back' }: { label?: string }) {
  return (
    <Pressable onPress={() => router.back()} hitSlop={12} style={styles.back}>
      <Ionicons name="chevron-back" size={24} color={colors.accent} />
      <Text style={styles.backText}>{label}</Text>
    </Pressable>
  );
}

export function Badge({ text }: { text: string }) {
  return (
    <View style={styles.badge}>
      <Text style={styles.badgeText}>{text}</Text>
    </View>
  );
}

export function Card({
  children,
  style,
}: {
  children: ReactNode;
  style?: StyleProp<ViewStyle>;
}) {
  return <View style={[styles.card, style]}>{children}</View>;
}

export function SectionTitle({ children }: { children: ReactNode }) {
  return <Text style={styles.section}>{children}</Text>;
}

const styles = StyleSheet.create({
  button: {
    height: 56,
    borderRadius: radius.pill,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: space.lg,
  },
  buttonAccent: { backgroundColor: colors.accent },
  buttonPlain: { backgroundColor: colors.accentSoft },
  buttonText: { color: colors.onAccent, fontSize: 18, fontWeight: '600' },
  back: {
    flexDirection: 'row',
    alignItems: 'center',
    marginLeft: -6,
    paddingVertical: space.sm,
  },
  backText: { color: colors.accent, fontSize: 17 },
  badge: {
    backgroundColor: colors.accentSoft,
    borderRadius: radius.pill,
    paddingHorizontal: 8,
    paddingVertical: 2,
    alignSelf: 'flex-start',
  },
  badgeText: { color: colors.accent, fontSize: 12, fontWeight: '600' },
  card: {
    backgroundColor: colors.surface,
    borderRadius: radius.lg,
    padding: space.md,
  },
  section: { ...type.headline, marginTop: space.xl, marginBottom: space.sm },
});
