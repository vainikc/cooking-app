// The share card (rendered to a 1080x1920 image): dish photo on top (~65%),
// then on the warm background: dish name, cook time and cook number, a thin
// divider, and the Chefwise logo with "Cook this with Chefwise". Nothing else.
// Drawn at any `width` (9:16); every size scales with it.
import { ElementRef, forwardRef } from 'react';
import { ImageSourcePropType, View } from 'react-native';

import { PlaceholderImage, Txt } from '@/components/ds';
import { color, font } from '@/theme';
import { ChefwiseLogo } from './ChefwiseLogo';

export const ShareCard = forwardRef<
  ElementRef<typeof View>,
  {
    width: number;
    title: string;
    minutes?: number;
    cookNumber?: number;
    photo?: ImageSourcePropType;
    seed: string;
  }
>(function ShareCard({ width, title, minutes, cookNumber, photo, seed }, ref) {
  const h = Math.round((width * 16) / 9);
  const k = width / 360; // design is 360 wide
  const meta = [
    minutes ? `${minutes} min cook` : null,
    cookNumber ? `Cook #${cookNumber}` : null,
  ]
    .filter(Boolean)
    .join(' · ');
  return (
    <View
      ref={ref}
      collapsable={false}
      style={{
        width,
        height: h,
        backgroundColor: color.bg,
        overflow: 'hidden',
      }}
    >
      <PlaceholderImage
        seed={seed}
        photo={photo}
        width={width}
        height={Math.round(h * 0.65)}
        rounded={0}
      />
      <View
        style={{
          flex: 1,
          paddingHorizontal: 24 * k,
          paddingTop: 20 * k,
          paddingBottom: 22 * k,
          justifyContent: 'space-between',
        }}
      >
        <View style={{ gap: 6 * k }}>
          <Txt
            v="title"
            numberOfLines={2}
            style={{
              fontSize: 26 * k,
              lineHeight: 32 * k,
              letterSpacing: -0.52 * k,
            }}
          >
            {title}
          </Txt>
          {!!meta && (
            <Txt
              v="caption"
              c={color.inkMuted}
              style={{ fontSize: 13 * k, lineHeight: 18 * k }}
            >
              {meta}
            </Txt>
          )}
        </View>
        <View style={{ gap: 14 * k }}>
          <View
            style={{ height: Math.max(1, k), backgroundColor: color.border }}
          />
          <View
            style={{
              flexDirection: 'row',
              alignItems: 'center',
              justifyContent: 'space-between',
            }}
          >
            <ChefwiseLogo size={18 * k} />
            <Txt
              v="bodyStrong"
              style={{
                fontFamily: font.semibold,
                fontSize: 13 * k,
                lineHeight: 18 * k,
              }}
            >
              Cook this with Chefwise
            </Txt>
          </View>
        </View>
      </View>
    </View>
  );
});
