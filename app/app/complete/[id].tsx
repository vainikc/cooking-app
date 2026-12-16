// Cooking complete (Chefwise): light screen, "Nice work.", the dish photo, your
// rating (helps the chef next time), the share card preview, Share + Done.
import { router, useLocalSearchParams } from 'expo-router';
import { ElementRef, useEffect, useRef, useState } from 'react';
import {
  Platform,
  Pressable,
  ScrollView,
  Share,
  StyleSheet,
  View,
} from 'react-native';
import { captureRef } from 'react-native-view-shot';
import { StatusBar } from 'expo-status-bar';
import { SafeAreaView } from 'react-native-safe-area-context';

import { ShareCard } from '@/components/brand/ShareCard';
import {
  Button,
  Card,
  PlaceholderImage,
  TechniqueChip,
  TextField,
  Txt,
} from '@/components/ds';
import { techniqueNames } from '@/lib/catalog';
import { rateLastCook, toggleFavorite, useProfile } from '@/lib/profile';
import { dishPhoto } from '@/lib/dishPhotos';
import { findRecipe, Recipe, store } from '@/lib/recipes';
import { color, radius, space } from '@/theme';
import { Icon } from '@/theme/Icon';

export default function Complete() {
  const { id, min } = useLocalSearchParams<{ id: string; min?: string }>();
  const profile = useProfile();
  const [recipe, setRecipe] = useState<Recipe | null>(null);
  const [saved, setSaved] = useState(false);
  const [rating, setRating] = useState(0);
  const [note, setNote] = useState('');

  useEffect(() => {
    findRecipe(id).then(setRecipe);
    store.get(id).then((r) => setSaved(!!r));
  }, [id]);

  const isLibrary = recipe?.source.type === 'library';
  const inLibrary = isLibrary ? !!profile?.favorites.includes(id) : saved;

  async function rate(n: number) {
    setRating(n);
    await rateLastCook(id, n, note || undefined);
  }

  async function saveToLibrary() {
    if (!recipe) return;
    if (isLibrary) {
      if (!profile?.favorites.includes(id)) await toggleFavorite(id);
    } else {
      await store.save(recipe);
      setSaved(true);
    }
  }

  async function done() {
    if (rating || note) await rateLastCook(id, rating || 0, note || undefined);
    router.dismissTo('/');
  }

  const techniques = recipe ? techniqueNames(recipe) : [];
  const shareRef = useRef<ElementRef<typeof View>>(null);
  const [sharing, setSharing] = useState(false);
  const minutes = min ? Number(min) : undefined;
  const cookNumber = profile?.history.length || undefined;
  const photo = dishPhoto({ id, title: recipe?.title });

  async function share() {
    const title = recipe?.title ?? 'this';
    setSharing(true);
    try {
      if (Platform.OS === 'web' || !shareRef.current) {
        await Share.share({ message: `I just cooked ${title} with Chefwise.` });
        return;
      }
      const uri = await captureRef(shareRef, {
        format: 'jpg',
        quality: 0.92,
        width: 1080,
        height: 1920,
        result: 'tmpfile',
      });
      await Share.share({
        url: uri,
        message: `I just cooked ${title} with Chefwise.`,
      });
    } catch (e) {
      console.warn('share failed', e);
    } finally {
      setSharing(false);
    }
  }

  return (
    <SafeAreaView style={styles.safe}>
      <StatusBar style="dark" />
      <ScrollView
        style={{ flex: 1 }}
        contentContainerStyle={styles.main}
        showsVerticalScrollIndicator={false}
      >
        <View style={{ gap: space.xs }}>
          <Txt v="display" c={color.primary}>
            Nice work.
          </Txt>
          <Txt v="caption" c={color.inkMuted}>
            {[recipe?.title, minutes ? `${minutes} mins` : null]
              .filter(Boolean)
              .join(' · ')}
          </Txt>
        </View>

        <PlaceholderImage
          seed={id}
          photo={photo}
          width="100%"
          height={220}
          rounded={radius.xxl}
        />

        <Card style={styles.rateCard}>
          <Txt v="bodyStrong">
            {rating ? 'Thanks! Saved for next time.' : 'How did it turn out?'}
          </Txt>
          <View
            style={styles.stars}
            accessibilityRole="radiogroup"
            accessibilityLabel="Rate this meal"
          >
            {[1, 2, 3, 4, 5].map((n) => (
              <Pressable
                key={n}
                onPress={() => rate(n)}
                hitSlop={4}
                accessibilityLabel={`${n} star${n > 1 ? 's' : ''}`}
                style={styles.star}
              >
                <Icon
                  name="star"
                  size={28}
                  color={n <= rating ? color.accent : color.border}
                  filled={n <= rating}
                />
              </Pressable>
            ))}
          </View>
          {rating > 0 && (
            <View style={{ alignSelf: 'stretch' }}>
              <TextField
                placeholder="Add a note for next time (optional)"
                value={note}
                onChangeText={setNote}
                onEndEditing={() => rateLastCook(id, rating, note)}
              />
            </View>
          )}
        </Card>

        <View style={{ gap: space.md, alignItems: 'center' }}>
          <Txt
            v="overline"
            c={color.inkMuted}
            style={{ alignSelf: 'flex-start' }}
          >
            Your share card
          </Txt>
          <View style={styles.preview}>
            <ShareCard
              width={216}
              title={recipe?.title ?? ''}
              minutes={minutes}
              cookNumber={cookNumber}
              photo={photo}
              seed={id}
            />
          </View>
        </View>

        {techniques.length > 0 && (
          <View style={{ gap: space.md }}>
            <Txt v="overline" c={color.inkMuted}>
              Techniques practiced
            </Txt>
            <View style={styles.wrap}>
              {techniques.map((t) => (
                <TechniqueChip key={t.name} label={t.name} icon="verified" />
              ))}
            </View>
          </View>
        )}
      </ScrollView>

      {/* Full-size copy, off screen, that becomes the shared image (sharp at 1080x1920). */}
      <View style={styles.offscreen} pointerEvents="none">
        <ShareCard
          ref={shareRef}
          width={360}
          title={recipe?.title ?? ''}
          minutes={minutes}
          cookNumber={cookNumber}
          photo={photo}
          seed={id}
        />
      </View>

      <View style={styles.footer}>
        <Button
          title="Share"
          icon="ios_share"
          full
          loading={sharing}
          onPress={share}
        />
        <Button title="Done" variant="ghost" full onPress={done} />
        {!inLibrary ? (
          <Button
            title="Save to library"
            variant="ghost"
            compact
            style={{ alignSelf: 'center' }}
            onPress={saveToLibrary}
          />
        ) : (
          <View
            style={[styles.row, { justifyContent: 'center', minHeight: 44 }]}
          >
            <Icon name="check_circle" size={18} color={color.primary} filled />
            <Txt v="caption" c={color.primary}>
              In your library
            </Txt>
          </View>
        )}
      </View>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safe: {
    flex: 1,
    backgroundColor: color.bg,
    paddingHorizontal: space.page,
  },
  main: { gap: space.section, paddingTop: space.xl, paddingBottom: space.lg },
  row: { flexDirection: 'row', alignItems: 'center', gap: space.sm },
  rateCard: { gap: space.md, alignItems: 'center' },
  stars: { flexDirection: 'row', gap: space.xs },
  star: {
    width: 44,
    height: 44,
    alignItems: 'center',
    justifyContent: 'center',
  },
  preview: { borderRadius: radius.lg, overflow: 'hidden' },
  offscreen: { position: 'absolute', left: -5000, top: 0 },
  wrap: { flexDirection: 'row', flexWrap: 'wrap', gap: space.sm },
  footer: { gap: space.xs, paddingTop: space.md, paddingBottom: space.sm },
});
