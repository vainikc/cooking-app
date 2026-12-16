// Recipe details (matches design/stitch/recipe_details.html) and the Review
// screen for new uploads (same layout, editable amounts + steps).
import { router, useLocalSearchParams } from 'expo-router';
import { useEffect, useMemo, useState } from 'react';
import {
  Alert,
  KeyboardAvoidingView,
  Linking,
  Modal,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  TextInput,
  View,
} from 'react-native';
import {
  SafeAreaView,
  useSafeAreaInsets,
} from 'react-native-safe-area-context';
import type { DiagramSpec } from '@shared/types/diagram';

import { DiagramCard } from '@/components/DiagramView';
import {
  BackButton,
  Button,
  Card,
  IconButton,
  MetaTile,
  PlaceholderImage,
  StickyFooter,
  Tag,
  TechniqueChip,
  Txt,
} from '@/components/ds';
import { allergenHits, GROUP_TAG, techniqueNames } from '@/lib/catalog';
import { diagramsForRecipe, saveRecipeDiagrams } from '@/lib/diagrams';
import { dishPhoto } from '@/lib/dishPhotos';
import { toggleFavorite, useProfile } from '@/lib/profile';
import {
  draftStore,
  findRecipe,
  formatQuantity,
  Recipe,
  store,
} from '@/lib/recipes';
import { color, radius, shadow, size, space, type } from '@/theme';

