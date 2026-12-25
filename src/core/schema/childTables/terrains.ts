/**
 * The lists of the game's terrains and features: yields
 * on hills and by rivers, and where a feature grows. Only a change to the game
 * edits them (tweak areas 'terrain' and 'feature'; 5CAM makes no new terrain or
 * feature), so `kinds` is empty and tweaks.ts adds 'tweak'. How the game applies
 * each is in docs/reference/game-code/ability-and-improvement-lists.md (CvPlot::calculateNatureYield,
 * CvPlot::canHaveFeature):
 * - a tile's hill and river yields come from its feature when it has one, else
 *   from its terrain: the feature's replace the terrain's, they do not add;
 * - each yield of a tile is at least 0 in the end;
 * - Feature_TerrainBooleans is only a rule for placing features when a map is
 *   made; nothing stops a feature elsewhere.
 */

import { signedNumber } from '../../format';
import type { CitedValue } from '../tableFields/types';
import { TERRAINS, YIELDS } from '../tableFields/choices';
import type { ChildTableSpecPatch } from './types';

const yieldColumns = [
  { column: 'YieldType', label: 'Yield', kind: 'ref' as const, ref: YIELDS },
  { column: 'Yield', label: 'Amount', kind: 'number' as const, required: true },
];

export const CHILD_TABLES: ChildTableSpecPatch[] = [
  {
    table: 'Terrain_HillsYieldChanges',
    add: 'Add a yield',
    parent: 'TerrainType',
    kinds: [],
    key: ['YieldType'],
    role: 'effect',
    label: 'On a hill of this land',
    hint: 'Added to a hill of this land with nothing growing on it. A tile never makes less than 0.\nA forest, jungle or other feature on the hill uses its own hill yields instead. Grassland hills have -2 Food and +2 Production, so every hill in the game makes 0 Food and 2 Production, except snow hills, which make nothing.',
    columns: yieldColumns,
    describe: (row, value) => `${signedNumber(row.Yield)} ${value('YieldType')} on a hill`,
  },
  {
    table: 'Terrain_RiverYieldChanges',
    add: 'Add a yield',
    parent: 'TerrainType',
    kinds: [],
    key: ['YieldType'],
    role: 'effect',
    label: 'By a river',
    hint: 'Added to a tile of this land beside a river with nothing growing on it.\nA forest, jungle or other feature on the tile uses its own river yields instead. No land in the game has any.',
    columns: yieldColumns,
    describe: (row, value) => `${signedNumber(row.Yield)} ${value('YieldType')} by a river`,
  },
  {
    table: 'Feature_HillsYieldChanges',
    add: 'Add a yield',
    parent: 'FeatureType',
    kinds: [],
    key: ['YieldType'],
    role: 'effect',
    label: 'On a hill',
    hint: 'Used instead of the hill’s own yields where this grows on one.\nA forest on a grassland hill takes these, not the grassland’s. No feature in the game has any, so a feature on a hill gets no hill yields at all.',
    columns: yieldColumns,
    describe: (row, value) => `${signedNumber(row.Yield)} ${value('YieldType')} on a hill`,
  },
  {
    table: 'Feature_RiverYieldChanges',
    add: 'Add a yield',
    parent: 'FeatureType',
    kinds: [],
    key: ['YieldType'],
    role: 'effect',
    label: 'By a river',
    hint: 'Used instead of the land’s river yields when this grows on a tile by a river. No feature in the game has any.',
    columns: yieldColumns,
    describe: (row, value) => `${signedNumber(row.Yield)} ${value('YieldType')} by a river`,
  },
  {
    table: 'Feature_TerrainBooleans',
    add: 'Add a terrain',
    parent: 'FeatureType',
    kinds: [],
    key: ['TerrainType'],
    role: 'effect',
    label: 'Land or sea it grows on when a map is made',
    hint: 'A new map places it only on these. Not for natural wonders.\nIt changes nothing on a map already made, and how much the map maker places is up to its own rules. The forest grows on grassland, plains and tundra; ice on coast and ocean. It is not read for the atoll or fallout either: the map places them by rules of their own.',
    columns: [{ column: 'TerrainType', label: 'Land or sea', kind: 'ref', ref: TERRAINS, refTable: 'Terrains' }],
    describe: (_row, value) => `Grows on ${value('TerrainType')} when a map is made`,
  },
];

/** Base values the hints above cite (checked by tests/cited-values.test.ts). */
export const CITED: CitedValue[] = [
  { table: 'Terrain_HillsYieldChanges', type: 'TERRAIN_GRASS', keyColumn: 'TerrainType', column: 'Yield', value: -2, where: { YieldType: 'YIELD_FOOD' } },
  { table: 'Terrain_HillsYieldChanges', type: 'TERRAIN_GRASS', keyColumn: 'TerrainType', column: 'Yield', value: 2, where: { YieldType: 'YIELD_PRODUCTION' } },
  { table: 'Feature_TerrainBooleans', type: 'FEATURE_FOREST', keyColumn: 'FeatureType', column: 'TerrainType', value: 'TERRAIN_PLAINS' },
];
