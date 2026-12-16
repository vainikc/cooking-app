// "Cook with what I have": live kitchen camera (style of cooking_preparation).
// Show your ingredients or open your fridge, take up to 3 photos, get ideas.
import { CameraView, useCameraPermissions } from 'expo-camera';
import * as ImagePicker from 'expo-image-picker';
import { router } from 'expo-router';
import { useRef, useState } from 'react';
import { Image, Pressable, StyleSheet, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { BackButton, Button, Txt } from '@/components/ds';
import { pantrySession, PantryPhoto } from '@/lib/pantry';
import { alpha, color, radius, shadow, space } from '@/theme';
import { Icon } from '@/theme/Icon';

const MAX = 3;

export default function LiveKitchen() {
  const [perm, requestPerm] = useCameraPermissions();
  const cam = useRef<CameraView>(null);
  const [photos, setPhotos] = useState<PantryPhoto[]>([]);
  const [busy, setBusy] = useState(false);

  async function snap() {
    if (!cam.current || photos.length >= MAX || busy) return;
    setBusy(true);
    try {
      const p = await cam.current.takePictureAsync({
        quality: 0.6,
        skipProcessing: true,
      });
      if (p?.uri) setPhotos((cur) => [...cur, { uri: p.uri }].slice(0, MAX));
    } finally {
      setBusy(false);
    }
  }

  async function pick() {
    const res = await ImagePicker.launchImageLibraryAsync({
      mediaTypes: ['images'],
      allowsMultipleSelection: true,
      selectionLimit: MAX - photos.length,
      quality: 0.6,
    });
    if (!res.canceled)
      setPhotos((cur) =>
        [...cur, ...res.assets.map((a) => ({ uri: a.uri }))].slice(0, MAX)
      );
  }

  function findRecipes() {
    pantrySession.set(photos);
    router.push('/pantry/results');
  }

  const granted = perm?.granted;

  return (
    <View style={styles.root}>
      {granted ? (
        <CameraView ref={cam} style={StyleSheet.absoluteFill} facing="back" />
      ) : (
        <View
          style={[
            StyleSheet.absoluteFill,
            { backgroundColor: color.holoBackdrop },
          ]}
        />
      )}
      <View style={styles.shadeTop} pointerEvents="none" />
      <View style={styles.shadeBottom} pointerEvents="none" />

      <SafeAreaView style={{ flex: 1 }} pointerEvents="box-none">
        <View style={styles.header}>
          <BackButton />
          <View style={styles.statusPill}>
            <View
              style={[
                styles.dot,
                { backgroundColor: granted ? color.holoGlow : color.star },
              ]}
            />
            <Txt v="labelMd" c={color.white}>
              {granted ? 'Live kitchen' : 'Camera needed'}
            </Txt>
          </View>
        </View>

        <View style={{ flex: 1 }} pointerEvents="none" />

        <View style={styles.footer}>
          <View style={[styles.prompt, shadow.md]}>
            <View style={styles.row}>
              <Icon name="graphic_eq" size={18} color={color.tertiary} />
              <Txt v="labelMd" c={color.tertiary}>
                {photos.length
                  ? `${photos.length} of ${MAX} photos`
                  : 'Cook with what I have'}
              </Txt>
            </View>
            <Txt v="headlineMd">
              {granted
                ? 'Show me your ingredients or open your fridge.'
                : 'Allow the camera so I can see your ingredients.'}
            </Txt>
            <Txt v="bodyMd" c={color.textMuted}>
              Take up to {MAX} photos (counter, fridge shelves, pantry) and
              I&apos;ll suggest a few recipes you can make.
            </Txt>
            {photos.length > 0 && (
              <View style={styles.thumbs}>
                {photos.map((p, i) => (
                  <Pressable
                    key={p.uri}
                    onPress={() => setPhotos(photos.filter((_, k) => k !== i))}
                    style={styles.thumbWrap}
                  >
                    <Image source={{ uri: p.uri }} style={styles.thumb} />
                    <View style={styles.thumbX}>
                      <Icon name="close" size={14} color={color.white} />
                    </View>
                  </Pressable>
                ))}
              </View>
            )}
          </View>

          {granted ? (
            <View style={styles.controls}>
              <Pressable
                onPress={pick}
                style={styles.sideBtn}
                accessibilityLabel="Choose photos from library"
              >
                <Icon name="photo_library" size={22} color={color.white} />
              </Pressable>
              <Pressable
                onPress={snap}
                disabled={photos.length >= MAX}
                accessibilityLabel="Take photo"
                style={({ pressed }) => [
                  styles.shutter,
                  (pressed || photos.length >= MAX) && { opacity: 0.6 },
                ]}
              >
                <View style={styles.shutterInner} />
              </Pressable>
              <View style={[styles.sideBtn, { opacity: 0 }]} />
            </View>
          ) : (
            <View style={{ alignItems: 'center' }}>
              <Button
                title="Allow camera"
                style={{ alignSelf: 'center' }}
                icon="photo_camera"
                onPress={requestPerm}
              />
            </View>
          )}
          {/* Only once there's a photo to work from (a greyed-out orange button
              over the camera looked broken). */}
          {photos.length > 0 && (
            <View style={{ alignItems: 'center' }}>
              <Button
                title="Find recipes"
                style={{ alignSelf: 'center' }}
                icon="wand_stars"
                onPress={findRecipes}
              />
            </View>
          )}
        </View>
      </SafeAreaView>
    </View>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: color.holoBackdrop },
  shadeTop: {
    position: 'absolute',
    top: 0,
    left: 0,
    right: 0,
    height: 140,
    backgroundColor: alpha(color.holoBackdrop, 0.35),
  },
  shadeBottom: {
    position: 'absolute',
    bottom: 0,
    left: 0,
    right: 0,
    height: 380,
    backgroundColor: alpha(color.holoBackdrop, 0.35),
  },
  header: {
    paddingHorizontal: space.page,
    paddingTop: space.sm,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  statusPill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: space.sm,
    paddingHorizontal: 14,
    paddingVertical: 8,
    borderRadius: radius.full,
    backgroundColor: alpha(color.holoBackdrop, 0.8),
    borderWidth: 1,
    borderColor: alpha(color.holoMint, 0.4),
  },
  dot: { width: 8, height: 8, borderRadius: 4 },
  footer: {
    paddingHorizontal: space.page,
    paddingBottom: space.sm,
    gap: space.md,
  },
  prompt: {
    backgroundColor: color.card,
    borderRadius: radius.xxl,
    padding: space.xl,
    gap: space.sm,
  },
  row: { flexDirection: 'row', alignItems: 'center', gap: space.sm },
  thumbs: { flexDirection: 'row', gap: space.sm, marginTop: space.xs },
  thumbWrap: { width: 64, height: 64 },
  thumb: { width: 64, height: 64, borderRadius: radius.md },
  thumbX: {
    position: 'absolute',
    top: -6,
    right: -6,
    width: 22,
    height: 22,
    borderRadius: 11,
    backgroundColor: color.primary,
    alignItems: 'center',
    justifyContent: 'center',
  },
  controls: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: space.xl,
  },
  sideBtn: {
    width: 48,
    height: 48,
    borderRadius: 24,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: alpha(color.holoBackdrop, 0.8),
    borderWidth: 1,
    borderColor: alpha(color.white, 0.2),
  },
  shutter: {
    width: 76,
    height: 76,
    borderRadius: 38,
    borderWidth: 4,
    borderColor: color.white,
    alignItems: 'center',
    justifyContent: 'center',
  },
  shutterInner: {
    width: 60,
    height: 60,
    borderRadius: 30,
    backgroundColor: color.white,
  },
});
