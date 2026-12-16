import { router } from 'expo-router';
import { createElement, useRef, useState, type ComponentRef } from 'react';
import {
  Image,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import Svg, { Defs, LinearGradient, Rect, Stop } from 'react-native-svg';
import { CORE_DIAGRAMS } from '@shared/library/diagrams';

import { DiagramView } from '@/components/DiagramView';
import { ChefwiseMark } from '@/components/brand/ChefwiseMark';
import { color } from '@/theme';
import { Icon, type IconName } from '@/theme/Icon';

const cameraFeed = require('../public/landing-cook-camera.jpg');
const claw = CORE_DIAGRAMS.find((diagram) => diagram.id === 'core_claw_grip');

// Chefwise brand colors (theme tokens)
const palette = {
  paper: color.bg,
  ink: color.ink,
  muted: color.inkMuted,
  accent: color.accent,
  accentDark: color.accentPressed,
  line: color.border,
  sage: color.primary,
  cream: color.surface,
};
const sans = 'InstrumentSans_400Regular';
const semibold = 'InstrumentSans_600SemiBold';
const serif = 'InstrumentSans_700Bold'; // Instrument Sans only

const steps = [
  ['Pick a recipe', 'Find one here or bring one you already love.'],
  ['Get your food in view', 'Any clear camera angle works.'],
  [
    'Cook together',
    'Ask for help, check your technique, and go at your own pace.',
  ],
];

export default function LandingPreview() {
  const scroll = useRef<ComponentRef<typeof ScrollView>>(null);
  const stepsY = useRef(0);
  const [width, setWidth] = useState(390);
  const headlineSize = Math.max(34, Math.min(50, (width - 48) * 0.135));
  const howItWorks = () =>
    scroll.current?.scrollTo({
      y: Math.max(0, stepsY.current - 18),
      animated: true,
    });
  const openDemo = () => router.push('/preview/prep');

  function path(
    label: string,
    description: string,
    icon: IconName,
    onPress: () => void
  ) {
    return (
      <Pressable
        accessibilityRole="button"
        onPress={onPress}
        style={({ pressed }) => [styles.path, pressed && styles.pressedPath]}
      >
        <View style={styles.pathIcon}>
          <Icon name={icon} size={20} color={palette.sage} />
        </View>
        <View style={styles.pathCopy}>
          <Text style={styles.pathTitle}>{label}</Text>
          <Text style={styles.small}>{description}</Text>
        </View>
        <Icon name="chevron_right" size={21} color={palette.muted} />
      </Pressable>
    );
  }

  return (
    <SafeAreaView edges={['top']} style={styles.safe}>
      <ScrollView
        ref={scroll}
        onLayout={(event) => setWidth(event.nativeEvent.layout.width)}
        contentContainerStyle={styles.page}
        showsVerticalScrollIndicator={false}
      >
        <View style={styles.brand}>
          <ChefwiseMark size={34} />
          <Text style={styles.brandName}>Chefwise</Text>
        </View>

        <View style={styles.hero}>
          <Text style={styles.eyebrow}>LIVE GUIDANCE, AT YOUR PACE</Text>
          <Text
            accessibilityRole="header"
            style={[
              styles.title,
              { fontSize: headlineSize, lineHeight: headlineSize * 1.07 },
            ]}
          >
            Cook with a chef{'\n'}
            <Text style={styles.titleAccent}>by your side.</Text>
          </Text>
          <Text style={styles.lede}>
            Show what you’re making. Get step-by-step help from a chef that can
            see what you’re cooking.
          </Text>
          <View style={styles.actions}>
            <Pressable
              accessibilityRole="button"
              onPress={() => router.push('/discover')}
              style={({ pressed }) => [
                styles.primary,
                pressed && styles.primaryPressed,
              ]}
            >
              <Text style={styles.primaryText}>Start cooking</Text>
              <Icon name="arrow_forward" size={20} color={color.onAccent} />
            </Pressable>
            <Pressable
              accessibilityRole="button"
              onPress={howItWorks}
              style={styles.textButton}
            >
              <Text style={styles.textButtonLabel}>See how it works</Text>
            </Pressable>
          </View>
        </View>

        <Pressable
          accessibilityRole="button"
          accessibilityLabel="Open the cooking call demo"
          onPress={openDemo}
          style={({ pressed }) => [
            styles.camera,
            pressed && styles.cameraPressed,
          ]}
        >
          {Platform.OS === 'web' ? (
            createElement('img', {
              src: '/landing-cook-camera.jpg',
              alt: '',
              style: {
                position: 'absolute',
                inset: 0,
                width: '100%',
                height: '100%',
                objectFit: 'cover',
                objectPosition: 'center 61%',
              },
            })
          ) : (
            <Image
              source={cameraFeed}
              resizeMode="cover"
              style={StyleSheet.absoluteFill}
            />
          )}
          <Svg
            width="100%"
            height="100%"
            style={StyleSheet.absoluteFill}
            preserveAspectRatio="none"
          >
            <Defs>
              <LinearGradient
                id="cameraShade"
                x1="0%"
                y1="0%"
                x2="0%"
                y2="100%"
              >
                <Stop offset="0" stopColor="#20140C" stopOpacity="0.84" />
                <Stop offset="0.36" stopColor="#20140C" stopOpacity="0.08" />
                <Stop offset="0.54" stopColor="#20140C" stopOpacity="0" />
                <Stop offset="1" stopColor="#20140C" stopOpacity="0.82" />
              </LinearGradient>
            </Defs>
            <Rect
              x="0"
              y="0"
              width="100%"
              height="100%"
              fill="url(#cameraShade)"
            />
          </Svg>
          <View style={styles.callTop}>
            <View style={styles.callCopy}>
              <Text style={styles.callTag}>STEP 2 OF 5</Text>
              <Text style={styles.callTitle}>Dice the shallot</Text>
            </View>
            <View style={styles.callStatus}>
              <View style={styles.dot} />
              <Text style={styles.callStatusLabel}>SAMPLE CALL</Text>
            </View>
          </View>

          {!!claw && (
            <View style={styles.inset} pointerEvents="none">
              <Text style={styles.insetLabel}>Claw grip</Text>
              <DiagramView spec={claw} width={82} running={false} />
            </View>
          )}
          <View style={styles.callBottom}>
            <View style={styles.caption}>
              <Icon name="graphic_eq" size={19} color={palette.accentDark} />
              <Text style={styles.captionText}>
                Keep your fingertips tucked in.
              </Text>
            </View>
            <View style={styles.play}>
              <Icon name="play_arrow" filled size={23} color={color.onAccent} />
            </View>
          </View>
        </Pressable>
        <Text style={styles.previewLabel}>TAP TO TRY A SAMPLE COOK</Text>

        <View
          onLayout={(event) => {
            stepsY.current = event.nativeEvent.layout.y;
          }}
          style={styles.section}
        >
          <Text style={styles.eyebrow}>FROM RECIPE TO DINNER</Text>
          <Text accessibilityRole="header" style={styles.sectionTitle}>
            Three simple steps.
          </Text>
          {steps.map(([title, description], i) => (
            <View key={title} style={styles.step}>
              <View style={styles.stepNumber}>
                <Text style={styles.stepNumberText}>0{i + 1}</Text>
              </View>
              <View style={styles.pathCopy}>
                <Text style={styles.pathTitle}>{title}</Text>
                <Text style={styles.small}>{description}</Text>
              </View>
            </View>
          ))}
        </View>

        <View style={styles.section}>
          <Text accessibilityRole="header" style={styles.sectionTitle}>
            What are we cooking?
          </Text>
          {path('Find a recipe', 'Browse the recipe library.', 'search', () =>
            router.push('/search')
          )}
          {path(
            'Import a recipe',
            'Bring a link, a video, or a recipe card.',
            'link',
            () => router.push('/add')
          )}
          {path(
            'Recreate a dish',
            'Start with a photo of the finished dish.',
            'photo_camera',
            () =>
              router.push({ pathname: '/add', params: { mode: 'recreation' } })
          )}
        </View>
        <Text style={styles.previewLabel}>
          COOKING TEACHER · LANDING PREVIEW
        </Text>
      </ScrollView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safe: { flex: 1, backgroundColor: palette.paper },
  page: { paddingHorizontal: 22, paddingTop: 16, paddingBottom: 30 },
  brand: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 9,
    paddingBottom: 15,
    borderBottomWidth: 1,
    borderColor: palette.line,
  },
  brandMark: {
    backgroundColor: palette.accent,
    width: 34,
    height: 34,
    borderRadius: 11,
    alignItems: 'center',
    justifyContent: 'center',
  },
  brandName: {
    fontFamily: semibold,
    fontSize: 17,
    letterSpacing: -0.4,
    color: palette.ink,
  },
  hero: { paddingTop: 28, paddingBottom: 22, gap: 11 },
  eyebrow: {
    fontFamily: semibold,
    color: palette.sage,
    fontSize: 10,
    letterSpacing: 1.8,
  },
  title: { fontFamily: serif, color: palette.ink, letterSpacing: -2 },
  titleAccent: { fontStyle: 'italic', color: palette.accent },
  lede: {
    fontFamily: sans,
    fontSize: 16,
    lineHeight: 23,
    color: palette.muted,
    maxWidth: 334,
  },
  actions: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    alignItems: 'center',
    gap: 8,
    paddingTop: 5,
  },
  primary: {
    flexDirection: 'row',
    gap: 8,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: palette.accent,
    minHeight: 48,
    paddingHorizontal: 17,
    borderRadius: 13,
  },
  primaryPressed: { backgroundColor: palette.accentDark },
  primaryText: { color: color.onAccent, fontFamily: semibold, fontSize: 15 },
  textButton: { minHeight: 46, justifyContent: 'center', paddingHorizontal: 9 },
  textButtonLabel: {
    color: palette.ink,
    fontFamily: semibold,
    fontSize: 14,
    textDecorationLine: 'underline',
  },
  camera: {
    height: 330,
    borderRadius: 23,
    overflow: 'hidden',
    backgroundColor: '#302319',
    borderWidth: 1,
    borderColor: '#5C4633',
    justifyContent: 'space-between',
    padding: 14,
  },
  cameraPressed: { opacity: 0.92 },
  callTop: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'flex-start',
    gap: 9,
  },
  callCopy: { flexShrink: 1, gap: 3 },
  callTag: {
    color: '#F3D3B9',
    fontFamily: semibold,
    fontSize: 10,
    letterSpacing: 1.5,
  },
  callTitle: { color: palette.cream, fontFamily: semibold, fontSize: 20 },
  callStatus: {
    flexDirection: 'row',
    gap: 6,
    alignItems: 'center',
    borderRadius: 12,
    backgroundColor: '#232B23',
    paddingHorizontal: 8,
    paddingVertical: 6,
  },
  dot: { width: 6, height: 6, borderRadius: 3, backgroundColor: '#B9D5AB' },
  callStatusLabel: {
    color: palette.cream,
    fontFamily: semibold,
    fontSize: 8,
    letterSpacing: 0.9,
  },
  inset: {
    position: 'absolute',
    right: 14,
    top: 72,
    borderRadius: 12,
    borderWidth: 1,
    borderColor: '#9BB4A5',
    backgroundColor: '#24352F',
    padding: 8,
  },
  insetLabel: {
    fontFamily: semibold,
    fontSize: 10,
    color: '#E1F4E9',
    marginBottom: 4,
  },
  callBottom: { flexDirection: 'row', gap: 8, alignItems: 'center' },
  caption: {
    flex: 1,
    backgroundColor: '#F7E5D3',
    flexDirection: 'row',
    alignItems: 'center',
    padding: 10,
    gap: 7,
    borderRadius: 13,
  },
  captionText: {
    flexShrink: 1,
    fontFamily: semibold,
    color: palette.ink,
    fontSize: 13,
    lineHeight: 17,
  },
  play: {
    width: 44,
    height: 44,
    borderRadius: 22,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: palette.accent,
  },
  previewLabel: {
    textAlign: 'center',
    color: palette.muted,
    fontFamily: semibold,
    fontSize: 9,
    letterSpacing: 1.6,
    marginTop: 13,
  },
  section: {
    marginTop: 29,
    paddingTop: 20,
    borderTopWidth: 1,
    borderColor: palette.line,
    gap: 9,
  },
  sectionTitle: {
    color: palette.ink,
    fontFamily: serif,
    fontSize: 30,
    lineHeight: 34,
    letterSpacing: -0.9,
    marginBottom: 5,
  },
  step: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    paddingVertical: 6,
  },
  stepNumber: {
    alignItems: 'center',
    justifyContent: 'center',
    borderWidth: 1,
    borderColor: palette.line,
    width: 36,
    height: 36,
    borderRadius: 18,
  },
  stepNumberText: { fontFamily: semibold, fontSize: 11, color: palette.accent },
  path: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    minHeight: 62,
    borderBottomWidth: 1,
    borderColor: palette.line,
    paddingVertical: 7,
  },
  pressedPath: { opacity: 0.65 },
  pathIcon: {
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: '#E8ECDD',
    width: 36,
    height: 36,
    borderRadius: 11,
  },
  pathCopy: { flex: 1, gap: 3 },
  pathTitle: { fontFamily: semibold, fontSize: 16, color: palette.ink },
  small: {
    fontFamily: sans,
    fontSize: 13,
    lineHeight: 18,
    color: palette.muted,
  },
});
