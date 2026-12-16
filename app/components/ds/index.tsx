// Design-system components (from the Google Stitch mockups). Screens build
// ONLY from these + theme tokens, so everything matches.
import { router } from 'expo-router';
import { ReactNode, useEffect } from 'react';
import {
  ActivityIndicator,
  Animated,
  Image,
  ImageSourcePropType,
  ImageStyle,
  Pressable,
  ScrollView,
  StyleProp,
  StyleSheet,
  Text,
  TextInput,
  TextInputProps,
  TextStyle,
  View,
  ViewStyle,
} from 'react-native';
import { useAnimatedValue } from '@/lib/useAnimatedValue';
import { SafeAreaView, Edge } from 'react-native-safe-area-context';
import {
  alpha,
  color,
  font,
  motion,
  radius,
  shadow,
  size,
  space,
  type,
  TypeVariant,
} from '@/theme';
import { Icon, IconName } from '@/theme/Icon';

// ---- Text ---------------------------------------------------------------------
export function Txt({
  v = 'bodyMd',
  c = color.text,
  style,
  children,
  numberOfLines,
  center,
}: {
  v?: TypeVariant;
  c?: string;
  style?: StyleProp<TextStyle>;
  children: ReactNode;
  numberOfLines?: number;
  center?: boolean;
}) {
  return (
    <Text
      style={[type[v], { color: c }, center && { textAlign: 'center' }, style]}
      numberOfLines={numberOfLines}
    >
      {children}
    </Text>
  );
}

// ---- Screen scaffold ------------------------------------------------------------
export function Screen({
  children,
  scroll = true,
  bg = color.background,
  edges = ['top'],
  contentStyle,
  footer,
}: {
  children: ReactNode;
  scroll?: boolean;
  bg?: string;
  edges?: Edge[];
  contentStyle?: StyleProp<ViewStyle>;
  footer?: ReactNode;
}) {
  return (
    <SafeAreaView style={{ flex: 1, backgroundColor: bg }} edges={edges}>
      {scroll ? (
        <ScrollView
          contentContainerStyle={[
            styles.page,
            footer ? { paddingBottom: 120 } : null,
            contentStyle,
          ]}
          keyboardShouldPersistTaps="handled"
          showsVerticalScrollIndicator={false}
        >
          {children}
        </ScrollView>
      ) : (
        <View style={[{ flex: 1 }, contentStyle]}>{children}</View>
      )}
      {footer}
    </SafeAreaView>
  );
}

/** Sticky bottom action bar (white, top divider) as in the Recipe Details mockup. */
export function StickyFooter({ children }: { children: ReactNode }) {
  return <View style={styles.sticky}>{children}</View>;
}

// ---- Buttons --------------------------------------------------------------------
// Chefwise buttons (pill):
//   primary   orange (accent) with ink text, 56 tall: the main call to action
//   secondary brand green with cream text
//   ghost     no background, green text
//   tertiary  light green tint with green text
//   danger    errors / ending things
//   onDark    white pill with ink text, for use over the camera
type ButtonVariant =
  'primary' | 'secondary' | 'ghost' | 'tertiary' | 'danger' | 'onDark';
const BTN: Record<ButtonVariant, { bg: string; pressed: string; fg: string }> =
  {
    primary: {
      bg: color.accent,
      pressed: color.accentPressed,
      fg: color.onAccent,
    },
    secondary: {
      bg: color.primary,
      pressed: color.primaryPressed,
      fg: color.onDark,
    },
    ghost: {
      bg: 'transparent',
      pressed: alpha(color.primary, 0.08),
      fg: color.primary,
    },
    tertiary: { bg: color.tint, pressed: '#D3E7C8', fg: color.primary },
    danger: { bg: color.danger, pressed: '#A51F15', fg: '#FFFFFF' },
    onDark: { bg: '#FFFFFF', pressed: '#EBEBEB', fg: color.ink },
  };
