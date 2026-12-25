/**
 * The game table of each kind of new item. A module that imports nothing of the app's but the clone catalogue (which
 * imports nothing back), so readers below the item view (core/otherModItems.ts, read by validation) can use it without
 * an import cycle; core/itemView.ts re-exports it.
 */

import type { ComponentKind } from './types';
import { cloneRelationship } from './schema/cloneCoverage';

/** The game table of a kind of new item. */
export function kindTable(kind: ComponentKind): string | undefined {
  if (kind === 'tweak') return undefined;
  if (kind === 'technology') return 'Technologies';
  if (kind === 'civilization') return 'Civilizations';
  // A Great Work is written fresh too, based on no game row.
  if (kind === 'greatWork') return 'GreatWorks';
  if (kind === 'religion') return 'Religions';
  // An encyclopedia page is written fresh, copying no row.
  if (kind === 'concept') return 'Concepts';
  if (kind === 'victoryAward') return 'SmallAwards';
  // A leaning of every computer player is written fresh too, as a strategy (aiLeanings.ts).
  if (kind === 'aiLeaning') return 'AIEconomicStrategies';
  // A new flavor: its name only, written fresh.
  if (kind === 'flavor') return 'Flavors';
  return cloneRelationship(kind)?.parentTable;
}

