// Recipe detail + Review screen.
// - Library recipes: read-only, "Start cooking".
// - New uploads (draft) and your saved recipes: editable quantities and steps,
//   "Save" and "Start cooking". Estimated items are clearly marked.
import { Ionicons } from '@expo/vector-icons';
import { router, useLocalSearchParams } from 'expo-router';
import { useEffect, useState } from 'react';
import {
  Alert,
  KeyboardAvoidingView,
  Linking,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import {
  BackButton,
  Badge,
  Card,
  PrimaryButton,
  SectionTitle,
} from '@/components/ui';
import {
  draftStore,
  findRecipe,
  formatQuantity,
  Recipe,
  store,
} from '@/lib/recipes';
import { saveRecipeDiagrams } from '@/lib/diagrams';
import { colors, radius, space, type } from '@/lib/theme';

export default function RecipeScreen() {
  const { id, draft } = useLocalSearchParams<{ id: string; draft?: string }>();
  const [recipe, setRecipe] = useState<Recipe | null>(null);
  const [dirty, setDirty] = useState(draft === '1');
  const [saving, setSaving] = useState(false);
  const isLibrary = recipe?.source.type === 'library';
  const editable = !!recipe && !isLibrary;

  useEffect(() => {
    findRecipe(id).then(setRecipe);
  }, [id]);

  if (!recipe) {
    return <SafeAreaView style={styles.safe} />;
  }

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

  return (
    <SafeAreaView style={styles.safe} edges={['top']}>
      <KeyboardAvoidingView
        behavior={Platform.OS === 'ios' ? 'padding' : undefined}
        style={{ flex: 1 }}
      >
        <ScrollView
          contentContainerStyle={styles.content}
          keyboardShouldPersistTaps="handled"
        >
          <View style={styles.topRow}>
            <BackButton />
            {editable && draft !== '1' && (
              <Pressable onPress={confirmDelete} hitSlop={12}>
                <Ionicons
                  name="trash-outline"
                  size={22}
                  color={colors.secondary}
                />
              </Pressable>
            )}
          </View>

          {draft === '1' && (
            <Text
              style={[
                type.footnote,
                { color: colors.accent, marginTop: space.sm },
              ]}
            >
              REVIEW BEFORE SAVING
            </Text>
          )}
          <Text style={[type.largeTitle, { marginTop: space.xs }]}>
            {recipe.title}
          </Text>
          <Text style={[type.callout, { marginTop: space.xs }]}>
            Serves {recipe.servings} · {recipe.total_time_min} min ·{' '}
            {recipe.difficulty}
          </Text>
          <Pressable
            disabled={!recipe.source.url}
            onPress={() =>
              recipe.source.url && Linking.openURL(recipe.source.url)
            }
          >
            <Text
              style={[
                type.footnote,
                { marginTop: space.xs },
                !!recipe.source.url && { textDecorationLine: 'underline' },
              ]}
            >
              {recipe.source.attribution}
            </Text>
          </Pressable>

          {recipe.warnings.length > 0 && (
            <Card style={styles.warnings}>
              <Text
                style={[
                  type.headline,
                  { fontSize: 16, marginBottom: space.xs },
                ]}
              >
                Please check
              </Text>
              {recipe.warnings.map((w, i) => (
                <Text
                  key={i}
                  style={[type.callout, { color: colors.text, marginTop: 4 }]}
                >
                  • {w.step_id ? `Step ${w.step_id.slice(1)}: ` : ''}
                  {w.message}
                </Text>
              ))}
            </Card>
          )}

          <SectionTitle>Ingredients</SectionTitle>
          {recipe.ingredients.map((ing, i) => (
            <View key={i} style={styles.ingRow}>
              {editable ? (
                <TextInput
                  value={ing.quantity === undefined ? '' : String(ing.quantity)}
                  onChangeText={(t) =>
                    update((r) => {
                      const n = parseFloat(t.replace(',', '.'));
                      r.ingredients[i].quantity =
                        t.trim() === '' || isNaN(n) ? undefined : n;
                      r.ingredients[i].inferred = false; // you confirmed/fixed it
                    })
                  }
                  keyboardType="decimal-pad"
                  placeholder="—"
                  style={styles.qtyInput}
                />
              ) : null}
              <View style={{ flex: 1 }}>
                <Text style={type.body}>
                  {!editable && (
                    <Text style={{ fontWeight: '600' }}>
                      {formatQuantity(ing)}{' '}
                    </Text>
                  )}
                  {editable && ing.unit ? (
                    <Text style={{ color: colors.secondary }}>{ing.unit} </Text>
                  ) : null}
                  {ing.name}
                  {ing.prep_note ? (
                    <Text style={{ color: colors.secondary }}>
                      , {ing.prep_note}
                    </Text>
                  ) : null}
                </Text>
              </View>
              {ing.inferred && <Badge text="estimated" />}
            </View>
          ))}

          {recipe.equipment.length > 0 && (
            <>
              <SectionTitle>Equipment</SectionTitle>
              <Text style={type.body}>
                {recipe.equipment
                  .map((e) => e.name + (e.inferred ? ' (suggested)' : ''))
                  .join(' · ')}
              </Text>
            </>
          )}

          <SectionTitle>Steps</SectionTitle>
          {recipe.steps.map((s, i) => (
            <View key={s.id} style={styles.step}>
              <View style={styles.stepHead}>
                <Text style={styles.stepNum}>{i + 1}</Text>
                {s.duration_min ? (
                  <Text style={type.footnote}>
                    {s.duration_min} min{s.timer_needed ? ' · timer' : ''}
                  </Text>
                ) : null}
                {s.inferred_fields.length > 0 && <Badge text="estimated" />}
              </View>
              {editable ? (
                <TextInput
                  value={s.instruction}
                  onChangeText={(t) =>
                    update((r) => {
                      r.steps[i].instruction = t;
                      r.steps[i].inferred_fields = r.steps[
                        i
                      ].inferred_fields.filter((f) => f !== 'instruction');
                    })
                  }
                  multiline
                  style={styles.stepInput}
                />
              ) : (
                <Text style={type.body}>{s.instruction}</Text>
              )}
              {s.check_moment && (
                <Text style={[type.footnote, { marginTop: 6 }]}>
                  <Text style={{ fontWeight: '600' }}>Check-in: </Text>
                  {s.check_moment.looks_right}
                </Text>
              )}
            </View>
          ))}
          <View style={{ height: 120 }} />
        </ScrollView>

        <View style={styles.bottomBar}>
          {editable && dirty && (
            <PrimaryButton
              title="Save"
              variant="plain"
              onPress={save}
              loading={saving}
              style={{ flex: 1 }}
            />
          )}
          <PrimaryButton
            title="Start cooking"
            onPress={startCooking}
            style={{ flex: 2 }}
          />
        </View>
      </KeyboardAvoidingView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safe: { flex: 1, backgroundColor: colors.bg },
  content: { padding: space.lg, paddingTop: space.sm },
  topRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
  },
  warnings: { marginTop: space.lg, backgroundColor: colors.accentSoft },
  ingRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: space.sm,
    paddingVertical: 10,
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: colors.separator,
  },
  qtyInput: {
    width: 64,
    backgroundColor: colors.surface,
    borderRadius: 10,
    paddingVertical: 6,
    paddingHorizontal: 8,
    fontSize: 17,
    textAlign: 'center',
    color: colors.text,
  },
  step: {
    paddingVertical: space.md,
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: colors.separator,
  },
  stepHead: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: space.sm,
    marginBottom: 6,
  },
  stepNum: {
    fontSize: 15,
    fontWeight: '700',
    color: colors.accent,
    minWidth: 18,
  },
  stepInput: {
    backgroundColor: colors.surface,
    borderRadius: radius.md,
    padding: 12,
    fontSize: 17,
    lineHeight: 24,
    color: colors.text,
  },
  bottomBar: {
    position: 'absolute',
    left: 0,
    right: 0,
    bottom: 0,
    flexDirection: 'row',
    gap: space.sm,
    padding: space.lg,
    paddingBottom: 34,
    backgroundColor: 'rgba(255,255,255,0.96)',
    borderTopWidth: StyleSheet.hairlineWidth,
    borderTopColor: colors.separator,
  },
});