export function Button({
  title,
  onPress,
  icon,
  variant = 'primary',
  full = false,
  compact = false,
  disabled,
  loading,
  style,
  fg: fgOverride,
}: {
  title: string;
  onPress?: () => void;
  icon?: IconName;
  variant?: ButtonVariant;
  full?: boolean;
  compact?: boolean;
  disabled?: boolean;
  loading?: boolean;
  style?: StyleProp<ViewStyle>;
  /** text color override (e.g. a ghost button on green uses onDark) */
  fg?: string;
}) {
  const v = BTN[variant];
  const fg = fgOverride ?? v.fg;
  return (
    <Pressable
      onPress={onPress}
      disabled={disabled || loading}
      accessibilityRole="button"
      style={({ pressed }) => [
        styles.btn,
        compact ? styles.btnCompact : styles.btnRegular,
        { backgroundColor: pressed ? v.pressed : v.bg },
        full && { alignSelf: 'stretch' },
        disabled && { opacity: 0.4 },
        style,
      ]}
    >
      {loading ? (
        <ActivityIndicator color={fg} />
      ) : (
        <>
          {icon && <Icon name={icon} size={20} color={fg} />}
          <Txt v="bodyStrong" c={fg}>
            {title}
          </Txt>
        </>
      )}
    </Pressable>
  );
}

/** 44pt white round icon button (back, add, favorite). */
export function IconButton({
  icon,
  onPress,
  iconColor = color.text,
  filled,
  bg = color.card,
  label,
}: {
  icon: IconName;
  onPress?: () => void;
  iconColor?: string;
  filled?: boolean;
  bg?: string;
  label?: string;
}) {
  return (
    <Pressable
      onPress={onPress}
      accessibilityLabel={label}
      hitSlop={6}
      style={({ pressed }) => [
        styles.iconBtn,
        { backgroundColor: pressed ? color.tile : bg },
      ]}
    >
      <Icon name={icon} size={20} color={iconColor} filled={filled} />
    </Pressable>
  );
}

export function BackButton({ onPress }: { onPress?: () => void }) {
  return (
    <IconButton
      icon="chevron_left"
      onPress={onPress ?? (() => router.back())}
      label="Back"
    />
  );
}

// ---- Chips & pills ------------------------------------------------------------------
export function FilterChip({
  label,
  active,
  onPress,
}: {
  label: string;
  active?: boolean;
  onPress?: () => void;
}) {
  return (
    <Pressable
      onPress={onPress}
      style={({ pressed }) => [
        styles.filterChip,
        {
          backgroundColor: active
            ? color.primary
            : pressed
              ? '#D3E7C8'
              : color.tint,
        },
      ]}
      hitSlop={6}
      accessibilityRole="button"
      accessibilityState={{ selected: !!active }}
    >
      <Txt
        v="caption"
        c={active ? color.onDark : color.primary}
        style={{ fontFamily: font.semibold }}
      >
        {label}
      </Txt>
    </Pressable>
  );
}

/** Green technique chip ("Claw-grip dicing"). */
export function TechniqueChip({
  label,
  icon = 'view_in_ar',
  onPress,
}: {
  label: string;
  icon?: IconName;
  onPress?: () => void;
}) {
  return (
    <Pressable onPress={onPress} disabled={!onPress} style={styles.techChip}>
      <Icon name={icon} size={15} color={color.primary} />
      <Txt v="caption" c={color.primary} style={{ fontFamily: font.semibold }}>
        {label}
      </Txt>
    </Pressable>
  );
}

/** White chip with a green check ("Techniques practiced"). */
export function DoneChip({ label }: { label: string }) {
  return (
    <View style={[styles.doneChip, shadow.sm]}>
      <Icon name="verified" size={16} color={color.tertiary} />
      <Txt v="labelMd">{label}</Txt>
    </View>
  );
}

/** Small tag on ingredient rows ("Base", "Sauce", "Aromatics", "estimated"). */
export function Tag({
  label,
  bg = color.tagCarb,
  fg = color.text,
}: {
  label: string;
  bg?: string;
  fg?: string;
}) {
  return (
    <View style={[styles.tag, { backgroundColor: bg }]}>
      <Txt v="labelSm" c={fg}>
        {label}
      </Txt>
    </View>
  );
}

/** Pill with an icon (e.g. "24 mins · Session complete"). */
export function StatusPill({
  label,
  icon = 'check_circle',
  bg = color.tertiaryContainer,
  fg = color.onTertiaryContainer,
}: {
  label: string;
  icon?: IconName;
  bg?: string;
  fg?: string;
}) {
  return (
    <View style={[styles.statusPill, { backgroundColor: bg }]}>
      <Icon name={icon} size={15} color={fg} filled />
      <Txt v="labelMd" c={fg}>
        {label}
      </Txt>
    </View>
  );
}