export default function RecipeScreen() {
  const { id, draft } = useLocalSearchParams<{ id: string; draft?: string }>();
  const insets = useSafeAreaInsets();
  const profile = useProfile();
  const [recipe, setRecipe] = useState<Recipe | null>(null);
  const [isSaved, setIsSaved] = useState(false);
  const [dirty, setDirty] = useState(draft === '1');
  const [saving, setSaving] = useState(false);
  const [diagrams, setDiagrams] = useState<DiagramSpec[]>([]);
  const [showing, setShowing] = useState<DiagramSpec | null>(null);

  const isDraft = draft === '1';
  const isLibrary = recipe?.source.type === 'library';
  const editable = !!recipe && !isLibrary;
  const favorite = !!profile?.favorites.includes(id);

  useEffect(() => {
    findRecipe(id).then((r) => {
      setRecipe(r);
      if (r) diagramsForRecipe(r).then(setDiagrams);
    });
    store.get(id).then((r) => setIsSaved(!!r));
  }, [id]);

  const techniques = useMemo(
    () => (recipe ? techniqueNames(recipe) : []),
    [recipe]
  );
  const allergens = useMemo(
    () => (recipe && profile ? allergenHits(recipe, profile.allergies) : []),
    [recipe, profile]
  );

  if (!recipe)
    return <SafeAreaView style={{ flex: 1, backgroundColor: color.card }} />;

  function update(fn: (r: Recipe) => void) {
    setRecipe((prev) => {
      if (!prev) return prev;
      const next: Recipe = JSON.parse(JSON.stringify(prev));
      fn(next);
      return next;
    });
    setDirty(true);
  }

  async function save(): Promise<boolean> {
    if (!recipe) return false;
    setSaving(true);
    try {
      await store.save(recipe);
      await saveRecipeDiagrams(recipe.id); // generated diagrams + quality-gate results
      draftStore.remove(recipe.id);
      setDirty(false);
      setIsSaved(true);
      return true;
    } catch (e) {
      Alert.alert("Couldn't save", e instanceof Error ? e.message : String(e));
      return false;
    } finally {
      setSaving(false);
    }
  }

  async function startCooking() {
    if (!recipe) return;
    if (editable && dirty && !(await save())) return;
    router.push(`/cook/${recipe.id}`);
  }

  function confirmDelete() {
    Alert.alert('Delete this recipe?', recipe?.title, [
      { text: 'Cancel', style: 'cancel' },
      {
        text: 'Delete',
        style: 'destructive',
        onPress: async () => {
          await store.remove(id);
          router.back();
        },
      },
    ]);
  }

  function diagramFor(t: { name: string; coreId?: string }) {
    const byCore = t.coreId
      ? diagrams.find((d) => d.id === `core_${t.coreId}`)
      : undefined;
    const ref = recipe?.diagrams.find(
      (d) =>
        d.kind === 'technique' && d.for.toLowerCase() === t.name.toLowerCase()
    );
    return (
      byCore ??
      (ref ? diagrams.find((d) => d.id === ref.diagram_id) : undefined)
    );
  }

  const rightButton = isDraft ? null : isLibrary ? (
    <IconButton
      icon="favorite"
      filled={favorite}
      iconColor={color.secondary}
      label="Save recipe"
      onPress={() => toggleFavorite(id)}
    />
  ) : isSaved ? (
    <IconButton icon="delete" label="Delete recipe" onPress={confirmDelete} />
  ) : null;

  return (
    <View style={{ flex: 1, backgroundColor: color.card }}>
      <KeyboardAvoidingView
        behavior={Platform.OS === 'ios' ? 'padding' : undefined}
        style={{ flex: 1 }}
      >
        <ScrollView
          contentContainerStyle={{ paddingBottom: 140 }}
          keyboardShouldPersistTaps="handled"
          showsVerticalScrollIndicator={false}
        >
          {/* Hero placeholder with floating controls */}
          <View style={styles.hero}>
            <PlaceholderImage
              seed={recipe.id}
              photo={dishPhoto(recipe)}
              width="100%"
              height={320}
              rounded={0}
            />
            <View style={[styles.heroControls, { top: insets.top + space.sm }]}>
              <BackButton />
              {rightButton}
            </View>
          </View>

          <View style={styles.main}>
            {/* Title & description */}
            <View style={{ gap: space.sm }}>
              {isDraft && (
                <Txt v="labelMd" c={color.secondary}>
                  REVIEW BEFORE SAVING
                </Txt>
              )}
              <Txt v="headlineLg">{recipe.title}</Txt>
              {!!recipe.description && (
                <Txt v="bodyMd" c={color.textMuted}>
                  {recipe.description}
                </Txt>
              )}
              {!isLibrary && (
                <Pressable
                  disabled={!recipe.source.url}
                  onPress={() =>
                    recipe.source.url && Linking.openURL(recipe.source.url)
                  }
                >
                  <Txt
                    v="labelMd"
                    c={color.textMuted}
                    style={
                      !!recipe.source.url && { textDecorationLine: 'underline' }
                    }
                  >
                    {recipe.source.attribution}
                  </Txt>
                </Pressable>
              )}
            </View>

            {allergens.length > 0 && (
              <Card
                tone="tile"
                style={{
                  backgroundColor: color.errorContainer,
                  gap: 4,
                  padding: space.lg,
                }}
              >
                <Txt v="titleMd" c={color.onErrorContainer}>
                  Heads up: may contain {allergens.join(', ')}
                </Txt>
                <Txt v="bodyMd" c={color.onErrorContainer}>
                  Based on your allergy settings. Your assistant will suggest
                  swaps while you cook.
                </Txt>
              </Card>
            )}

            {recipe.warnings.length > 0 && (
              <Card
                tone="tile"
                style={{
                  backgroundColor: color.secondaryContainer,
                  gap: 4,
                  padding: space.lg,
                }}
              >
                <Txt v="titleMd" c={color.onSecondaryContainer}>
                  Please check
                </Txt>
                {recipe.warnings.map((w, i) => (
                  <Txt key={i} v="bodyMd" c={color.onSecondaryContainer}>
                    • {w.step_id ? `Step ${w.step_id.slice(1)}: ` : ''}
                    {w.message}
                  </Txt>
                ))}
              </Card>
            )}

            {/* Meta tiles */}
            <View style={styles.tiles}>
              <MetaTile
                icon="schedule"
                label="Cook time"
                value={`${recipe.total_time_min} mins`}
              />
              <MetaTile
                icon="skillet"
                label="Difficulty"
                value={
                  recipe.difficulty.charAt(0).toUpperCase() +
                  recipe.difficulty.slice(1)
                }
              />
              <MetaTile
                icon="restaurant"
                label="Servings"
                value={`${recipe.servings} ${recipe.servings === 1 ? 'person' : 'people'}`}
              />
            </View>

            {/* Techniques */}
            {techniques.length > 0 && (
              <View style={{ gap: space.sm }}>
                <Txt v="titleMd">Techniques you&apos;ll practice</Txt>
                <View style={styles.wrap}>
                  {techniques.map((t) => {
                    const d = diagramFor(t);
                    return (
                      <TechniqueChip
                        key={t.name}
                        label={t.name}
                        onPress={d ? () => setShowing(d) : undefined}
                      />
                    );
                  })}
                </View>
              </View>
            )}

            {/* Ingredients */}
            <View style={{ gap: space.md }}>
              <Txt v="headlineMd">
                Ingredients ({recipe.ingredients.length})
              </Txt>
              {recipe.ingredients.map((ing, i) => {
                const group =
                  GROUP_TAG[ing.group ?? 'other'] ?? GROUP_TAG.other;
                return (
                  <View key={i} style={styles.ingRow}>
                    <PlaceholderImage
                      seed={ing.name}
                      height={size.thumbMd}
                      rounded={radius.md}
                    />
                    <View style={{ flex: 1 }}>
                      <Txt v="titleMd" numberOfLines={2}>
                        {ing.name.charAt(0).toUpperCase() + ing.name.slice(1)}
                      </Txt>
                      {editable ? (
                        <View style={styles.qtyEdit}>
                          <TextInput
                            value={
                              ing.quantity === undefined
                                ? ''
                                : String(ing.quantity)
                            }
                            onChangeText={(t) =>
                              update((r) => {
                                const n = parseFloat(t.replace(',', '.'));
                                r.ingredients[i].quantity =
                                  t.trim() === '' || isNaN(n) ? undefined : n;
                                r.ingredients[i].inferred = false; // you confirmed it
                              })
                            }
                            keyboardType="decimal-pad"
                            placeholder="—"
                            placeholderTextColor={color.textMuted}
                            style={styles.qtyInput}
                          />
                          <Txt
                            v="bodyMd"
                            c={color.textMuted}
                            style={{ flex: 1 }}
                            numberOfLines={1}
                          >
                            {[ing.unit, ing.prep_note]
                              .filter(Boolean)
                              .join(' · ')}
                          </Txt>
                        </View>
                      ) : (
                        <Txt v="bodyMd" c={color.textMuted}>
                          {[formatQuantity(ing), ing.prep_note]
                            .filter(Boolean)
                            .join(' · ')}
                        </Txt>
                      )}
                    </View>
                    {ing.inferred ? (
                      <Tag
                        label="Estimated"
                        bg={color.secondaryContainer}
                        fg={color.onSecondaryContainer}
                      />
                    ) : (
                      <Tag label={group.label} bg={group.bg} />
                    )}
                  </View>
                );
              })}
            </View>

            {/* Steps (extended in the same style) */}
            <View style={{ gap: space.md }}>
              <Txt v="headlineMd">Steps ({recipe.steps.length})</Txt>
              {recipe.steps.map((s, i) => (
                <View key={s.id} style={styles.step}>
                  <View style={styles.stepNum}>
                    <Txt v="labelLg" c={color.onPrimary}>
                      {i + 1}
                    </Txt>
                  </View>
                  <View style={{ flex: 1, gap: space.xs }}>
                    {editable ? (
                      <TextInput
                        value={s.instruction}
                        onChangeText={(t) =>
                          update((r) => {
                            r.steps[i].instruction = t;
                            r.steps[i].inferred_fields = r.steps[
                              i
                            ].inferred_fields.filter(
                              (f) => f !== 'instruction'
                            );
                          })
                        }
                        multiline
                        style={styles.stepInput}
                      />
                    ) : (
                      <Txt v="bodyMd">{s.instruction}</Txt>
                    )}
                    <View style={styles.wrap}>
                      {!!s.duration_min && (
                        <Tag
                          label={`${s.duration_min} min${s.timer_needed ? ' · timer' : ''}`}
                          bg={color.tile}
                        />
                      )}
                      {s.stove_moment.needed && (
                        <Tag label="Stove check" bg={color.tagFat} />
                      )}
                      {s.inferred_fields.length > 0 && (
                        <Tag
                          label="Estimated"
                          bg={color.secondaryContainer}
                          fg={color.onSecondaryContainer}
                        />
                      )}
                    </View>
                    {s.check_moment && (
                      <Txt v="labelMd" c={color.tertiary}>
                        Check-in: {s.check_moment.looks_right}
                      </Txt>
                    )}
                  </View>
                </View>
              ))}
            </View>
          </View>
        </ScrollView>

        <StickyFooter>
          <View style={{ flexDirection: 'row', gap: space.md }}>
            {editable && dirty && (
              <Button
                title="Save"
                variant="secondary"
                onPress={save}
                loading={saving}
                style={{ flex: 1, alignSelf: 'auto' }}
              />
            )}
            <Button
              title="Start cooking together"
              icon="videocam"
              onPress={startCooking}
              style={{ flex: 2, alignSelf: 'auto' }}
            />
          </View>
        </StickyFooter>
      </KeyboardAvoidingView>

      {/* Technique diagram preview */}
      <Modal
        visible={!!showing}
        transparent
        animationType="fade"
        onRequestClose={() => setShowing(null)}
      >
        <Pressable style={styles.modalBg} onPress={() => setShowing(null)}>
          {showing && (
            <DiagramCard
              spec={showing}
              loopsToShow={99}
              onDone={() => setShowing(null)}
            />
          )}
          <Txt
            v="labelMd"
            c={color.white}
            center
            style={{ marginTop: space.md }}
          >
            Tap anywhere to close
          </Txt>
        </Pressable>
      </Modal>
    </View>
  );
}

