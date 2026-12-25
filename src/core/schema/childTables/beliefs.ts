/**
 * Belief child tables, worded by hand. Every other copied Belief_* table has a
 * generic spec made from its CSV header (./index.ts).
 */

import { signedNumber } from '../../format';
import type { ChildRow } from '../../types';
import { columnLabel } from '../tableFields';
import type { CitedValue } from '../tableFields/types';
import type { ChildTableSpecPatch, ChildValueLabel } from './types';
import { CITY_RATE_YIELDS, cityRateWhy, someYields } from './someYields';

const yieldFrom = (place: string) => (row: ChildRow, value: ChildValueLabel) => `${signedNumber(row.Yield ?? row.YieldChange)} ${value('YieldType')} from ${value(place)}`;

export const CHILD_TABLES: ChildTableSpecPatch[] = [
  {
    table: 'Belief_TerrainYieldChanges',
    add: 'Add a yield',
    label: 'Yields from terrain',
    hint: 'For each worked tile of this terrain. Desert Folklore: +1 Faith from Desert.\nNot under a Forest or most natural wonders: they replace the land’s yields.',
    columns: [{ column: 'Yield', label: 'Amount' }],
    describe: yieldFrom('TerrainType'),
  },
  {
    table: 'Belief_FeatureYieldChanges',
    add: 'Add a yield',
    label: 'Yields from features',
    hint: 'Yield added to each worked tile with this feature. Sacred Path: +1 Culture from Jungle.',
    columns: [{ column: 'Yield', label: 'Amount' }],
    describe: yieldFrom('FeatureType'),
  },
  {
    table: 'Belief_ResourceYieldChanges',
    add: 'Add a yield',
    label: 'Yields from resources',
    hint: 'Yield added to each worked tile with this resource. Formal Liturgy: +1 Faith from gold.',
    columns: [{ column: 'Yield', label: 'Amount' }],
    describe: yieldFrom('ResourceType'),
  },
  {
    table: 'Belief_ImprovementYieldChanges',
    add: 'Add a yield',
    label: 'Yields from improvements',
    hint: 'Yield added to each worked tile with this improvement. Stone Circles: +2 Faith from Quarries.',
    bulk: { kind: 'amounts', target: 'ImprovementType', amount: 'Yield', summary: 'Set a yield for several improvements' },
    columns: [{ column: 'Yield', label: 'Amount' }],
    describe: yieldFrom('ImprovementType'),
  },
  {
    table: 'Belief_BuildingClassYieldChanges',
    add: 'Add a yield',
    label: 'Yields from buildings',
    hint: 'Yield added to each of these buildings. Ancestor Worship: +1 Culture from Shrines.',
    columns: [{ column: 'YieldChange', label: 'Amount' }],
    describe: yieldFrom('BuildingClassType'),
  },
  {
    table: 'Belief_BuildingClassHappiness',
    add: 'Add a building',
    label: 'Happiness from buildings',
    // CvCity.cpp 8556-8677 (cut to the citizens), 8681-8702: a building's UnmoddedHappiness comes on top.
    hint: 'For each of these buildings. It counts only up to the number of citizens in the city.\nSuch happiness from all sources counts together for that limit. Peace Gardens: +2 from Gardens.',
    columns: [{ column: 'Happiness', label: 'Happiness' }],
    describe: (row, value) => `${signedNumber(row.Happiness)} happiness from each ${value('BuildingClassType')}`,
  },
  {
    table: 'Belief_BuildingClassTourism',
    add: 'Add a building',
    label: 'Tourism from buildings',
    hint: 'Tourism each of these buildings gives. Religious Art: +5 from Hermitages.',
    columns: [{ column: 'Tourism', label: 'Tourism' }],
    describe: (row, value) => `${signedNumber(row.Tourism)} tourism from each ${value('BuildingClassType')}`,
  },
  {
    table: 'Belief_BuildingClassFaithPurchase',
    add: 'Add a building',
    label: 'Buildings bought with faith',
    // CvCity.cpp 12371-12382, 4728; Buildings.csv, FaithCost and UnlockedByBelief.
    hint: `Cities following the religion can buy these buildings with faith.\nThe building needs a “${columnLabel('Buildings', 'FaithCost')}” and “${columnLabel('Buildings', 'UnlockedByBelief')}” on. Cathedrals, Mosques and Pagodas each allow their own. In the game only the religious buildings, the University, the Wat, the Public School and the Research Lab have both.`,
    describe: (_row, value) => `${value('BuildingClassType')} can be bought with faith`,
  },
  {
    table: 'Belief_EraFaithUnitPurchase',
    add: 'Add an era',
    label: 'Units bought with faith from an era',
    hint: `Land military units of this era. New ones need “${columnLabel('Units', 'FaithCost')}” and “${columnLabel('Units', 'RequiresFaithPurchaseEnabled')}” on.\nThe era is that of the unit’s technology; a unit that needs none counts as Ancient. Holy Warriors lists the Ancient to Renaissance eras.`,
    columns: [{ column: 'EraType', label: 'Era' }],
    describe: (_row, value) => `${value('EraType')} units can be bought with faith`,
  },
  // Lists worded from CvBeliefClasses.cpp, CvCity::UpdateReligion, CvPlayer culture and faith from religion.
  {
    table: 'Belief_CityYieldChanges',
    add: 'Add a yield',
    label: 'Yields in every city that follows it',
    hint: 'For each city whose main religion has this belief. God of Craftsmen: +1 Production.\nOnly once the city has as many citizens as “Only in cities with at least this many citizens” asks.',
  },
  {
    table: 'Belief_HolyCityYieldChanges',
    add: 'Add a yield',
    label: 'Culture or faith for the founder',
    // CvPlayer.cpp 9396, 10054.
    hint: 'Each turn, however many followers there are. Other yields than culture and faith do nothing.\nThe player who founded the religion gets it. No belief of the game uses it.',
    columns: [someYields(['YIELD_CULTURE', 'YIELD_FAITH'], 'the game reads only culture and faith in this list: every other yield gives nothing.')],
  },
  {
    table: 'Belief_MaxYieldModifierPerFollower',
    add: 'Add a yield',
    label: 'Percent bonus for each follower in the city',
    // CvCity.cpp 9249-9254.
    hint: '1% more for each follower, up to the most given. Only food, production, gold and science work.\nFor a city whose main religion has this belief. Religious Community: Production, up to 15%.',
    columns: [someYields(CITY_RATE_YIELDS, cityRateWhy()), { column: 'Max', label: 'Most, in percent' }],
  },
  {
    table: 'Belief_ResourceHappiness',
    add: 'Add a resource',
    noEffect: 'the game reads it but nothing gives the happiness',
    label: 'Happiness from resources',
    hint: 'Does nothing, as far as is known: the game reads it but never gives the happiness. No belief of the game uses it.',
    columns: [{ column: 'HappinessChange', label: 'Happiness' }],
  },
  {
    table: 'Belief_ResourceQuantityModifiers',
    add: 'Add a resource',
    noEffect: 'the game reads it but nothing uses it',
    label: 'More of a resource',
    hint: 'Does nothing, as far as is known: nothing in the game’s code uses this list. No belief of the game has one.',
    columns: [{ column: 'ResourceQuantityModifier', label: 'Percent' }],
  },
  {
    table: 'Belief_YieldChangeAnySpecialist',
    add: 'Add a yield',
    label: 'Yields in cities with a specialist',
    hint: 'Once for each city with a specialist, not once for each specialist.\nFor cities that follow the religion. Guruship: +2 Production.',
  },
  {
    table: 'Belief_YieldChangeNaturalWonder',
    add: 'Add a yield',
    label: 'Yields from natural wonders',
    hint: 'Yield added to each natural wonder tile worked by a city that follows the religion. One with Nature: +4 Faith.',
  },
  {
    table: 'Belief_YieldChangePerForeignCity',
    add: 'Add a yield',
    label: 'Yields for each foreign city that follows it',
    // CvPlayer.cpp 9398-9401, 10056-10059; CvReligionClasses.cpp 2446-2471.
    hint: 'For the founder, each turn, for each such city of another player. Only culture and faith work. Pilgrimage: +2 Faith.',
    columns: [someYields(['YIELD_CULTURE', 'YIELD_FAITH'], 'the game reads only culture and faith in this list: every other yield gives nothing.')],
  },
  {
    table: 'Belief_YieldChangePerXForeignFollowers',
    add: 'Add a yield',
    label: 'Yields for followers in foreign cities',
    // CvPlayer.cpp 9404-9411 (culture: followers / number), 10062-10069 (faith: number / followers).
    hint: 'The founder gets 1 Culture for every this many followers abroad. Use culture only.\nWorld Church: 1 Culture for every 5, each turn. With faith the game divides the other way round (this number by the followers), which gives almost nothing.',
    columns: [someYields(['YIELD_CULTURE'], 'only culture works in this list: faith gives almost nothing, less the more followers there are, and the game ignores every other yield.'), { column: 'ForeignFollowers', label: 'Followers for each 1' }],
  },
  {
    table: 'Belief_YieldChangeTradeRoute',
    add: 'Add a yield',
    label: 'Yields in cities connected to the capital',
    // CvCity.cpp 6296-6303 (IsRouteToCapitalConnected).
    hint: 'For cities joined to the capital by roads or harbours, not by a trade route.\nThe city must follow the religion too. Messenger of the Gods: +2 Science.',
  },
  {
    table: 'Belief_YieldChangeWorldWonder',
    add: 'Add a yield',
    label: 'Yields from world wonders',
    hint: 'Yield added for each world wonder in a city that follows the religion. Divine Inspiration: +2 Faith.',
  },
  {
    table: 'Belief_YieldModifierNaturalWonder',
    add: 'Add a yield',
    label: 'Percent bonus from natural wonders',
    // CvPlot.cpp 6963-6997; every natural wonder replaces the land's yield (Features.YieldNotAdditive).
    hint: 'For each natural wonder tile a city that follows the religion works. Only above 0 counts.\nThe yield of the tile grows by this percent. No belief of the game uses it.',
    columns: [{ column: 'Yield', label: 'Percent' }],
  },
];