// ---- Surfaces ------------------------------------------------------------------------
export function Card({
  children,
  style,
  onPress,
  tone = 'card',
}: {
  children: ReactNode;
  style?: StyleProp<ViewStyle>;
  onPress?: () => void;
  tone?: 'card' | 'tile';
}) {
  const base = [
    styles.card,
    tone === 'tile' ? { backgroundColor: color.tile } : shadow.sm,
    style,
  ];
  if (!onPress) return <View style={base}>{children}</View>;
  return (
    <Pressable
      onPress={onPress}
      style={({ pressed }) => [...base, pressed && { opacity: 0.92 }]}
    >
      {children}
    </Pressable>
  );
}

/** Section header row: "Cook together" ...... "See all". */
export function SectionHeader({
  title,
  action,
  onAction,
  v = 'overline',
}: {
  title: string;
  action?: string;
  onAction?: () => void;
  v?: TypeVariant;
}) {
  return (
    <View style={styles.sectionHeader}>
      <Txt v={v} c={v === 'overline' ? color.inkMuted : color.ink}>
        {title}
      </Txt>
      {action && (
        <Pressable
          onPress={onAction}
          hitSlop={12}
          accessibilityRole="button"
          style={{ minHeight: 32, justifyContent: 'center' }}
        >
          <Txt
            v="caption"
            c={color.primary}
            style={{ fontFamily: font.semibold }}
          >
            {action}
          </Txt>
        </Pressable>
      )}
    </View>
  );
}

/** Meta tile (icon + label + value) from the Recipe Details 3-column grid. */
export function MetaTile({
  icon,
  label,
  value,
}: {
  icon: IconName;
  label: string;
  value: string;
}) {
  return (
    <View style={styles.metaTile}>
      <Icon name={icon} size={20} />
      <View style={{ gap: 2 }}>
        <Txt v="labelMd" c={color.textMuted}>
          {label}
        </Txt>
        <Txt v="titleMd">{value}</Txt>
      </View>
    </View>
  );
}

const PLACEHOLDER_TONES = [
  color.tagCarb,
  color.tagFat,
  color.tagProtein,
  color.tertiaryContainer,
  color.secondaryContainer,
];
const PLACEHOLDER_ICONS: IconName[] = [
  'restaurant',
  'skillet',
  'egg',
  'eco',
  'local_fire_department',
];

function hash(s: string) {
  let h = 0;
  for (let i = 0; i < s.length; i++) h = (h * 31 + s.charCodeAt(i)) | 0;
  return Math.abs(h);
}

/** Clean placeholder that replaces every stock photo: soft tint + one icon. */
export function PlaceholderImage({
  seed,
  width,
  height,
  rounded = radius.md,
  icon,
  style,
  photo,
}: {
  seed: string;
  width?: number | `${number}%`;
  height: number;
  rounded?: number;
  icon?: IconName;
  style?: StyleProp<ViewStyle>;
  /** a dish photo (lib/dishPhotos); without one, a colored tile + icon */
  photo?: ImageSourcePropType;
}) {
  if (photo) {
    return (
      <Image
        source={photo}
        resizeMode="cover"
        style={[
          {
            width: width ?? height,
            height,
            borderRadius: rounded,
            backgroundColor: color.tile,
          },
          style as StyleProp<ImageStyle>,
        ]}
      />
    );
  }
  const h = hash(seed);
  const bg = PLACEHOLDER_TONES[h % PLACEHOLDER_TONES.length];
  const ic = icon ?? PLACEHOLDER_ICONS[h % PLACEHOLDER_ICONS.length];
  return (
    <View
      style={[
        {
          width: width ?? height,
          height,
          borderRadius: rounded,
          backgroundColor: bg,
          alignItems: 'center',
          justifyContent: 'center',
        },
        style,
      ]}
    >
      <Icon
        name={ic}
        size={Math.max(18, Math.min(56, height * 0.32))}
        color={alpha(color.text, 0.32)}
      />
    </View>
  );
}

