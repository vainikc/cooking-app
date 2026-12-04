// Compatibility layer: older screens import these. They forward to the design
// system in components/ds so everything looks the same.
import { ReactNode } from 'react';
import { StyleProp, View, ViewStyle } from 'react-native';
import {
  BackButton as DsBack,
  Card as DsCard,
  Tag,
  Txt,
} from '@/components/ds';
import { color, space } from '@/theme';

export function BackButton() {
  return (
    <View style={{ alignSelf: 'flex-start' }}>
      <DsBack />
    </View>
  );
}

export function Badge({ text }: { text: string }) {
  const bad = text === 'failed';
  return (
    <Tag
      label={text}
      bg={bad ? color.errorContainer : color.tertiaryContainer}
      fg={bad ? color.onErrorContainer : color.onTertiaryContainer}
    />
  );
}

export function Card({
  children,
  style,
}: {
  children: ReactNode;
  style?: StyleProp<ViewStyle>;
}) {
  return <DsCard style={style}>{children}</DsCard>;
}

export function SectionTitle({ children }: { children: ReactNode }) {
  return (
    <Txt
      v="headlineMd"
      style={{ marginTop: space.section, marginBottom: space.sm }}
    >
      {children}
    </Txt>
  );
}
