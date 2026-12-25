/**
 * Building child tables, worded by hand. Every other copied Building_* table
 * has a generic spec made from its CSV header (./index.ts).
 *
 * Tables the building editor edits with a control of its own (a yield row, the
 * Land/Sea/Air boxes) name that control in `editField` (the table name is its
 * field key), so "Change" in "What it keeps" goes to its box; the rest are drawn
 * by the list field, in the
 * presentation `present` names.
 * The helpers at the end turn a one-key table's edit into a map of boxes and back.
 */

import { withArticle, signedNumber, faster, unitsOf, countOf } from '../../format';
import type { ChildRow, ChildRowKey, ChildRowsEdit } from '../../types';
import type { CitedValue } from '../tableFields/types';
import { WORDS } from '../../vocabulary';
import { BUILDING_CLASSES, UNITS } from '../tableFields/choices';
import { baseChildRows } from '../baseRows';
import { DB_UNIT_CLASSES } from '../civ5db.generated';
import { HURRIES, HURRY_GOLD_ONLY, HURRY_LIMIT_WHY } from '../hurries';
import type { ChildTableSpecPatch } from './types';
import { CITY_RATE_YIELDS, cityRateWhy, someYields } from './someYields';


/**
 * The citizens needed for +1, from a yield per citizen in hundredths (the Library's 50: 2): the shortest number that
 * stands for that value, so a box that shows it and is typed over with the same number changes nothing (33: 3, 150: 0.667).
 */
export function citizensPerPoint(hundredths: number): number {
  for (let digits = 0; digits < 6; digits++) {
    const n = Number((100 / hundredths).toFixed(digits));
    if (n !== 0 && Math.round(100 / n) === hundredths) return n;
  }
  return 100 / hundredths;
}

/** The units city-states have none of, from the game's own list of who has which. */
const CITY_STATES_LACK = baseChildRows('Civilization_UnitClassOverrides', 'CIVILIZATION_MINOR')
  .filter((r) => !r.UnitType)
  .map((r) => DB_UNIT_CLASSES.find((c) => c.type === r.UnitClassType)?.label ?? String(r.UnitClassType))
  .join(', ')
  .replace(/, ([^,]*)$/, ' or $1');

/** The yields a city's religions add twice over (CvCity::UpdateReligion, CvCity.cpp 6264, and getYieldRateTimes100, 9356). */
const COUNTED_TWICE: ReadonlySet<string> = new Set(['YIELD_FOOD', 'YIELD_PRODUCTION', 'YIELD_GOLD', 'YIELD_SCIENCE']);