/** Round icon badge (e.g. mic on "Cook with what I have"). */
export function IconBadge({
  icon,
  bg = color.secondaryContainer,
  fg = color.onSecondaryContainer,
  sizePx = 40,
}: {
  icon: IconName;
  bg?: string;
  fg?: string;
  sizePx?: number;
}) {
  return (
    <View
      style={{
        width: sizePx,
        height: sizePx,
        borderRadius: sizePx / 2,
        backgroundColor: bg,
        alignItems: 'center',
        justifyContent: 'center',
      }}
    >
      <Icon name={icon} size={20} color={fg} />
    </View>
  );
}

export function EmptyState({
  icon,
  title,
  body,
  action,
}: {
  icon: IconName;
  title: string;
  body: string;
  action?: ReactNode;
}) {
  return (
    <View style={styles.empty}>
      <IconBadge icon={icon} bg={color.tile} fg={color.textMuted} sizePx={56} />
      <Txt v="headlineMd" center>
        {title}
      </Txt>
      <Txt v="bodyMd" c={color.textMuted} center>
        {body}
      </Txt>
      {action}
    </View>
  );
}

// ---- Inputs ----------------------------------------------------------------------------
export function SearchBar(
  props: TextInputProps & { onPressIn?: () => void; editable?: boolean }
) {
  return (
    <Pressable
      onPress={props.onPressIn}
      disabled={props.editable !== false}
      style={[styles.search, shadow.sm]}
    >
      <Icon name="search" size={20} color={color.textMuted} />
      <TextInput
        placeholder="Search recipes, ingredients..."
        placeholderTextColor={color.textMuted}
        style={[type.bodyMd, { flex: 1, color: color.text, padding: 0 }]}
        returnKeyType="search"
        {...props}
        pointerEvents={props.editable === false ? 'none' : 'auto'}
      />
    </Pressable>
  );
}

export function TextField({
  label,
  multiline,
  style,
  ...rest
}: TextInputProps & { label?: string }) {
  return (
    <View style={{ gap: space.sm }}>
      {label && (
        <Txt v="labelMd" c={color.textMuted}>
          {label}
        </Txt>
      )}
      <TextInput
        placeholderTextColor={color.textMuted}
        multiline={multiline}
        style={[
          styles.field,
          type.bodyLg,
          multiline && {
            minHeight: 140,
            textAlignVertical: 'top',
            paddingTop: 14,
          },
          style,
        ]}
        {...rest}
      />
    </View>
  );
}

// ---- List row (recipe card from Home) ------------------------------------------------------
export function RecipeRow({
  title,
  seed,
  meta,
  onPress,
  right,
  photo,
}: {
  title: string;
  seed: string;
  photo?: ImageSourcePropType;
  meta: ReactNode;
  onPress?: () => void;
  right?: ReactNode;
}) {
  return (
    <Pressable
      onPress={onPress}
      style={({ pressed }) => [
        styles.recipeRow,
        shadow.sm,
        pressed && { backgroundColor: color.tile },
      ]}
    >
      <PlaceholderImage
        seed={seed}
        photo={photo}
        width={size.thumbLg + 16}
        height={size.thumbLg + 16}
        rounded={radius.md}
      />
      <View style={{ flex: 1, gap: space.xs }}>
        <Txt v="titleMd" numberOfLines={2}>
          {title}
        </Txt>
        <View style={styles.metaRow}>{meta}</View>
      </View>
      {right ?? <Icon name="chevron_right" size={20} color={color.textMuted} />}
    </Pressable>
  );
}

export function MetaItem({
  icon,
  text,
  iconColor = color.textMuted,
  filled,
}: {
  icon: IconName;
  text: string;
  iconColor?: string;
  filled?: boolean;
}) {
  return (
    <View style={{ flexDirection: 'row', alignItems: 'center', gap: 4 }}>
      <Icon name={icon} size={15} color={iconColor} filled={filled} />
      <Txt v="labelMd" c={color.textMuted}>
        {text}
      </Txt>
    </View>
  );
}

export const Dot = () => (
  <Txt v="labelMd" c={color.textMuted}>
    •
  </Txt>
);

