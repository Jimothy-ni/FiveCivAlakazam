/**
 * Resource child tables, worded by hand.
 *
 * Every one is copied from the resource it is based on (cloneCoverage.ts), so
 * these patch the generic specs: the tile yields (a yield grid), where it appears (terrains, features, terrains under a feature),
 * the amount on a tile, and the improvement that connects it with its extra
 * yields. Values a hint cites are in tableFields/resources.ts `CITED` and below.
 */

import { signedNumber } from '../../format';
import { WORDS } from '../../vocabulary';
import type { CitedValue } from '../tableFields/types';
import type { ChildTableSpecPatch } from './types';
import { PLACEMENT_READ_BY, PLACEMENT_SHORT, SCATTER_LABEL } from '../resourcePlacement';

/**
 * Improvement_ResourceTypes.DiscoveryRand in words (the resource editor's box beside its improvement uses them too).
 * CvPlot::doImprovement (CvPlot.cpp 440-505) puts the resource on the tile with setResourceType (5659-5720), which never
 * calls changeNumResourceTotal: a copy is counted when its improvement is built (6040-6055), and this one's already is.
 */
export const DISCOVERY_LABEL = 'May turn up under it, not counted as yours: 1 chance in';
export const DISCOVERY_HINT =
  `For each worked tile, every turn. 0: never, as for every resource of the game.\nThe tile must have this improvement and no resource, and the technology that reveals this one must be known. The tile gains the resource’s own yields, but the game does not count the copy for the tile’s owner: no happiness, nothing to trade or to build with. To give players a new resource, use “${SCATTER_LABEL}” instead. A resource only city-states get is never turned up.`;


export const CHILD_TABLES: ChildTableSpecPatch[] = [
  {
    table: 'Resource_YieldChanges',
    add: 'Add a yield',
    label: 'Tile yields',
    hint: 'Yield added to the tile the resource is on, improved or not.\nEach yield you set replaces that one, and 0 takes it away. Wheat: +1 Food. Gold: +2 Gold.',
    present: 'yieldGrid',
    describe: (row, value) => `${Number(row.Yield) >= 0 ? '+' : ''}${row.Yield} ${value('YieldType')} on its tile`,
  },
  {
    table: 'Resource_TerrainBooleans',
    add: 'Add a terrain',
    label: 'Terrains it appears on',
    // Read only by CvPlot::canHaveResource (CvPlot.cpp 1880-1886), which only World Builder's random placement calls.
    hint: `Wheat: Plains. Only for placing at random, as “${SCATTER_LABEL}” does; the random map scripts never read it.\n${PLACEMENT_READ_BY}`,
    columns: [{ column: 'TerrainType', label: 'Terrain' }],
    describe: (_row, value) => `Appears on ${value('TerrainType')}`,
  },
  {
    table: 'Resource_FeatureBooleans',
    add: 'Add a feature',
    label: 'Features it appears in',
    hint: `Bananas: Jungle. Wheat: Flood Plains. ${PLACEMENT_SHORT}`,
    columns: [{ column: 'FeatureType', label: 'Feature' }],
    describe: (_row, value) => `Appears in ${value('FeatureType')}`,
  },
  {
    table: 'Resource_FeatureTerrainBooleans',
    add: 'Add a terrain under a feature',
    label: 'Terrains under those features',
    hint: `Under a feature, it is placed only where the ground is one of these. Bananas: Grassland and Plains.\n${PLACEMENT_SHORT}`,
    columns: [{ column: 'TerrainType', label: 'Terrain' }],
    describe: (_row, value) => `Under a feature, on ${value('TerrainType')}`,
  },
  {
    table: 'Resource_QuantityTypes',
    add: 'Add an amount',
    label: 'Amount per tile',
    // CvMap::getRandomResourceQuantity (CvMap.cpp 1169-1192), called by World Builder's random placement, by an
    // improvement that discovers a resource (CvPlot.cpp 468) and by 5CAM's scatter script; random maps set their own amounts in AssignStartingPlots.lua.
    hint: `One of these amounts, at random, for each tile. At most 4 amounts, each 1 or more.\nIron: 2 or 6. Oil: 5. ${PLACEMENT_SHORT}`,
    // The game stops reading the list at an amount of 0 or less (CvMap.cpp 1179-1186); how many it has room for: settingsRules.ts.
    columns: [{ column: 'Quantity', label: 'Amount', min: 1 }],
    describe: (row) => `${row.Quantity ?? 0} per tile`,
  },
  {
    table: 'Improvement_ResourceTypes',
    add: 'Add an improvement',
    label: 'Improvement that connects it',
    hint: 'Built on the resource, this improvement connects it to your empire, as the Plantation connects Bananas.',
    columns: [
      { column: 'ImprovementType', label: 'Improvement' },
      { column: 'ResourceMakesValid', label: 'The resource makes the tile buildable', kind: 'flag' },
      { column: 'ResourceTrade', label: 'Connects it', kind: 'flag' },
      // CvPlot::doImprovement (CvPlot.cpp 440-469), each turn on a worked tile of the improvement with no
      // resource, once the resource's revealing technology is known; no game row uses it, and its owner is not credited (above).
      {
        column: 'DiscoveryRand',
        label: DISCOVERY_LABEL,
        kind: 'number',
        min: 0,
        hint: DISCOVERY_HINT,
      },
    ],
    // A blank "Connects it" is the game's usual value, Yes.
    describe: (row, value) => ([0, '0', false].includes(row.ResourceTrade as never) ? `${value('ImprovementType')} can be built on it, but does not connect it` : `Connected by ${value('ImprovementType')}`),
    describeUnder: (row, value) => `${value('ImprovementType')}${[0, '0', false].includes(row.ResourceTrade as never) ? ' can be built on it, but does not connect it' : ''}`,
  },
  {
    table: 'Improvement_ResourceType_Yields',
    add: 'Add an extra yield',
    label: 'Extra yields with that improvement',
    hint: 'Added to the tile when the improvement is built on it. Bananas with a Plantation: +2 Food, -1 Production.',
    bulk: {
      kind: 'amounts', target: 'ImprovementType', amount: 'Yield', summary: 'Set a yield for several improvements',
      note: 'This applies only on this resource. Build and connection rules stay the same.',
    },
    columns: [
      { column: 'ImprovementType', label: 'Improvement' },
      { column: 'Yield', label: 'Amount' },
    ],
    describe: (row, value) => `${signedNumber(row.Yield)} ${value('YieldType')} with ${value('ImprovementType')}`,
  },
  {
    // Read by the computer players' Workers (CvBuilderTaskingAI::GetResourceWeight).
    table: 'Resource_Flavors',
    add: 'Add a goal',
    label: WORDS.aiWants,
    hint: 'Higher: their Workers, and your automated ones, sooner improve it.\nThey weigh it for each of their goals. The build the game recommends follows it too.',
  },
];

