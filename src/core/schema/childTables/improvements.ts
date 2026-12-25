/**
 * Improvement child tables, worded by hand.
 *
 * The improvement clone copies no child table (cloneCoverage.ts), so these are
 * whole specs of tables an improvement writes fresh, by ImprovementType: the
 * yields by where it is (river, hills, coast, mountains or your city next to
 * it, a route on it), the fresh-water yields a technology adds, the tile
 * yields it needs to be built, what computer players want of it, and the
 * rarely used yields per era and improvement it is built over. A change to a
 * game improvement edits the same lists (tweaks.ts TWEAK_CHILD_TABLES).
 * Improvement_ResourceType_Yields is the resource's copied table (parent
 * ResourceType), so the improvement edits it through its own part
 * `ext.resourceYields` instead. Values a hint cites are in tableFields/improvements.ts
 * `CITED` and below.
 */

import { signedNumber } from '../../format';
import type { CitedValue } from '../tableFields/types';
import { FLAVORS, BUILT_OVER_IMPROVEMENTS, ROUTES, TECHS, YIELDS } from '../tableFields/choices';
import { WORDS } from '../../vocabulary';
import type { ChildTableSpecPatch, NeededContext } from './types';
import { isYes } from '../../yes';

const yieldColumns = [
  { column: 'YieldType', label: 'Yield', kind: 'ref' as const, ref: YIELDS },
  { column: 'Yield', label: 'Amount', kind: 'number' as const },
];
const techYieldColumns = [{ column: 'TechType', label: 'Technology', kind: 'ref' as const, ref: TECHS, refTable: 'Technologies' }, ...yieldColumns];


/** A route in a sentence: the game's in lower case ("a road"), a mod's own by its name, "route" when none is chosen. */
function routeWords(type: unknown, value: (column: string) => string): string {
  if (!type) return 'route';
  return (ROUTES.options ?? []).some((o) => o.value === type) ? value('RouteType').toLowerCase() : value('RouteType');
}

/**
 * "Built over an existing improvement" with no improvement named: the game
 * (CvPlot::canHaveImprovement, docs/reference/game-code/ability-and-improvement-lists.md)
 * then needs another of its rules to allow the tile (its terrains, features,
 * hills, fresh water or river). With one, it goes over whatever improvement
 * stands on such a tile; with none, it can never be built.
 */
function builtOverWhy(item: NeededContext): string {
  // What it ends with, a new improvement (its lists since format 8) or a change to a game one.
  const tiles = item.endRows('Improvement_ValidTerrains').length + item.endRows('Improvement_ValidFeatures').length;
  const on = (column: string) => isYes(item.value(column));
  const allowed = tiles > 0 || on('HillsMakesValid') || on('FreshWaterMakesValid') || on('RiverSideMakesValid');
  return allowed
    ? '“Built over an existing improvement” is Yes but no improvement is named here, so it replaces whatever improvement stands on a tile its other rules allow. Name the improvement it goes over.'
    : '“Built over an existing improvement” is Yes, but no improvement is named here and nothing else in its rules allows a tile, so it can never be built. Name the improvement it goes over.';
}