// ---- Steps -------------------------------------------------------------------------------
/** Numbered step: number in a 28px tint circle, step text in body. */
export function StepRow({
  n,
  text,
  children,
}: {
  n: number;
  text?: string;
  children?: ReactNode;
}) {
  return (
    <View style={styles.stepRow}>
      <View style={styles.stepNum}>
        <Txt
          v="caption"
          c={color.primary}
          style={{ fontFamily: font.semibold }}
        >
          {n}
        </Txt>
      </View>
      <View style={{ flex: 1, gap: space.sm }}>
        {text ? <Txt v="body">{text}</Txt> : null}
        {children}
      </View>
    </View>
  );
}

// ---- Live / holographic overlays (cooking screen) ----------------------------------------
export function HoloPanel({
  children,
  style,
}: {
  children: ReactNode;
  style?: StyleProp<ViewStyle>;
}) {
  return <View style={[styles.holo, style]}>{children}</View>;
}

export function TimerChip({
  label,
  time,
  done,
  urgent,
}: {
  label?: string;
  time: string;
  done?: boolean;
  /** under 10 seconds left: turns orange */
  urgent?: boolean;
}) {
  return (
    <View
      style={[
        styles.timerChip,
        shadow.float,
        (urgent || done) && { backgroundColor: color.accent },
      ]}
    >
      <Icon
        name="timer"
        size={16}
        color={urgent || done ? color.onAccent : color.accent}
      />
      {label ? (
        <Txt v="labelMd" c={color.textMuted}>
          {label}
        </Txt>
      ) : null}
      <Txt v="monoTimer">{time}</Txt>
    </View>
  );
}

/** "Listening…" while you talk, "Got it, thinking…" (pulsing) until the chef answers. */
export function HeardPill({ state }: { state: 'listening' | 'thinking' }) {
  const pulse = useAnimatedValue(1);
  useEffect(() => {
    if (state !== 'thinking') return;
    const loop = Animated.loop(
      Animated.sequence([
        Animated.timing(pulse, {
          toValue: 0.45,
          duration: 550,
          useNativeDriver: true,
        }),
        Animated.timing(pulse, {
          toValue: 1,
          duration: 550,
          useNativeDriver: true,
        }),
      ])
    );
    loop.start();
    return () => {
      loop.stop();
      pulse.setValue(1);
    };
  }, [state, pulse]);
  return (
    <Animated.View
      style={[styles.heard, shadow.sm, { opacity: pulse }]}
      accessibilityLiveRegion="polite"
    >
      <Icon
        name={state === 'listening' ? 'mic' : 'graphic_eq'}
        size={16}
        color={color.holoGlow}
      />
      <Txt v="labelMd" c={color.white}>
        {state === 'listening' ? 'Listening…' : 'Got it, thinking…'}
      </Txt>
    </Animated.View>
  );
}

export function CaptionCard({ text }: { text: string }) {
  return (
    <View style={styles.caption}>
      <View style={{ marginTop: 3 }}>
        <Icon name="graphic_eq" size={18} color={color.accent} />
      </View>
      <Txt v="body" c={color.onDark} style={{ flex: 1 }} numberOfLines={3}>
        {text}
      </Txt>
    </View>
  );
}

export function LiveControl({
  icon,
  onPress,
  active,
  label,
}: {
  icon: IconName;
  onPress?: () => void;
  active?: boolean;
  label: string;
}) {
  return (
    <Pressable
      onPress={onPress}
      accessibilityLabel={label}
      style={({ pressed }) => [
        styles.liveCtl,
        active && { backgroundColor: color.white },
        pressed && { opacity: 0.8 },
      ]}
    >
      <Icon name={icon} size={24} color={active ? color.ink : color.onDark} />
    </Pressable>
  );
}

/** Fades children in on mount (Stitch "surface-enter" timing). */
export function FadeIn({
  children,
  style,
}: {
  children: ReactNode;
  style?: StyleProp<ViewStyle>;
}) {
  const o = useAnimatedValue(0);
  useEffect(() => {
    Animated.timing(o, {
      toValue: 1,
      duration: motion.surfaceEnter,
      useNativeDriver: true,
    }).start();
  }, [o]);
  return (
    <Animated.View style={[{ opacity: o }, style]}>{children}</Animated.View>
  );
}