const styles = StyleSheet.create({
  hero: { backgroundColor: color.tile },
  heroControls: {
    position: 'absolute',
    left: space.xl,
    right: space.xl,
    flexDirection: 'row',
    justifyContent: 'space-between',
  },
  main: {
    paddingHorizontal: space.page,
    paddingTop: space.section,
    gap: space.section,
  },
  tiles: { flexDirection: 'row', gap: space.md },
  wrap: { flexDirection: 'row', flexWrap: 'wrap', gap: space.sm },
  ingRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: space.md,
    padding: space.md,
    borderRadius: radius.xl,
    backgroundColor: color.tile,
  },
  qtyEdit: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: space.sm,
    marginTop: 4,
  },
  qtyInput: {
    ...type.bodyMd,
    minWidth: 56,
    paddingHorizontal: 10,
    paddingVertical: 4,
    borderRadius: radius.sm,
    backgroundColor: color.card,
    color: color.text,
    textAlign: 'center',
  },
  step: {
    flexDirection: 'row',
    gap: space.md,
    padding: space.md,
    borderRadius: radius.xl,
    backgroundColor: color.card,
    ...shadow.sm,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: color.divider,
  },
  stepNum: {
    width: 28,
    height: 28,
    borderRadius: 14,
    backgroundColor: color.primary,
    alignItems: 'center',
    justifyContent: 'center',
  },
  stepInput: {
    ...type.bodyMd,
    color: color.text,
    backgroundColor: color.tile,
    borderRadius: radius.md,
    padding: space.md,
  },
  modalBg: {
    flex: 1,
    backgroundColor: 'rgba(15,30,26,0.75)',
    justifyContent: 'center',
    padding: space.xl,
  },
});
