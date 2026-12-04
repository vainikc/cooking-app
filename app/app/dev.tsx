// Hidden developer screen (long-press "What are we cooking?" on Home).
// Part 1: cost log. Part 2 adds the diagram review gallery here.
import { useCallback, useState } from 'react';
import {
  RefreshControl,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useFocusEffect } from 'expo-router';

import { BackButton, Card, SectionTitle } from '@/components/ui';
import { getCosts } from '@/lib/api';
import { colors, space, type } from '@/lib/theme';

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

  // Group upload calls by job so each upload shows one total.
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

  return (
    <SafeAreaView style={styles.safe}>
      <ScrollView
        contentContainerStyle={styles.content}
        refreshControl={
          <RefreshControl refreshing={loading} onRefresh={load} />
        }
      >
        <BackButton />
        <Text style={[type.largeTitle, { marginTop: space.sm }]}>
          Developer
        </Text>

        <SectionTitle>Costs (estimated, Google paid prices)</SectionTitle>
        {error && (
          <Text style={[type.callout, { color: colors.danger }]}>{error}</Text>
        )}
        {data && (
          <View style={{ flexDirection: 'row', gap: space.sm }}>
            <Card style={{ flex: 1 }}>
              <Text style={type.footnote}>Uploads ({data.uploads.count})</Text>
              <Text style={type.title}>
                ${data.uploads.total_usd.toFixed(3)}
              </Text>
              <Text style={type.footnote}>
                avg $
                {data.uploads.count
                  ? (data.uploads.total_usd / data.uploads.count).toFixed(4)
                  : '0'}
              </Text>
            </Card>
            <Card style={{ flex: 1 }}>
              <Text style={type.footnote}>
                Cooking sessions ({data.cooks.count})
              </Text>
              <Text style={type.title}>${data.cooks.total_usd.toFixed(3)}</Text>
              <Text style={type.footnote}>
                avg $
                {data.cooks.count
                  ? (data.cooks.total_usd / data.cooks.count).toFixed(4)
                  : '0'}
              </Text>
            </Card>
          </View>
        )}

        {rows.map(([job, j]) => (
          <View key={job} style={styles.row}>
            <View style={{ flex: 1 }}>
              <Text style={type.body}>
                {j.category === 'cook' ? 'Cooking session' : 'Upload'} ·{' '}
                {new Date(j.ts * 1000).toLocaleString()}
              </Text>
              <Text style={type.footnote}>
                {j.calls
                  .map(
                    (c) =>
                      `${c.kind} (${c.model.replace('gemini-', '')}, ${c.input_tokens}→${c.output_tokens} tok)`
                  )
                  .join(' · ')}
              </Text>
            </View>
            <Text style={[type.body, { fontWeight: '600' }]}>
              ${j.total.toFixed(4)}
            </Text>
          </View>
        ))}
      </ScrollView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safe: { flex: 1, backgroundColor: colors.bg },
  content: { padding: space.lg, paddingTop: space.sm, paddingBottom: 60 },
  row: {
    flexDirection: 'row',
    gap: space.md,
    alignItems: 'center',
    paddingVertical: 12,
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: colors.separator,
  },
});