const styles = StyleSheet.create({
  page: {
    paddingHorizontal: space.page,
    paddingTop: space.section,
    paddingBottom: 96,
    gap: space.section,
  },
  sticky: {
    position: 'absolute',
    left: 0,
    right: 0,
    bottom: 0,
    paddingHorizontal: space.page,
    paddingTop: space.lg,
    paddingBottom: 34,
    backgroundColor: color.card,
    borderTopWidth: StyleSheet.hairlineWidth,
    borderTopColor: color.divider,
    gap: space.md,
  },
  btn: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: space.sm,
    borderRadius: radius.full,
    alignSelf: 'flex-start',
  },
  btnRegular: { paddingHorizontal: 28, minHeight: 56 },
  btnCompact: { paddingHorizontal: 20, minHeight: 44 },
  btnSecondary: {
    backgroundColor: color.card,
    borderWidth: 1,
    borderColor: color.divider,
  },
  iconBtn: {
    width: size.iconButton,
    height: size.iconButton,
    borderRadius: size.iconButton / 2,
    alignItems: 'center',
    justifyContent: 'center',
    ...shadow.sm,
  },
  filterChip: {
    height: 32,
    paddingHorizontal: 16,
    justifyContent: 'center',
    borderRadius: radius.full,
  },
  techChip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    height: 32,
    paddingHorizontal: 12,
    borderRadius: radius.full,
    backgroundColor: color.tertiaryContainer,
  },
  doneChip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    paddingHorizontal: 14,
    paddingVertical: 8,
    borderRadius: radius.full,
    backgroundColor: color.card,
    borderWidth: 1,
    borderColor: color.border,
  },
  tag: { paddingHorizontal: 10, paddingVertical: 4, borderRadius: radius.full },
  statusPill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: space.xs,
    alignSelf: 'flex-start',
    paddingHorizontal: 12,
    paddingVertical: 4,
    borderRadius: radius.full,
  },
  card: {
    backgroundColor: color.card,
    borderRadius: radius.xxl,
    padding: space.xl,
  },
  stepRow: { flexDirection: 'row', alignItems: 'flex-start', gap: space.md },
  stepNum: {
    width: 28,
    height: 28,
    borderRadius: 14,
    marginTop: -2,
    backgroundColor: color.tint,
    alignItems: 'center',
    justifyContent: 'center',
  },
  sectionHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  metaTile: {
    flex: 1,
    backgroundColor: color.card,
    borderRadius: radius.md,
    padding: space.md,
    gap: space.md,
    justifyContent: 'space-between',
  },
  empty: {
    alignItems: 'center',
    gap: space.md,
    paddingVertical: 40,
    paddingHorizontal: space.xl,
  },
  search: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: space.sm,
    paddingHorizontal: 16,
    minHeight: 48,
    borderRadius: radius.full,
    backgroundColor: color.card,
    borderWidth: 1,
    borderColor: color.border,
  },
  field: {
    backgroundColor: color.card,
    borderRadius: radius.md,
    minHeight: 48,
    paddingHorizontal: 16,
    paddingVertical: 12,
    color: color.text,
    borderWidth: 1,
    borderColor: color.divider,
  },
  recipeRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: space.md,
    padding: space.md,
    borderRadius: radius.xl,
    backgroundColor: color.card,
  },
  metaRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: space.sm,
    flexWrap: 'wrap',
  },
  holo: {
    backgroundColor: alpha(color.holoBackdrop, 0.8),
    borderWidth: 1,
    borderColor: alpha(color.white, 0.15),
    borderRadius: radius.xl,
  },
  timerChip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: space.xs,
    paddingHorizontal: 14,
    paddingVertical: 8,
    borderRadius: radius.full,
    backgroundColor: color.card,
  },
  heard: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    alignSelf: 'flex-start',
    paddingHorizontal: 12,
    paddingVertical: 6,
    borderRadius: radius.full,
    backgroundColor: alpha(color.holoBackdrop, 0.85),
    borderWidth: 1,
    borderColor: alpha(color.holoMint, 0.6),
  },
  caption: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: space.sm,
    paddingHorizontal: 16,
    paddingVertical: 12,
    borderRadius: radius.xxl,
    backgroundColor: color.scrim,
  },
  liveCtl: {
    width: size.liveControl,
    height: size.liveControl,
    borderRadius: size.liveControl / 2,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: color.scrim,
    ...shadow.float,
  },
});