export const CHILD_TABLES: ChildTableSpecPatch[] = [
  // Yields by where the improvement is. How the game applies each list is in
  // docs/reference/game-code/ability-and-improvement-lists.md (CvPlot::calculateImprovementYieldChange, canHaveImprovement).
  // Improvement_FreshWaterYields is left out on purpose: the game reads it but never adds it to a tile's yield.
  {
    table: 'Improvement_RiverSideYields',
    add: 'Add a yield next to a river',
    parent: 'ImprovementType',
    kinds: ['improvement'],
    key: ['YieldType'],
    columns: yieldColumns,
    label: 'Next to a river',
    hint: 'Extra yields when a river runs along an edge of the tile. A lake or oasis does not count.',
    role: 'effect',
    describe: (row, value) => `${signedNumber(row.Yield)} ${value('YieldType')} next to a river`,
  },
  {
    table: 'Improvement_HillsYields',
    add: 'Add a yield on hills',
    parent: 'ImprovementType',
    kinds: ['improvement'],
    key: ['YieldType'],
    columns: yieldColumns,
    label: 'On hills',
    hint: 'Extra yields when the tile is a hill. Mountains are not hills.',
    role: 'effect',
    describe: (row, value) => `${signedNumber(row.Yield)} ${value('YieldType')} on hills`,
  },
  {
    table: 'Improvement_CoastalLandYields',
    add: 'Add a yield by the sea',
    parent: 'ImprovementType',
    kinds: ['improvement'],
    key: ['YieldType'],
    columns: yieldColumns,
    label: 'On land by the sea',
    hint: 'Extra yields when the tile touches the sea.\nA lake (water of fewer than 10 tiles) does not count. No game improvement uses it.',
    role: 'effect',
    describe: (row, value) => `${signedNumber(row.Yield)} ${value('YieldType')} by the sea`,
  },
  {
    table: 'Improvement_AdjacentCityYields',
    add: 'Add a yield next to your city',
    parent: 'ImprovementType',
    kinds: ['improvement'],
    key: ['YieldType'],
    columns: [{ column: 'YieldType', label: 'Yield', kind: 'ref', ref: YIELDS }, { column: 'Yield', label: 'Amount', kind: 'number', required: true, min: 1 }],
    label: 'Next to your own city',
    hint: 'Extra yields for each of your cities next to the tile, so two give twice as much. Another player’s do not count.',
    role: 'effect',
    describe: (row, value) => `${signedNumber(row.Yield)} ${value('YieldType')} for each of your cities next to it`,
  },
  {
    table: 'Improvement_RouteYieldChanges',
    add: 'Add a yield with a road or railroad',
    parent: 'ImprovementType',
    kinds: ['improvement'],
    key: ['RouteType', 'YieldType'],
    columns: [
      { column: 'RouteType', label: 'Road or railroad', kind: 'ref', ref: ROUTES, refTable: 'Routes' },
      { column: 'YieldType', label: 'Yield', kind: 'ref', ref: YIELDS },
      { column: 'Yield', label: 'Amount', kind: 'number', required: true },
    ],
    label: 'With a road or railroad on the tile',
    hint: 'Extra yields while that route runs over the tile.\nA road entry stops when the road becomes a railroad, so add one for each.',
    role: 'effect',
    describe: (row, value) => `${signedNumber(row.Yield)} ${value('YieldType')} with a ${routeWords(row.RouteType, value)} on the tile`,
  },
  {
    table: 'Improvement_PrereqNatureYields',
    add: 'Add a yield the tile must make',
    parent: 'ImprovementType',
    kinds: ['improvement'],
    key: ['YieldType'],
    columns: [{ column: 'YieldType', label: 'Yield', kind: 'ref', ref: YIELDS }, { column: 'Yield', label: 'At least', kind: 'number', required: true, min: 1 }],
    label: 'Only on tiles that already make',
    hint: 'At least this much, from its land, what grows on it, a river and any resource you can see.\nWhat is on the tile, such as a forest or marsh, counts even if building the improvement would clear it.',
    role: 'effect',
    describe: (row, value) => `At least ${Number(row.Yield ?? 0)} ${value('YieldType')} from the tile itself`,
  },
  {
    table: 'Improvement_Flavors',
    add: 'Add a goal',
    parent: 'ImprovementType',
    kinds: ['improvement'],
    key: ['FlavorType'],
    columns: [
      { column: 'FlavorType', label: 'Goal', kind: 'ref', ref: FLAVORS, refTable: 'Flavors' },
      { column: 'Flavor', label: 'How much', kind: 'number', required: true, min: 1 },
    ],
    label: WORDS.aiWants,
    hint: 'How much computer players want to build it on tiles with a resource.\nEach multiplies the number by how much it cares about that goal. Your automated Workers and the build the game recommends follow it too. No game improvement uses it.',
    role: 'ai',
    describe: (row, value) => `${value('FlavorType')} ${Number(row.Flavor ?? 0)}`,
  },

  {
    table: 'Improvement_TechFreshWaterYieldChanges',
    add: 'Add a yield next to fresh water',
    parent: 'ImprovementType',
    kinds: ['improvement'],
    key: ['TechType', 'YieldType'],
    columns: techYieldColumns,
    label: 'Next to fresh water, once a technology is known',
    hint: 'Extra yields on tiles next to a river, lake or oasis. The Farm gets +1 Food with Civil Service.',
    role: 'effect',
    describe: (row, value) => `${signedNumber(row.Yield)} ${value('YieldType')} next to fresh water with ${value('TechType')}`,
  },
  {
    table: 'Improvement_TechNoFreshWaterYieldChanges',
    add: 'Add a yield away from fresh water',
    parent: 'ImprovementType',
    kinds: ['improvement'],
    key: ['TechType', 'YieldType'],
    columns: techYieldColumns,
    label: 'Away from fresh water, once a technology is known',
    hint: 'Extra yields on tiles with no fresh water next to them. The Farm gets +1 Food with Fertilizer.',
    role: 'effect',
    describe: (row, value) => `${signedNumber(row.Yield)} ${value('YieldType')} away from fresh water with ${value('TechType')}`,
  },
  {
    table: 'Improvement_AdjacentMountainYieldChanges',
    add: 'Add a yield from mountains',
    parent: 'ImprovementType',
    kinds: ['improvement'],
    key: ['YieldType'],
    // The game adds it only for an amount above 0 (CvPlot::calculateImprovementYieldChange), as the city list.
    columns: [{ column: 'YieldType', label: 'Yield', kind: 'ref', ref: YIELDS }, { column: 'Yield', label: 'Amount', kind: 'number', required: true, min: 1 }],
    label: 'Next to mountains',
    hint: 'Extra yields for each mountain next to the tile. The Terrace Farm has +1 Food.',
    role: 'effect',
    describe: (row, value) => `${signedNumber(row.Yield)} ${value('YieldType')} for each mountain next to it`,
  },
  {
    table: 'Improvement_YieldPerEra',
    add: 'Add a yield each era',
    parent: 'ImprovementType',
    kinds: ['improvement'],
    key: ['YieldType'],
    columns: yieldColumns,
    label: 'Extra yields each era',
    /* CvPlot.cpp 7077-7090: the tile's archaeological record */ hint: 'For each era since a battle, camp or ruin on the tile; elsewhere nothing. The Landmark: +1 Culture.\nThe past is an old battle, camp, ruin or razed city.',
    role: 'effect',
    describe: (row, value) => `${signedNumber(row.Yield)} ${value('YieldType')} each era`,
  },
  {
    table: 'Improvement_ValidImprovements',
    add: 'Add an improvement it is built over',
    parent: 'ImprovementType',
    kinds: ['improvement'],
    key: ['PrereqImprovement'],
    columns: [{ column: 'PrereqImprovement', label: 'Improvement', kind: 'ref', ref: BUILT_OVER_IMPROVEMENTS, refTable: 'Improvements' }],
    label: 'Built over another improvement',
    hint: 'Only on a tile that already has this improvement, as the Landmark over an Archaeological Dig.\nSet “Built over an existing improvement” to Yes too, as the Landmark has.',
    role: 'effect',
    neededWhen: { column: 'RequiresImprovement', why: builtOverWhy },
    // CvPlot.cpp 2038, 2075: without the switch the list only allows more tiles, beside those its terrains allow.
    rowWarning: (_row, item) => (isYes(item.value('RequiresImprovement')) ? undefined : '“Built over an existing improvement” is not Yes, so it can also be built on every other tile its terrains, features and resources allow. Set it to Yes to keep it to tiles with this improvement.'),
    describe: (_row, value) => `Built over ${value('PrereqImprovement')}`,
  },
];