export const CITED: CitedValue[] = [
  { table: 'Resource_YieldChanges', type: 'RESOURCE_WHEAT', column: 'Yield', value: 1, where: { YieldType: 'YIELD_FOOD' }, hint: 'child:Resource_YieldChanges', shown: 'Wheat: +1 Food' },
  { table: 'Resource_YieldChanges', type: 'RESOURCE_GOLD', column: 'Yield', value: 2, where: { YieldType: 'YIELD_GOLD' }, hint: 'child:Resource_YieldChanges', shown: 'Gold: +2 Gold' },
  { table: 'Resource_TerrainBooleans', type: 'RESOURCE_WHEAT', column: 'TerrainType', value: 'TERRAIN_PLAINS' },
  { table: 'Resource_FeatureBooleans', type: 'RESOURCE_WHEAT', column: 'FeatureType', value: 'FEATURE_FLOOD_PLAINS' },
  { table: 'Resource_FeatureTerrainBooleans', type: 'RESOURCE_BANANA', column: 'TerrainType', value: 'TERRAIN_GRASS' },
  { table: 'Resource_FeatureTerrainBooleans', type: 'RESOURCE_BANANA', column: 'TerrainType', value: 'TERRAIN_PLAINS' },
  { table: 'Resource_QuantityTypes', type: 'RESOURCE_IRON', column: 'Quantity', value: 2, hint: 'child:Resource_QuantityTypes', shown: 'Iron: 2' },
  { table: 'Resource_QuantityTypes', type: 'RESOURCE_IRON', column: 'Quantity', value: 6, hint: 'child:Resource_QuantityTypes', shown: 'or 6' },
  { table: 'Resource_QuantityTypes', type: 'RESOURCE_OIL', column: 'Quantity', value: 5, hint: 'child:Resource_QuantityTypes', shown: 'Oil: 5' },
  { table: 'Improvement_ResourceType_Yields', type: 'RESOURCE_BANANA', column: 'Yield', value: 2, where: { ImprovementType: 'IMPROVEMENT_PLANTATION', YieldType: 'YIELD_FOOD' } },
  { table: 'Improvement_ResourceType_Yields', type: 'RESOURCE_BANANA', column: 'Yield', value: -1, where: { ImprovementType: 'IMPROVEMENT_PLANTATION', YieldType: 'YIELD_PRODUCTION' } },
];
