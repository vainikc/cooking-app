// One icon component for the whole app: Material Symbols Outlined (the Stitch
// mockups' icon set), drawn as SVG. `filled` = the FILL 1 variant.
import Svg, { Path } from 'react-native-svg';
import { ICON_PATHS, IconName } from './icons.generated';
import { color as palette } from './index';

export type { IconName };

export function Icon({
  name,
  size = 20,
  color = palette.text,
  filled = false,
}: {
  name: IconName;
  size?: number;
  color?: string;
  filled?: boolean;
}) {
  const paths = ICON_PATHS[name] as readonly string[];
  const d = filled && paths.length > 1 ? paths[1] : paths[0];
  return (
    <Svg width={size} height={size} viewBox="0 -960 960 960">
      <Path d={d} fill={color} />
    </Svg>
  );
}
