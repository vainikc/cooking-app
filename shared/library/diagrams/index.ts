// The hand-reviewed core diagram library (the quality floor). Recipes that use
// one of these techniques use the core version instead of generating one.
// Used by the app; the server reads the JSON files in this folder directly.
import type { DiagramSpec } from '../../types/diagram';

export const CORE_DIAGRAMS: DiagramSpec[] = [
  require('./claw_grip.json'),
  require('./halve_peel_onion.json'),
  require('./dice_onion.json'),
  require('./mince_garlic.json'),
  require('./slice.json'),
  require('./smash_peel_garlic.json'),
  require('./chop_herbs.json'),
  require('./stir_saute.json'),
  require('./toss_in_pan.json'),
  require('./fold.json'),
  require('./whisk.json'),
  require('./flip.json'),
  require('./sear.json'),
  require('./boil_vs_simmer.json'),
  require('./heat_levels.json'),
];

export function coreDiagram(coreId: string): DiagramSpec | undefined {
  return CORE_DIAGRAMS.find((d) => d.id === `core_${coreId}`);
}