export const CHILD_TABLES: ChildTableSpecPatch[] = [
  {
    table: 'Building_YieldChanges',
    add: 'Add a yield',
    label: 'Yields',
    hint: 'Yield the city gets from this building each turn. For example, the Monument gives 2 Culture.',
    columns: [{ column: 'Yield', label: 'Amount' }],
    present: 'yieldGrid',
    describe: (row, value) => `${signedNumber(row.Yield)} ${value('YieldType')} in this city`,
  },
  {
    table: 'Building_YieldModifiers',
    add: 'Add a yield',
    label: "Percent bonus to the city’s yields",
    hint: 'Raises the city’s whole output of that yield. Only food, production, gold and science work here.\nFor example, the Market gives +25% Gold, the University +33% Science. For culture, use “City culture bonus (%)”.',
    columns: [someYields(CITY_RATE_YIELDS, cityRateWhy('City culture bonus (%)')), { column: 'Yield', label: 'Percent', kind: 'percent' }],
    editField: 'Building_YieldModifiers',
    describe: (row, value) => `${signedNumber(row.Yield)}% ${value('YieldType')} in this city`,
  },
  {
    table: 'Building_YieldChangesPerPop',
    add: 'Add a yield',
    label: 'Yield for every few citizens',
    hint: '1 for every this many citizens; the Library has 2. Only food, production, gold and science work.',
    // The game adds these to the city's yield rate only (CvCity.cpp ChangeYieldPerPopTimes100, read by
    // getYieldRateTimes100); a city's culture and faith are counted apart and never read it.
    columns: [
      someYields(CITY_RATE_YIELDS, 'culture and faith in this list give nothing: only food, production, gold and science work here.'),
      { column: 'Yield', label: 'Per citizen (hundredths)' },
    ],
    editField: 'Building_YieldChangesPerPop',
    describe: (row, value) => {
      const n = Number(row.Yield);
      if (n === 100) return `+1 ${value('YieldType')} for each citizen`;
      return n > 0 && 100 % n === 0 ? `+1 ${value('YieldType')} for every ${100 / n} citizens` : `${signedNumber(n)} ${value('YieldType')} for every 100 citizens`;
    },
  },
  {
    table: 'Building_FeatureYieldChanges',
    add: 'Add a feature yield',
    label: 'Yields from worked features',
    hint: 'Extra yield from each worked tile with a feature. The University adds 2 Science to each worked Jungle tile.',
    columns: [
      { column: 'FeatureType', label: 'Feature' },
      { column: 'YieldType', label: 'Yield' },
      { column: 'Yield', label: 'Amount' },
    ],
  },
  {
    table: 'Building_SeaResourceYieldChanges',
    add: 'Add a yield',
    label: 'Yields from sea resources',
    hint: 'Added to every worked tile with a sea resource, such as Fish or Whales. The Seaport: +1 Production, +1 Gold.',
    columns: [{ column: 'Yield', label: 'Amount' }],
    editField: 'Building_SeaResourceYieldChanges',
    describe: (row, value) => `${signedNumber(row.Yield)} ${value('YieldType')} on worked sea resources`,
  },
  {
    table: 'Building_DomainFreeExperiences',
    add: 'Add land, sea or air units',
    label: 'Experience for new units',
    hint: 'Experience every new unit of a kind (land, sea or air) trained here starts with. The Barracks gives 15 to each.',
    columns: [
      { column: 'DomainType', label: 'Units of' },
      { column: 'Experience', label: 'Experience' },
    ],
    editField: 'Building_DomainFreeExperiences',
    describe: (row, value) => `${signedNumber(row.Experience)} experience for new ${value('DomainType').toLowerCase()} units`,
  },
  {
    table: 'Building_DomainProductionModifiers',
    add: 'Add land, sea or air units',
    label: 'Faster production of land, sea or air units',
    hint: 'This city builds every unit of that kind faster by this percent. The Seaport builds sea units 15% faster.',
    columns: [
      { column: 'DomainType', label: 'Units of' },
      { column: 'Modifier', label: 'Faster by', kind: 'percent' },
    ],
    editField: 'Building_DomainProductionModifiers',
    describe: (row, value) => `Builds ${value('DomainType').toLowerCase()} units ${faster(row.Modifier)}`,
  },
  {
    table: 'Building_UnitCombatProductionModifiers',
    add: 'Add a combat type',
    label: 'Faster production of combat types',
    hint: 'This city builds units of that type faster by this percent. The Stable builds mounted units 15% faster.',
    columns: [
      { column: 'UnitCombatType', label: 'Combat type' },
      { column: 'Modifier', label: 'Faster by', kind: 'percent' },
    ],
    describe: (row, value) => `Builds ${unitsOf(value('UnitCombatType'))} ${faster(row.Modifier)}`,
  },
  {
    table: 'Building_PrereqBuildingClasses',
    add: 'Add a building',
    label: 'Needs this building in every city',
    hint: 'You must first have it in every city you own but puppets. The National College needs a Library in every city.',
    columns: [
      { column: 'BuildingClassType', label: 'Building' },
      { column: 'NumBuildingNeeded', label: 'How many' },
    ],
    describe: (row, value) =>
      Number(row.NumBuildingNeeded) === -1 ? `Needs ${withArticle(value('BuildingClassType'))} in every city` : `Needs ${row.NumBuildingNeeded} × ${value('BuildingClassType')}`,
  },
  {
    table: 'Building_ResourceQuantityRequirements',
    add: 'Add a resource',
    label: 'Uses a strategic resource',
    hint: 'Uses up this many of the resource while it stands. For example, the Factory uses 1 Coal.',
    columns: [
      { column: 'ResourceType', label: 'Resource' },
      { column: 'Cost', label: 'Amount used' },
    ],
    describe: (row, value) => `Uses ${row.Cost} ${value('ResourceType')}`,
  },
  // Tables "What it keeps" lists that no box edits: their lines in words.
  {
    table: 'Building_GlobalYieldModifiers',
    add: 'Add a yield',
    label: 'Percent bonus to yields in every city',
    hint: 'For every city you own. Only food, production, gold and science work.\nFor example, the Temple of Artemis gives +10% Food. It lasts while the building stands. For culture, use “Empire culture bonus (%)”.',
    columns: [someYields(CITY_RATE_YIELDS, cityRateWhy('Empire culture bonus (%)')), { column: 'Yield', label: 'Percent' }],
    describe: (row, value) => `${signedNumber(row.Yield)}% ${value('YieldType')} in every city`,
  },
  {
    table: 'Building_BuildingClassYieldChanges',
    add: 'Add a yield',
    label: 'Yields from other buildings',
    hint: 'From each of these buildings you own. Meant for a building you can have only once: a second one adds it all again.\nFor example, Neuschwanstein adds 3 Gold and 2 Culture to each Castle. Use amounts above 0.',
    columns: [{ column: 'YieldChange', label: 'Amount' }],
    describe: (row, value) => `${signedNumber(row.YieldChange)} ${value('YieldType')} from each ${value('BuildingClassType')}`,
  },
  {
    table: 'Building_BuildingClassHappiness',
    add: 'Add a building',
    label: 'Happiness from other buildings',
    hint: 'Happiness from each of these you own. Only an amount above 0 counts. Neuschwanstein gives 1 for each Castle.',
    describe: (row, value) => `${signedNumber(row.Happiness)} happiness from each ${value('BuildingClassType')}`,
  },
  {
    table: 'Building_UnitCombatFreeExperiences',
    add: 'Add a combat type',
    label: 'Experience for new units of a type',
    hint: 'Experience every new unit of that type trained in this city starts with. The Ducal Stable gives mounted units 15.',
    describe: (row, value) => `${signedNumber(row.Experience)} experience for new ${unitsOf(value('UnitCombatType'))}`,
  },
  {
    table: 'Building_DomainFreeExperiencePerGreatWork',
    add: 'Add land, sea or air units',
    label: 'Experience for new units per Great Work',
    hint: 'For each Great Work in this building, new units trained here start with this much. The Royal Library gives 10.\nEach entry is for one kind of unit: land, sea or air.',
    describe: (row, value) => `${signedNumber(row.Experience)} experience for new ${value('DomainType').toLowerCase()} units per Great Work`,
  },
  {
    table: 'Building_RiverPlotYieldChanges',
    add: 'Add a yield',
    label: 'Yields on worked river tiles',
    hint: 'Added to every tile beside a river that this city works. For example, the Hydro Plant adds 1 Production.',
    describe: (row, value) => `${signedNumber(row.Yield)} ${value('YieldType')} on worked river tiles`,
  },
  {
    table: 'Building_LakePlotYieldChanges',
    add: 'Add a yield',
    label: 'Yields on worked lake tiles',
    hint: 'Added to every lake tile this city works; only a number above 0 counts.\nA lake tile never gets the yields for sea tiles, such as the Lighthouse’s, though a sea resource on a lake still gets its bonus. For example, the Floating Gardens add 2 Food.',
    describe: (row, value) => `${signedNumber(row.Yield)} ${value('YieldType')} on worked lake tiles`,
  },
  {
    table: 'Building_ResourceQuantity',
    add: 'Add a resource',
    label: 'Resources it provides',
    hint: 'Adds this many of the resource to your supply while the building stands. The Recycling Center gives 2 Aluminum.',
    columns: [{ column: 'Quantity', label: 'How many' }],
    describe: (row, value) => `Provides ${row.Quantity} ${value('ResourceType')}`,
  },
  {
    table: 'Building_LocalResourceAnds',
    add: 'Add a resource',
    label: 'Needs every one of these resources nearby',
    hint: 'All of them, near the city and connected by their improvement. Only five are read. For example, the Forge needs Iron.',
    describe: (_row, value) => `Needs ${value('ResourceType')} nearby`,
  },
  {
    table: 'Building_ThemingBonuses',
    add: 'Add a theming bonus',
    label: 'Theming bonuses',
    hint: 'Extra tourism for a matching set of Great Works. At most 12 sets; the Museum has all 12.\nKept from the building it is based on. The game gives the first set on the list that matches, so the best goes first.',
    // The Museum has twin sets that differ only in whose works they want (RequiresOwner, RequiresAnyButOwner): the
    // Description alone told them apart from nothing, and a change of one deleted both. Both rules
    // are in the key, so two sets of one Description with different owner rules (this mod's own) stay apart too.
    key: ['Description', 'RequiresOwner', 'RequiresAnyButOwner'],
    keyWidened: { RequiresOwner: [0, 1], RequiresAnyButOwner: [0, 1] },
    columns: [
      { column: 'RequiresOwner', label: 'Only Great Works from your own civilization', kind: 'flag' },
      { column: 'RequiresAnyButOwner', label: 'Only Great Works from other civilizations', kind: 'flag' },
      { column: 'AIPriority', label: 'How much computer players value it', kind: 'number' },
    ],
    // CultureHelpers::GetThemingBonusIndex (CvCultureClasses.cpp) returns the first row that matches, "ASSUMES THEMING
    // BONUSES FOR A BUILDING ARE IN SORTED ORDER IN DB".
    ordered: { why: 'the game gives the first set that matches' },
    describe: (row) =>
      `Theming bonus of +${row.Bonus} for a matching set of Great Works${Number(row.RequiresOwner) ? ', all from your own civilization' : Number(row.RequiresAnyButOwner) ? ', none from your own civilization' : ''}`,
  },
  // Lists with a presentation of their own.
  {
    table: 'Building_SeaPlotYieldChanges',
    add: 'Add a yield',
    label: 'Yields on worked sea tiles',
    hint: 'Added to every water tile this city works, except lakes. For example, the Lighthouse adds 1 Food.',
    present: 'yieldGrid',
  },
  {
    table: 'Building_TechEnhancedYieldChanges',
    add: 'Add a yield',
    label: 'Extra yields after a technology',
    hint: 'On top of its normal yields, once “Technology that adds the extra yields” is known.\nFor example, Petra gains 6 Culture with Archaeology.',
    present: 'yieldGrid',
  },
  {
    table: 'Building_ResourceYieldChanges',
    add: 'Add a yield',
    label: 'Yields from worked resources',
    hint: 'Extra yield from each worked tile with this resource. The Mint adds 2 Gold to worked Gold and Silver.',
    bulk: { kind: 'amounts', target: 'ResourceType', amount: 'Yield', summary: 'Set a yield for several resources' },
  },
  {
    table: 'Building_TerrainYieldChanges',
    add: 'Add a yield',
    label: 'Yields from worked terrain',
    hint: 'Extra yield from each worked tile of this terrain. Petra adds 1 Food and 1 Production to worked Desert.',
  },
  {
    table: 'Building_SpecialistYieldChanges',
    add: 'Add a yield',
    label: 'Yields per specialist',
    hint: 'For each such specialist in every city you own. Only food, production, gold and science work.\nFor example, the Statue of Liberty adds 1 Production. For culture, use “Extra culture per specialist”.',
    columns: [someYields(CITY_RATE_YIELDS, cityRateWhy('Extra culture per specialist'))],
  },
  {
    table: 'Building_LocalResourceOrs',
    add: 'Add a resource',
    label: 'Needs one of these resources nearby',
    hint: 'At least one, near the city and connected by its improvement. Only five are read.\nFor example, the Stable needs Horses, Sheep or Cattle.',
    present: 'pickList',
  },
  {
    table: 'Building_FreeUnits',
    make: 'unit',
    add: 'Add a unit',
    label: 'Free units when finished',
    hint: `Units given to the city the moment it is finished. For example, the Pyramids give 2 Workers.\nEach civilization gets its own version of the unit, so another’s unique unit comes as the ordinary one. City-states have no ${CITY_STATES_LACK}, so a building they can build may not give those.`,
    // At least 1: a row of 0 gives nothing (CvCity::processBuilding), as the typed field and a change's add-on refused.
    // A unit of this mod too: a change to a game building may give one (format 7; the add-on offered the game's only).
    columns: [
      { column: 'UnitType', ref: { ...UNITS, own: ['unit'] } },
      { column: 'NumUnits', label: 'How many', min: 1, required: true },
    ],
    describe: (row, value) => `${countOf(Number(row.NumUnits ?? 0), value('UnitType'))} when finished`,
  },
  // Its rows hold building classes: a building of this mod with a class of its own is offered by that class.
  {
    table: 'Building_ClassesNeededInCity',
    add: 'Add a building',
    label: 'Needs these buildings in the city',
    hint: 'The city must already have every one of these. For example, the Armory needs a Barracks.',
    columns: [{ column: 'BuildingClassType', ref: BUILDING_CLASSES, refTable: 'BuildingClasses' }],
    present: 'pickList',
  },
  {
    table: 'Building_Flavors',
    add: 'Add a goal',
    label: WORDS.aiWants,
    hint: 'How much the computer players want to build it, for each of their goals.\nYour puppets, automated cities and what the advisors recommend follow it too.',
    present: 'flavours',
  },
  // Lists worded from CvBuildingClasses.cpp, CvCity, CvPlayer::processBuilding.
  {
    table: 'Building_AreaYieldModifiers',
    add: 'Add a yield',
    label: 'Percent bonus on its landmass',
    hint: 'For your cities on its landmass. Only food, production, gold and science work. No building of the game uses it.',
    columns: [someYields(CITY_RATE_YIELDS, cityRateWhy()), { column: 'Yield', label: 'Percent' }],
  },
  {
    table: 'Building_FreeSpecialistCounts',
    add: 'Add a specialist',
    noEffect: 'nothing in the game reads it',
    label: 'Free specialists',
    hint: 'Does nothing, as far as is known: nothing in the game’s code uses this list. No building of the game has one.',
    columns: [{ column: 'Count', label: 'How many' }],
  },
  {
    table: 'Building_HurryModifiers',
    add: 'Add a way of paying',
    label: 'Gold purchase cost change (%)',
    // Each copy adds its change to the owner's one sum (CvPlayer.cpp 8255-8259, 18496-18503), which every city's gold
    // price reads (CvCity.cpp 4782-4792; no floor, and only -1 refuses a purchase: IsCanPurchase 12246-12291, Purchase
    // 12465-12495); G476 confirms in a game.
    hint: 'Below 0 is cheaper, in every city you have. Every such building adds to it. Big Ben: -15.\nIt changes buying with gold only, while you have the building. One in every city counts once per city: -5 in six cities is −30%, twice what Big Ben gives. A player’s buildings and policies all add up: at −100% everything costs nothing, and below that buying pays the player.',
    columns: [
      { column: 'HurryType', label: 'Paid with', kind: 'ref', ref: HURRY_GOLD_ONLY, limit: { of: HURRIES, why: HURRY_LIMIT_WHY } },
      { column: 'HurryCostModifier', label: 'Cost change, in percent' },
    ],
  },
  {
    table: 'Building_LockedBuildingClasses',
    add: 'Add a building',
    label: 'Not in a city with these buildings',
    hint: 'It cannot be built in a city that already has one of these.\nIt does not stop one of them being built afterwards. No building of the game uses it.',
  },
  {
    table: 'Building_ResourceCultureChanges',
    add: 'Add a resource',
    label: 'Culture from nearby resources',
    hint: 'For each one near and connected. A slip in the game: selling the building adds it again.\nCulture each turn. The resource must have the improvement that connects it; a strategic resource counts its whole amount. When the building goes out of date, the culture is added again too, instead of being taken away. No building of the game uses it.',
    columns: [{ column: 'CultureChange', label: 'Culture' }],
  },
  {
    table: 'Building_ResourceFaithChanges',
    add: 'Add a resource',
    label: 'Faith from nearby resources',
    hint: 'For each one near and connected. A slip in the game: selling the building adds it again.\nFaith each turn. The resource must have the improvement that connects it; a strategic resource counts its whole amount. When the building goes out of date, the faith is added again too, instead of being taken away. No building of the game uses it.',
    columns: [{ column: 'FaithChange', label: 'Faith' }],
  },
  {
    table: 'Building_ResourceYieldModifiers',
    add: 'Add a yield',
    label: 'Percent bonus with a nearby resource',
    hint: 'While such a resource is near and connected. Only food, production, gold and science work.\nThe city’s yield grows by this percent. No building of the game uses it.',
    columns: [someYields(CITY_RATE_YIELDS, cityRateWhy()), { column: 'Yield', label: 'Percent' }],
  },
  {
    table: 'Building_TechAndPrereqs',
    add: 'Add a technology',
    label: 'Also needs these technologies',
    hint: 'All must be known, besides the one that unlocks it. Only three are read. No building of the game uses it.',
  },
  {
    table: 'Building_YieldChangesPerReligion',
    add: 'Add a yield',
    label: 'Yield for each religion in the city',
    // CvCity::UpdateReligion adds it to the city's yield from religion, and getYieldRateTimes100 adds it again for the
    // yields it holds; culture and faith are read from the first only.
    hint: 'For each religion there, in hundredths. The game counts food, production, gold and science twice: enter half.\nA religion counts with one follower. For example, the Candi has 200: +2 Faith for each religion. The game counts the whole part twice: with one religion, 100 gives 2 and 50 gives a half.',
    columns: [{ column: 'Yield', label: 'Per religion (hundredths)' }],
    rowWarning: (row) =>
      COUNTED_TWICE.has(String(row.YieldType)) && Number(row.Yield) > 0
        ? 'the game counts food, production, gold and science here twice, so a city gets double what stands here. Enter half of what you want.'
        : undefined,
  },
];

