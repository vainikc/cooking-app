// Hidden developer screen (long-press "What are we cooking?" on Home).
// - Diagrams: review gallery. Plays every diagram: the core library, plus
//   AI-generated ones grouped by recipe with quality-gate pass/fail info.
// - Costs: token usage + estimated cost per upload and cooking session.
import { useFocusEffect } from 'expo-router';
import { useCallback, useState } from 'react';
import {
  Pressable,
  RefreshControl,
  ScrollView,
  StyleSheet,
  Text,
  useWindowDimensions,
  View,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { CORE_DIAGRAMS } from '@shared/library/diagrams';
import type { DiagramSpec } from '@shared/types/diagram';

import { DiagramView } from '@/components/DiagramView';
import { BackButton, Badge, Card, SectionTitle } from '@/components/ui';
import { getCosts } from '@/lib/api';
import { GalleryGroup, loadGalleryGroups } from '@/lib/diagrams';
import { colors, radius, space, type } from '@/lib/theme';

type CostEntry = {
  ts: number;
  job: string;
  category: 'upload' | 'cook';
  kind: string;
  model: string;
  input_tokens: number;
  output_tokens: number;
  cost_usd: number;
};

export default function Dev() {
  const [tab, setTab] = useState<'diagrams' | 'costs'>('diagrams');
  return (
    <SafeAreaView style={styles.safe}>
      <View style={styles.header}>
        <BackButton />
        <Text style={[type.largeTitle, { marginTop: space.sm }]}>
          Developer
        </Text>
        <View style={styles.tabs}>
          {(['diagrams', 'costs'] as const).map((t) => (
            <Pressable
              key={t}
              onPress={() => setTab(t)}
              style={[styles.tab, tab === t && styles.tabOn]}
            >
              <Text
                style={[styles.tabText, tab === t && { color: colors.text }]}
              >
                {t === 'diagrams' ? 'Diagrams' : 'Costs'}
              </Text>
            </Pressable>
          ))}
        </View>
      </View>
      {tab === 'diagrams' ? <Gallery /> : <Costs />}
    </SafeAreaView>
  );
}

// ---- Diagram review gallery --------------------------------------------------
function Gallery() {
  const { width } = useWindowDimensions();
  const [groups, setGroups] = useState<GalleryGroup[]>([]);
  const [selected, setSelected] = useState<DiagramSpec>(CORE_DIAGRAMS[0]);
  const [slow, setSlow] = useState(false);

  useFocusEffect(
    useCallback(() => {
      loadGalleryGroups()
        .then(setGroups)
        .catch(() => setGroups([]));
    }, [])
  );

  const selectedGate = groups
    .flatMap((g) => g.items)
    .find((i) => i.spec?.id === selected.id)?.gate;

  return (
    <ScrollView contentContainerStyle={styles.content}>
      <Card
        style={{
          backgroundColor: '#FFFFFF',
          borderWidth: 1,
          borderColor: colors.separator,
        }}
      >
        <Text style={type.headline}>{selected.title}</Text>
        <Text style={[type.footnote, { marginBottom: space.sm }]}>
          {selected.intent}
        </Text>
        <DiagramView
          key={`${selected.id}-${slow}`}
          spec={selected}
          width={width - space.lg * 2 - space.md * 2}
          speed={slow ? 0.5 : 1}
        />
        <View
          style={{
            flexDirection: 'row',
            justifyContent: 'space-between',
            marginTop: space.sm,
          }}
        >
          <Text style={type.footnote}>
            {selected.id} · {selected.duration_ms / 1000}s loop ·{' '}
            {selected.elements.length} shapes
          </Text>
          <Pressable onPress={() => setSlow(!slow)}>
            <Text style={{ color: colors.accent, fontWeight: '600' }}>
              {slow ? 'Normal speed' : 'Slower'}
            </Text>
          </Pressable>
        </View>
        {selectedGate && <GateInfo gate={selectedGate} />}
      </Card>

      <SectionTitle>Core library (hand-reviewed)</SectionTitle>
      {CORE_DIAGRAMS.map((d) => (
        <Row
          key={d.id}
          title={d.title}
          sub={d.id.replace('core_', '')}
          on={selected.id === d.id}
          onPress={() => setSelected(d)}
          badge="reviewed"
        />
      ))}

      {groups.map((g) => (
        <View key={g.recipeId}>
          <SectionTitle>{g.recipeTitle}</SectionTitle>
          {g.items.map((it, i) => (
            <Row
              key={`${g.recipeId}-${i}`}
              title={it.spec?.title ?? it.gate.target}
              sub={`${it.gate.kind} · ${it.gate.target}`}
              on={!!it.spec && selected.id === it.spec.id}
              onPress={() => it.spec && setSelected(it.spec)}
              badge={
                it.gate.passed
                  ? it.gate.source === 'core'
                    ? 'core'
                    : 'passed'
                  : 'failed'
              }
              failed={!it.gate.passed}
            />
          ))}
        </View>
      ))}
      {groups.length === 0 && (
        <Text style={[type.footnote, { marginTop: space.lg }]}>
          Generated diagrams appear here, grouped by recipe, after you add a
          recipe.
        </Text>
      )}
    </ScrollView>
  );
}

function GateInfo({ gate }: { gate: GalleryGroup['items'][number]['gate'] }) {
  return (
    <View style={{ marginTop: space.sm }}>
      <Text
        style={[
          type.footnote,
          {
            color: gate.passed ? colors.text : colors.danger,
            fontWeight: '600',
          },
        ]}
      >
        Quality gate: {gate.passed ? 'passed' : 'failed'} ({gate.attempts}{' '}
        attempt{gate.attempts === 1 ? '' : 's'})
      </Text>
      {gate.checks.map((c, i) => (
        <Text key={i} style={type.footnote}>
          {c.ok ? 'Pass' : 'Fail'} · {c.name}
          {c.detail ? `: ${c.detail}` : ''}
        </Text>
      ))}
    </View>
  );
}

function Row(props: {
  title: string;
  sub: string;
  on: boolean;
  onPress: () => void;
  badge: string;
  failed?: boolean;
}) {
  return (
    <Pressable
      onPress={props.onPress}
      style={[styles.row, props.on && { backgroundColor: colors.surface }]}
    >
      <View style={{ flex: 1 }}>
        <Text style={[type.body, props.failed && { color: colors.danger }]}>
          {props.title}
        </Text>
        <Text style={type.footnote}>{props.sub}</Text>
      </View>
      <Badge text={props.badge} />
    </Pressable>
  );
}

// ---- Costs ---------------------------------------------------------------------
function Costs() {
  const [data, setData] = useState<{
    entries: CostEntry[];
    uploads: { count: number; total_usd: number };
    cooks: { count: number; total_usd: number };
  } | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);

  const load = useCallback(() => {
    setLoading(true);
    getCosts()
      .then((d) => {
        setData(d);
        setError(null);
      })
      .catch((e) => setError(String(e?.message ?? e)))
      .finally(() => setLoading(false));
  }, []);
  useFocusEffect(load);

  const jobs = new Map<
    string,
    { category: string; total: number; calls: CostEntry[]; ts: number }
  >();
  for (const e of data?.entries ?? []) {
    const j = jobs.get(e.job) ?? {
      category: e.category,
      total: 0,
      calls: [],
      ts: e.ts,
    };
    j.total += e.cost_usd;
    j.calls.push(e);
    jobs.set(e.job, j);
  }
  const rows = [...jobs.entries()].sort((a, b) => b[1].ts - a[1].ts);
  const avg = (c: { count: number; total_usd: number }) =>
    c.count ? (c.total_usd / c.count).toFixed(4) : '0';

  return (
    <ScrollView
      contentContainerStyle={styles.content}
      refreshControl={<RefreshControl refreshing={loading} onRefresh={load} />}
    >
      <Text style={[type.footnote, { marginBottom: space.sm }]}>
        Estimated at Google&apos;s paid prices. Pull down to refresh.
      </Text>
      {error && (
        <Text style={[type.callout, { color: colors.danger }]}>{error}</Text>
      )}
      {data && (
        <View style={{ flexDirection: 'row', gap: space.sm }}>
          <Card style={{ flex: 1 }}>
            <Text style={type.footnote}>Uploads ({data.uploads.count})</Text>
            <Text style={type.title}>${data.uploads.total_usd.toFixed(3)}</Text>
            <Text style={type.footnote}>avg ${avg(data.uploads)}</Text>
          </Card>
          <Card style={{ flex: 1 }}>
            <Text style={type.footnote}>
              Cooking sessions ({data.cooks.count})
            </Text>
            <Text style={type.title}>${data.cooks.total_usd.toFixed(3)}</Text>
            <Text style={type.footnote}>avg ${avg(data.cooks)}</Text>
          </Card>
        </View>
      )}
      {rows.map(([job, j]) => {
        const byKind = new Map<string, number>();
        for (const c of j.calls)
          byKind.set(c.kind, (byKind.get(c.kind) ?? 0) + c.cost_usd);
        return (
          <View key={job} style={styles.row}>
            <View style={{ flex: 1 }}>
              <Text style={type.body}>
                {j.category === 'cook' ? 'Cooking session' : 'Upload'} ·{' '}
                {new Date(j.ts * 1000).toLocaleString()}
              </Text>
              <Text style={type.footnote}>
                {[...byKind.entries()]
                  .map(([k, v]) => `${k.replace('_', ' ')} $${v.toFixed(4)}`)
                  .join(' · ')}
              </Text>
            </View>
            <Text style={[type.body, { fontWeight: '600' }]}>
              ${j.total.toFixed(4)}
            </Text>
          </View>
        );
      })}
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  safe: { flex: 1, backgroundColor: colors.bg },
  header: { paddingHorizontal: space.lg, paddingTop: space.sm },
  content: { padding: space.lg, paddingBottom: 60 },
  tabs: {
    flexDirection: 'row',
    backgroundColor: colors.surface,
    borderRadius: radius.md,
    padding: 3,
    marginTop: space.md,
  },
  tab: { flex: 1, paddingVertical: 8, borderRadius: 11, alignItems: 'center' },
  tabOn: { backgroundColor: '#FFFFFF' },
  tabText: { fontSize: 15, fontWeight: '600', color: colors.secondary },
  row: {
    flexDirection: 'row',
    gap: space.md,
    alignItems: 'center',
    paddingVertical: 12,
    paddingHorizontal: 6,
    borderRadius: 8,
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: colors.separator,
  },
});