export const CITED: CitedValue[] = [
  { table: 'Improvement_TechFreshWaterYieldChanges', type: 'IMPROVEMENT_FARM', column: 'Yield', value: 1, where: { TechType: 'TECH_CIVIL_SERVICE', YieldType: 'YIELD_FOOD' } },
  { table: 'Improvement_TechNoFreshWaterYieldChanges', type: 'IMPROVEMENT_FARM', column: 'Yield', value: 1, where: { TechType: 'TECH_FERTILIZER', YieldType: 'YIELD_FOOD' } },
  { table: 'Improvement_AdjacentMountainYieldChanges', type: 'IMPROVEMENT_TERRACE_FARM', column: 'Yield', value: 1, where: { YieldType: 'YIELD_FOOD' } },
  { table: 'Improvement_YieldPerEra', type: 'IMPROVEMENT_LANDMARK', column: 'Yield', value: 1, where: { YieldType: 'YIELD_CULTURE' } },
  { table: 'Improvement_ValidImprovements', type: 'IMPROVEMENT_LANDMARK', column: 'PrereqImprovement', value: 'IMPROVEMENT_ARCHAEOLOGICAL_DIG' },
  { table: 'Improvement_ResourceType_Yields', type: 'IMPROVEMENT_MINE', keyColumn: 'ImprovementType', column: 'Yield', value: 1, where: { ResourceType: 'RESOURCE_COAL', YieldType: 'YIELD_PRODUCTION' } },
  { table: 'Improvement_ResourceType_Yields', type: 'IMPROVEMENT_CAMP', keyColumn: 'ImprovementType', column: 'Yield', value: 1, where: { ResourceType: 'RESOURCE_IVORY', YieldType: 'YIELD_GOLD' } },
];