/** Base values the hints above cite (checked by tests/cited-values.test.ts). */
export const CITED: CitedValue[] = [
  { table: 'Belief_TerrainYieldChanges', type: 'BELIEF_DESERT_FOLKLORE', column: 'Yield', value: 1, where: { TerrainType: 'TERRAIN_DESERT', YieldType: 'YIELD_FAITH' } },
  { table: 'Belief_FeatureYieldChanges', type: 'BELIEF_SACRED_PATH', column: 'Yield', value: 1, where: { FeatureType: 'FEATURE_JUNGLE', YieldType: 'YIELD_CULTURE' } },
  { table: 'Belief_ResourceYieldChanges', type: 'BELIEF_FORMAL_LITURGY', column: 'Yield', value: 1, where: { ResourceType: 'RESOURCE_GOLD', YieldType: 'YIELD_FAITH' } },
  { table: 'Belief_ImprovementYieldChanges', type: 'BELIEF_STONE_CIRCLES', column: 'Yield', value: 2, where: { ImprovementType: 'IMPROVEMENT_QUARRY', YieldType: 'YIELD_FAITH' } },
  { table: 'Belief_BuildingClassYieldChanges', type: 'BELIEF_ANCESTOR_WORSHIP', column: 'YieldChange', value: 1, where: { BuildingClassType: 'BUILDINGCLASS_SHRINE', YieldType: 'YIELD_CULTURE' } },
  { table: 'Belief_BuildingClassHappiness', type: 'BELIEF_PEACE_GARDENS', column: 'Happiness', value: 2, where: { BuildingClassType: 'BUILDINGCLASS_GARDEN' } },
  { table: 'Belief_BuildingClassTourism', type: 'BELIEF_RELIGIOUS_ART', column: 'Tourism', value: 5, where: { BuildingClassType: 'BUILDINGCLASS_HERMITAGE' } },
  { table: 'Belief_BuildingClassFaithPurchase', type: 'BELIEF_CATHEDRALS', column: 'BuildingClassType', value: 'BUILDINGCLASS_CATHEDRAL' },
  { table: 'Belief_BuildingClassFaithPurchase', type: 'BELIEF_MOSQUES', column: 'BuildingClassType', value: 'BUILDINGCLASS_MOSQUE' },
  { table: 'Belief_BuildingClassFaithPurchase', type: 'BELIEF_PAGODAS', column: 'BuildingClassType', value: 'BUILDINGCLASS_PAGODA' },
  { table: 'Belief_EraFaithUnitPurchase', type: 'BELIEF_HOLY_WARRIORS', column: 'EraType', value: 'ERA_ANCIENT' },
  { table: 'Belief_EraFaithUnitPurchase', type: 'BELIEF_HOLY_WARRIORS', column: 'EraType', value: 'ERA_RENAISSANCE' },
  { table: 'Belief_CityYieldChanges', type: 'BELIEF_GOD_CRAFTSMEN', column: 'Yield', value: 1, where: { YieldType: 'YIELD_PRODUCTION' }, hint: 'child:Belief_CityYieldChanges', shown: 'God of Craftsmen: +1 Production' },
  { table: 'Belief_MaxYieldModifierPerFollower', type: 'BELIEF_RELIGIOUS_COMMUNITY', column: 'Max', value: 15, where: { YieldType: 'YIELD_PRODUCTION' }, hint: 'child:Belief_MaxYieldModifierPerFollower', shown: 'Production, up to 15%' },
  { table: 'Belief_YieldChangeAnySpecialist', type: 'BELIEF_GURUSHIP', column: 'Yield', value: 2, where: { YieldType: 'YIELD_PRODUCTION' }, hint: 'child:Belief_YieldChangeAnySpecialist', shown: 'Guruship: +2 Production' },
  { table: 'Belief_YieldChangeNaturalWonder', type: 'BELIEF_ONE_WITH_NATURE', column: 'Yield', value: 4, where: { YieldType: 'YIELD_FAITH' }, hint: 'child:Belief_YieldChangeNaturalWonder', shown: 'One with Nature: +4 Faith' },
  { table: 'Belief_YieldChangePerForeignCity', type: 'BELIEF_PILGRIMAGE', column: 'Yield', value: 2, where: { YieldType: 'YIELD_FAITH' }, hint: 'child:Belief_YieldChangePerForeignCity', shown: 'Pilgrimage: +2 Faith' },
  { table: 'Belief_YieldChangePerXForeignFollowers', type: 'BELIEF_WORLD_CHURCH', column: 'ForeignFollowers', value: 5, where: { YieldType: 'YIELD_CULTURE' }, hint: 'child:Belief_YieldChangePerXForeignFollowers', shown: '1 Culture for every 5' },
  { table: 'Belief_YieldChangeTradeRoute', type: 'BELIEF_MESSENGER_GODS', column: 'Yield', value: 2, where: { YieldType: 'YIELD_SCIENCE' }, hint: 'child:Belief_YieldChangeTradeRoute', shown: 'Messenger of the Gods: +2 Science' },
  { table: 'Belief_YieldChangeWorldWonder', type: 'BELIEF_DIVINE_INSPIRATION', column: 'Yield', value: 2, where: { YieldType: 'YIELD_FAITH' }, hint: 'child:Belief_YieldChangeWorldWonder', shown: 'Divine Inspiration: +2 Faith' },
];
