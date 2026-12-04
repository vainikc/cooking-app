// Bottom navigation from the Home mockup: Home · Saved · Profile.
import type { ComponentProps } from 'react';
import { Redirect, Tabs } from 'expo-router';
import { Pressable, StyleSheet, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { Txt } from '@/components/ds';
import { useProfile } from '@/lib/profile';
import { color, size, space } from '@/theme';
import { Icon, IconName } from '@/theme/Icon';

const TABS: Record<string, { label: string; icon: IconName }> = {
  index: { label: 'Home', icon: 'home' },
  saved: { label: 'Saved', icon: 'bookmark' },
  profile: { label: 'Profile', icon: 'person' },
};

type TabBarProps = Parameters<
  NonNullable<ComponentProps<typeof Tabs>['tabBar']>
>[0];

function BottomNav(props: TabBarProps) {
  const { state } = props;
  // Newer navigation versions pass navigateToTab; older ones pass navigation.
  const go = (route: { key: string; name: string }) => {
    const p = props as unknown as {
      navigateToTab?: (k: string) => void;
      navigation?: { navigate: (n: string) => void };
    };
    if (p.navigateToTab) p.navigateToTab(route.key);
    else p.navigation?.navigate(route.name);
  };
  const insets = useSafeAreaInsets();
  return (
    <View style={[styles.nav, { paddingBottom: Math.max(insets.bottom, 12) }]}>
      {state.routes.map((route, i) => {
        const tab = TABS[route.name];
        if (!tab) return null;
        const active = state.index === i;
        const tint = active ? color.primary : color.textMuted;
        return (
          <Pressable
            key={route.key}
            accessibilityRole="tab"
            accessibilityState={{ selected: active }}
            onPress={() => !active && go(route)}
            style={styles.item}
          >
            <Icon
              name={tab.icon}
              size={size.bottomNavIcon}
              color={tint}
              filled={active}
            />
            <Txt v="labelSm" c={tint}>
              {tab.label}
            </Txt>
          </Pressable>
        );
      })}
    </View>
  );
}

export default function TabsLayout() {
  const profile = useProfile();
  if (profile && !profile.onboarded) return <Redirect href="/onboarding" />;
  return (
    <Tabs
      screenOptions={{
        headerShown: false,
        sceneStyle: { backgroundColor: color.background },
      }}
      tabBar={(p) => <BottomNav {...p} />}
    >
      <Tabs.Screen name="index" />
      <Tabs.Screen name="saved" />
      <Tabs.Screen name="profile" />
    </Tabs>
  );
}

const styles = StyleSheet.create({
  nav: {
    flexDirection: 'row',
    justifyContent: 'space-around',
    alignItems: 'center',
    paddingHorizontal: space.section,
    paddingTop: 12,
    backgroundColor: color.card,
    borderTopWidth: StyleSheet.hairlineWidth,
    borderTopColor: color.divider,
  },
  item: { alignItems: 'center', gap: 4, minWidth: 64 },
});
