import { Ionicons } from '@expo/vector-icons';
import { router, useFocusEffect } from 'expo-router';
import { useCallback, useState } from 'react';
import { Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { SectionTitle } from '@/components/ui';
import { libraryRecipes, Recipe, store } from '@/lib/recipes';
import { colors, radius, space, type } from '@/lib/theme';

export default function Home() {
  const [mine, setMine] = useState<Recipe[]>([]);

  // Refresh "My recipes" whenever we come back to this screen.
  useFocusEffect(
    useCallback(() => {
      store
        .list()
        .then(setMine)
        .catch(() => setMine([]));
    }, [])
  );

  return (
    <SafeAreaView style={styles.safe} edges={['top']}>
      <ScrollView contentContainerStyle={styles.content}>
        {/* Long-press the title to open the hidden developer gallery. */}
        <Pressable onLongPress={() => router.push('/dev')} delayLongPress={800}>
          <Text style={type.largeTitle}>What are we cooking?</Text>
        </Pressable>

        <Pressable
          onPress={() => router.push('/add')}
          style={({ pressed }) => [styles.add, pressed && { opacity: 0.85 }]}
        >
          <View style={styles.addIcon}>
            <Ionicons name="add" size={26} color={colors.onAccent} />
          </View>
          <View style={{ flex: 1 }}>
            <Text style={styles.addTitle}>Add your own recipe</Text>
            <Text style={styles.addSub}>
              From a link, PDF, photo, video, or text
            </Text>
          </View>
          <Ionicons name="chevron-forward" size={20} color={colors.tertiary} />
        </Pressable>

        {mine.length > 0 && (
          <>
            <SectionTitle>My recipes</SectionTitle>
            {mine.map((r) => (
              <RecipeRow key={r.id} recipe={r} />
            ))}
          </>
        )}

        <SectionTitle>From our kitchen</SectionTitle>
        {libraryRecipes().map((r) => (
          <RecipeRow key={r.id} recipe={r} />
        ))}
      </ScrollView>
    </SafeAreaView>
  );
}

function RecipeRow({ recipe }: { recipe: Recipe }) {
  return (
    <Pressable
      onPress={() => router.push(`/recipe/${recipe.id}`)}
      style={({ pressed }) => [
        styles.row,
        pressed && { backgroundColor: colors.surface },
      ]}
    >
      <View style={{ flex: 1 }}>
        <Text style={styles.rowTitle}>{recipe.title}</Text>
        <Text style={type.footnote}>
          {recipe.total_time_min} min · {recipe.difficulty} · serves{' '}
          {recipe.servings}
        </Text>
      </View>
      <Ionicons name="chevron-forward" size={20} color={colors.tertiary} />
    </Pressable>
  );
}

const styles = StyleSheet.create({
  safe: { flex: 1, backgroundColor: colors.bg },
  content: { padding: space.lg, paddingBottom: 60 },
  add: {
    marginTop: space.lg,
    flexDirection: 'row',
    alignItems: 'center',
    gap: space.md,
    backgroundColor: colors.surface,
    borderRadius: radius.lg,
    padding: space.md,
  },
  addIcon: {
    width: 44,
    height: 44,
    borderRadius: 22,
    backgroundColor: colors.accent,
    alignItems: 'center',
    justifyContent: 'center',
  },
  addTitle: { ...type.headline },
  addSub: { ...type.footnote, marginTop: 2 },
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingVertical: 14,
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: colors.separator,
    borderRadius: 6,
  },
  rowTitle: {
    fontSize: 18,
    fontWeight: '500',
    color: colors.text,
    marginBottom: 2,
  },
});