/**
 * The boxes of a one-key table's edit, for a control that shows one box per
 * key (a yield row, Land/Sea/Air): an added row gives its amount, a removed key
 * 0 (the box's word for "remove the row it starts with").
 */
export function keyedAmounts(edit: ChildRowsEdit | undefined, keyColumn: string, amountColumn: string): Record<string, number> {
  const out: Record<string, number> = {};
  for (const key of edit?.removed ?? []) if (key[keyColumn] !== undefined) out[String(key[keyColumn])] = 0;
  for (const row of edit?.added ?? []) if (row[keyColumn] !== undefined) out[String(row[keyColumn])] = Number(row[amountColumn] ?? 0);
  return out;
}

/**
 * The edit for a map of boxes ({@link keyedAmounts} the other way): a number
 * other than 0 adds (or replaces) the row, 0 removes the row it starts with,
 * a blank box neither. Undefined when nothing is left. A row still there keeps
 * its other columns from `before` (what another mod's setting on it holds).
 */
export function keyedAmountsEdit(amounts: Readonly<Record<string, number | null | undefined>>, keyColumn: string, amountColumn: string, before?: ChildRowsEdit | undefined): ChildRowsEdit | undefined {
  const added: ChildRow[] = [];
  const removed: ChildRowKey[] = [];
  for (const [key, n] of Object.entries(amounts)) {
    if (n === undefined || n === null || Number.isNaN(n)) continue;
    if (n === 0) removed.push({ [keyColumn]: key });
    else added.push({ ...before?.added?.find((r) => String(r[keyColumn]) === key), [keyColumn]: key, [amountColumn]: n });
  }
  if (added.length === 0 && removed.length === 0) return undefined;
  return { ...(added.length ? { added } : {}), ...(removed.length ? { removed } : {}) };
}

/** Base values the hints above and the building editor's cite (checked by tests/cited-values.test.ts). */
export const CITED: CitedValue[] = [
  { table: 'Building_YieldModifiers', type: 'BUILDING_MARKET', column: 'Yield', value: 25, where: { YieldType: 'YIELD_GOLD' }, hint: 'child:Building_YieldModifiers', shown: 'Market gives +25% Gold' },
  { table: 'Building_YieldModifiers', type: 'BUILDING_UNIVERSITY', column: 'Yield', value: 33, where: { YieldType: 'YIELD_SCIENCE' }, hint: 'child:Building_YieldModifiers', shown: 'University +33% Science' },
  { table: 'Building_YieldChangesPerPop', type: 'BUILDING_LIBRARY', column: 'Yield', value: 50, where: { YieldType: 'YIELD_SCIENCE' } },
  { table: 'Building_FeatureYieldChanges', type: 'BUILDING_UNIVERSITY', column: 'Yield', value: 2, where: { FeatureType: 'FEATURE_JUNGLE', YieldType: 'YIELD_SCIENCE' }, hint: 'child:Building_FeatureYieldChanges', shown: 'University adds 2 Science' },
  { table: 'Building_SeaResourceYieldChanges', type: 'BUILDING_SEAPORT', column: 'Yield', value: 1, where: { YieldType: 'YIELD_PRODUCTION' }, hint: 'child:Building_SeaResourceYieldChanges', shown: '1 Production' },
  { table: 'Building_SeaResourceYieldChanges', type: 'BUILDING_SEAPORT', column: 'Yield', value: 1, where: { YieldType: 'YIELD_GOLD' }, hint: 'child:Building_SeaResourceYieldChanges', shown: '1 Gold' },
  { table: 'Building_DomainFreeExperiences', type: 'BUILDING_BARRACKS', column: 'Experience', value: 15, where: { DomainType: 'DOMAIN_LAND' }, hint: 'child:Building_DomainFreeExperiences', shown: 'Barracks gives 15' },
  { table: 'Building_DomainFreeExperiences', type: 'BUILDING_BARRACKS', column: 'Experience', value: 15, where: { DomainType: 'DOMAIN_SEA' } },
  { table: 'Building_DomainFreeExperiences', type: 'BUILDING_BARRACKS', column: 'Experience', value: 15, where: { DomainType: 'DOMAIN_AIR' } },
  { table: 'Building_DomainProductionModifiers', type: 'BUILDING_SEAPORT', column: 'Modifier', value: 15, where: { DomainType: 'DOMAIN_SEA' }, hint: 'child:Building_DomainProductionModifiers', shown: 'Seaport builds sea units 15%' },
  { table: 'Building_UnitCombatProductionModifiers', type: 'BUILDING_STABLE', column: 'Modifier', value: 15, where: { UnitCombatType: 'UNITCOMBAT_MOUNTED' }, hint: 'child:Building_UnitCombatProductionModifiers', shown: 'Stable builds mounted units 15%' },
  { table: 'Building_PrereqBuildingClasses', type: 'BUILDING_NATIONAL_COLLEGE', column: 'NumBuildingNeeded', value: -1, where: { BuildingClassType: 'BUILDINGCLASS_LIBRARY' } },
  { table: 'Building_ResourceQuantityRequirements', type: 'BUILDING_FACTORY', column: 'Cost', value: 1, where: { ResourceType: 'RESOURCE_COAL' }, hint: 'child:Building_ResourceQuantityRequirements', shown: 'Factory uses 1 Coal' },
  // Hints of the building editor's yield boxes, whose blanks say “Keep (N)”.
  { table: 'Building_SeaPlotYieldChanges', type: 'BUILDING_LIGHTHOUSE', column: 'Yield', value: 1, where: { YieldType: 'YIELD_FOOD' } },
  { table: 'Building_TechEnhancedYieldChanges', type: 'BUILDING_PETRA', column: 'Yield', value: 6, where: { YieldType: 'YIELD_CULTURE' } },
  // Hints of the lists the seed labelled from the table name.
  { table: 'Building_GlobalYieldModifiers', type: 'BUILDING_TEMPLE_ARTEMIS', column: 'Yield', value: 10, where: { YieldType: 'YIELD_FOOD' }, hint: 'child:Building_GlobalYieldModifiers', shown: '+10% Food' },
  { table: 'Building_BuildingClassYieldChanges', type: 'BUILDING_NEUSCHWANSTEIN', column: 'YieldChange', value: 3, where: { BuildingClassType: 'BUILDINGCLASS_CASTLE', YieldType: 'YIELD_GOLD' }, hint: 'child:Building_BuildingClassYieldChanges', shown: '3 Gold' },
  { table: 'Building_BuildingClassYieldChanges', type: 'BUILDING_NEUSCHWANSTEIN', column: 'YieldChange', value: 2, where: { BuildingClassType: 'BUILDINGCLASS_CASTLE', YieldType: 'YIELD_CULTURE' }, hint: 'child:Building_BuildingClassYieldChanges', shown: '2 Culture' },
  { table: 'Building_BuildingClassHappiness', type: 'BUILDING_NEUSCHWANSTEIN', column: 'Happiness', value: 1, where: { BuildingClassType: 'BUILDINGCLASS_CASTLE' }, hint: 'child:Building_BuildingClassHappiness', shown: 'gives 1 for each Castle' },
  { table: 'Building_UnitCombatFreeExperiences', type: 'BUILDING_DUCAL_STABLE', column: 'Experience', value: 15, where: { UnitCombatType: 'UNITCOMBAT_MOUNTED' }, hint: 'child:Building_UnitCombatFreeExperiences', shown: 'mounted units 15' },
  { table: 'Building_DomainFreeExperiencePerGreatWork', type: 'BUILDING_ROYAL_LIBRARY', column: 'Experience', value: 10, where: { DomainType: 'DOMAIN_LAND' }, hint: 'child:Building_DomainFreeExperiencePerGreatWork', shown: 'gives 10' },
  { table: 'Building_RiverPlotYieldChanges', type: 'BUILDING_HYDRO_PLANT', column: 'Yield', value: 1, where: { YieldType: 'YIELD_PRODUCTION' }, hint: 'child:Building_RiverPlotYieldChanges', shown: 'adds 1 Production' },
  { table: 'Building_LakePlotYieldChanges', type: 'BUILDING_FLOATING_GARDENS', column: 'Yield', value: 2, where: { YieldType: 'YIELD_FOOD' }, hint: 'child:Building_LakePlotYieldChanges', shown: 'add 2 Food' },
  { table: 'Building_SeaPlotYieldChanges', type: 'BUILDING_LIGHTHOUSE', column: 'Yield', value: 1, where: { YieldType: 'YIELD_FOOD' }, hint: 'child:Building_SeaPlotYieldChanges', shown: 'Lighthouse adds 1 Food' },
  { table: 'Building_ResourceQuantity', type: 'BUILDING_RECYCLING_CENTER', column: 'Quantity', value: 2, where: { ResourceType: 'RESOURCE_ALUMINUM' }, hint: 'child:Building_ResourceQuantity', shown: 'gives 2 Aluminum' },
  { table: 'Building_LocalResourceAnds', type: 'BUILDING_FORGE', column: 'ResourceType', value: 'RESOURCE_IRON' },
  { table: 'Building_LocalResourceOrs', type: 'BUILDING_STABLE', column: 'ResourceType', value: 'RESOURCE_HORSE' },
  { table: 'Building_LocalResourceOrs', type: 'BUILDING_STABLE', column: 'ResourceType', value: 'RESOURCE_SHEEP' },
  { table: 'Building_LocalResourceOrs', type: 'BUILDING_STABLE', column: 'ResourceType', value: 'RESOURCE_COW' },
  { table: 'Building_TechEnhancedYieldChanges', type: 'BUILDING_PETRA', column: 'Yield', value: 6, where: { YieldType: 'YIELD_CULTURE' }, hint: 'child:Building_TechEnhancedYieldChanges', shown: 'Petra gains 6 Culture' },
  { table: 'Buildings', type: 'BUILDING_PETRA', column: 'EnhancedYieldTech', value: 'TECH_ARCHAEOLOGY' },
  { table: 'Building_ResourceYieldChanges', type: 'BUILDING_MINT', column: 'Yield', value: 2, where: { ResourceType: 'RESOURCE_GOLD', YieldType: 'YIELD_GOLD' }, hint: 'child:Building_ResourceYieldChanges', shown: 'Mint adds 2 Gold' },
  { table: 'Building_ResourceYieldChanges', type: 'BUILDING_MINT', column: 'Yield', value: 2, where: { ResourceType: 'RESOURCE_SILVER', YieldType: 'YIELD_GOLD' } },
  { table: 'Building_TerrainYieldChanges', type: 'BUILDING_PETRA', column: 'Yield', value: 1, where: { TerrainType: 'TERRAIN_DESERT', YieldType: 'YIELD_FOOD' }, hint: 'child:Building_TerrainYieldChanges', shown: '1 Food' },
  { table: 'Building_TerrainYieldChanges', type: 'BUILDING_PETRA', column: 'Yield', value: 1, where: { TerrainType: 'TERRAIN_DESERT', YieldType: 'YIELD_PRODUCTION' }, hint: 'child:Building_TerrainYieldChanges', shown: '1 Production' },
  { table: 'Building_SpecialistYieldChanges', type: 'BUILDING_STATUE_OF_LIBERTY', column: 'Yield', value: 1, where: { SpecialistType: 'SPECIALIST_ENGINEER', YieldType: 'YIELD_PRODUCTION' }, hint: 'child:Building_SpecialistYieldChanges', shown: 'Statue of Liberty adds 1 Production' },
  { table: 'Building_FreeUnits', type: 'BUILDING_PYRAMID', column: 'NumUnits', value: 2, where: { UnitType: 'UNIT_WORKER' }, hint: 'child:Building_FreeUnits', shown: 'Pyramids give 2 Workers' },
  { table: 'Building_ClassesNeededInCity', type: 'BUILDING_ARMORY', column: 'BuildingClassType', value: 'BUILDINGCLASS_BARRACKS' },
  { table: 'Building_HurryModifiers', type: 'BUILDING_BIG_BEN', column: 'HurryCostModifier', value: -15, where: { HurryType: 'HURRY_GOLD' }, hint: 'child:Building_HurryModifiers', shown: 'Big Ben: -15' },
  { table: 'Building_YieldChangesPerReligion', type: 'BUILDING_CANDI', column: 'Yield', value: 200, where: { YieldType: 'YIELD_FAITH' }, hint: 'child:Building_YieldChangesPerReligion', shown: 'Candi has 200' },
  // The tweak editor's Defence hint: "the Walls give 5" (the column holds hundredths).
  { table: 'Buildings', type: 'BUILDING_WALLS', column: 'Defense', value: 500 },
];
