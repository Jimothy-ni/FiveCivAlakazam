/**
 * Policy child tables, worded by hand. Every other copied Policy_* table has a generic
 * spec made from its CSV header (./index.ts). Policy_PrereqPolicies is not copied from
 * the policy a new one is based on (src/core/schema/cloneCoverage.ts), so it is a
 * whole spec here: the policy editor's "Requires".
 */

import { signedNumber, faster, severalOf } from '../../format';
import type { ChildRow } from '../../types';
import type { CitedValue } from '../tableFields/types';
import { POLICIES } from '../tableFields/choices';
import { HURRIES, HURRY_GOLD_ONLY, HURRY_LIMIT_WHY } from '../hurries';
import { WORDS } from '../../vocabulary';
import type { ChildTableSpecPatch } from './types';
import { promotionReachesNoUnit, readsOnly } from './technologies';
import { allYieldsBut, CITY_RATE_YIELDS, cityRateWhy, someYields } from './someYields';

const yieldIn = (where: string) => (row: ChildRow, value: (c: string) => string) => `${signedNumber(row.Yield ?? row.YieldChange)} ${value('YieldType')} ${where}`;

export const CHILD_TABLES: ChildTableSpecPatch[] = [
  {
    table: 'Policy_PrereqPolicies',
    add: 'Add a policy',
    parent: 'PolicyType',
    kinds: ['policy'],
    key: ['PrereqPolicy'],
    role: 'effect',
    label: 'Requires',
    hint: 'Policies that must all be adopted first. For example, Collective Rule requires Republic.\nThe game’s policies require only ones of their own branch.',
    columns: [{ column: 'PrereqPolicy', label: 'Policy', kind: 'ref', ref: POLICIES, refTable: 'Policies' }],
    describe: (_row, value) => `Requires ${value('PrereqPolicy')}`,
  },
  {
    // CvPlayerPolicies::CanAdoptPolicy; docs/reference/game-code/ability-and-improvement-lists.md.
    table: 'Policy_PrereqORPolicies',
    add: 'Add a policy',
    parent: 'PolicyType',
    kinds: ['policy'],
    key: ['PrereqPolicy'],
    role: 'effect',
    label: 'Or requires one of these',
    hint: 'At least one of these must be adopted first. Only three are read.\nThey come besides the policies it requires, and may be of any branch. Computer players do not plan for it, and the policy screen may not show it.',
    columns: [{ column: 'PrereqPolicy', label: 'Policy', kind: 'ref', ref: POLICIES, refTable: 'Policies' }],
    describe: (_row, value) => `Or requires ${value('PrereqPolicy')}`,
    rowsWarning: readsOnly('NUM_OR_TECH_PREREQS'), // CvPolicyClasses.cpp 2902
    rowWarning: (row, item) => {
      const policy = typeof row.PrereqPolicy === 'string' ? row.PrereqPolicy : '';
      if (!policy) return undefined;
      if (policy === item.ownType) return 'a policy cannot require itself.';
      if (item.endRows('Policy_PrereqPolicies').some((r) => r.PrereqPolicy === policy)) return 'it already requires this policy, so listing it here changes nothing.';
      return undefined;
    },
  },
  {
    table: 'Policy_BuildingClassHappiness',
    add: 'Add a building',
    label: 'Happiness from buildings',
    hint: 'For each of these buildings. It counts only up to the number of citizens in the city.\nSuch happiness from all sources counts together for that limit. Naval Tradition: +1 from each Harbor, Seaport and Lighthouse.',
    columns: [{ column: 'Happiness', label: 'Happiness' }],
    describe: (row, value) => `${signedNumber(row.Happiness)} happiness from each ${value('BuildingClassType')}`,
  },
  {
    table: 'Policy_BuildingClassYieldChanges',
    add: 'Add a yield',
    label: 'Yields from buildings',
    hint: 'Yield added to each of these buildings.\nOrganized Religion: +1 Faith from Shrines and Temples. For culture, use “Culture from buildings”.',
    columns: [someYields(allYieldsBut('YIELD_CULTURE'), 'the game ignores culture in this list. Use “Culture from buildings” for it.'), { column: 'YieldChange', label: 'Amount' }],
    describe: (row, value) => `${signedNumber(row.YieldChange)} ${value('YieldType')} from each ${value('BuildingClassType')}`,
  },
  {
    table: 'Policy_CityYieldChanges',
    add: 'Add a yield',
    label: 'Yields in every city',
    hint: 'Yield added to every city. Republic: +1 Production.',
    columns: [{ column: 'Yield', label: 'Amount' }],
    describe: yieldIn('in every city'),
  },
  {
    table: 'Policy_CapitalYieldChanges',
    add: 'Add a yield',
    label: 'Yields in the capital',
    hint: 'Yield added to the capital. Landed Elite: +2 Food.',
    columns: [{ column: 'Yield', label: 'Amount' }],
    describe: yieldIn('in the capital'),
  },
  {
    table: 'Policy_ImprovementYieldChanges',
    add: 'Add a yield',
    label: 'Yields from improvements',
    hint: 'Yield added to each worked tile with this improvement. Free Thought: +1 Science from Trading Posts.',
    bulk: { kind: 'amounts', target: 'ImprovementType', amount: 'Yield', summary: 'Set a yield for several improvements' },
    columns: [{ column: 'Yield', label: 'Amount' }],
    describe: (row, value) => `${signedNumber(row.Yield)} ${value('YieldType')} from each ${value('ImprovementType')}`,
  },
  {
    table: 'Policy_BuildingClassProductionModifiers',
    add: 'Add a building',
    label: 'Faster production of buildings',
    hint: 'Cities build these buildings faster by this percent. Piety: Shrines and Temples 100% faster.',
    columns: [{ column: 'ProductionModifier', label: 'Faster by', kind: 'percent' }],
    describe: (row, value) => `Builds ${value('BuildingClassType')} ${faster(row.ProductionModifier)}`,
  },
  {
    table: 'Policy_FreeUnitClasses',
    make: 'unit',
    add: 'Add a unit',
    label: 'Free units',
    hint: 'Units given in the capital when the policy is adopted.\nAlso turn on “Gives its free units and Great People”, or none come. Warrior Code: a Great General.',
    columns: [{ column: 'Count', label: 'How many' }],
    describe: (row, value) => `${row.Count ?? 1} free ${Number(row.Count ?? 1) === 1 ? value('UnitClassType') : severalOf(value('UnitClassType'))}`,
  },
  {
    table: 'Policy_FreePromotions',
    make: 'promotion',
    add: 'Add a promotion',
    label: 'Promotion your units get',
    hint: 'Your units of a type that may take it get it, old and new. Discipline: a bonus next to other units.',
    describe: (_row, value) => `Units that can take it get ${value('PromotionType')}`,
    rowWarning: promotionReachesNoUnit,
  },
  // Lists worded from CvPolicyClasses.cpp, CvPlayer::processPolicies, CvCity.
  {
    table: 'Policy_BuildingClassCultureChanges',
    add: 'Add a building',
    label: 'Culture from buildings',
    hint: 'Culture each of these buildings gives each turn, in every city that has one. Tradition: +3 Culture from the Palace.',
    columns: [{ column: 'CultureChange', label: 'Culture' }],
  },
  {
    table: 'Policy_BuildingClassTourismModifiers',
    add: 'Add a building',
    label: 'Percent more tourism with a building',
    hint: 'For each city with the building. Media Culture: +34% with a Broadcast Tower.\nA number below 0 only takes from the city’s other tourism bonuses.',
    columns: [{ column: 'TourismModifier', label: 'Percent' }],
  },
  {
    table: 'Policy_BuildingClassYieldModifiers',
    add: 'Add a yield',
    label: 'Percent bonus with a building',
    hint: 'For each city with the building. Only above 0, for food, production, gold and science.\nFree Thought: +17% Science with a University. A number below 0 does nothing in cities that already have the building.',
    columns: [someYields(CITY_RATE_YIELDS, cityRateWhy()), { column: 'YieldMod', label: 'Percent' }],
  },
  {
    table: 'Policy_CapitalYieldModifiers',
    add: 'Add a yield',
    label: 'Percent bonus in the capital',
    hint: 'The capital gets this percent more. Commerce: +25% Gold. Only food, production, gold and science work here.',
    columns: [someYields(CITY_RATE_YIELDS, cityRateWhy()), { column: 'Yield', label: 'Percent' }],
  },
  {
    table: 'Policy_CapitalYieldPerPopChanges',
    add: 'Add a yield',
    label: 'Yield for each citizen in the capital',
    hint: 'Hundredths of the yield for each citizen, rounded down. Monarchy: 50, so 1 Gold for every 2 citizens.',
    columns: [{ column: 'Yield', label: 'Per citizen (hundredths)' }],
  },
  {
    table: 'Policy_CoastalCityYieldChanges',
    add: 'Add a yield',
    label: 'Yields in coastal cities',
    hint: 'Yield added to every coastal city. Maritime Infrastructure: +3 Production.',
  },
  {
    table: 'Policy_Disables',
    add: 'Add a policy',
    label: 'Policies it switches off',
    hint: 'It works one way: for both ways, list each on the other. Only six are read.\nAdopting this policy takes away each of these if the player has it, and none can be adopted while this one is held. No policy of the game uses it.',
  },
  {
    table: 'Policy_Flavors',
    add: 'Add a goal',
    label: WORDS.aiWants,
    hint: 'Higher: they adopt it sooner. With none, they take it last. No effect on you.\nA policy with none is weighed at 0, so they take it only when nothing else is left.',
  },
  {
    table: 'Policy_FreeItems',
    add: 'Add a free item',
    noEffect: 'nothing in the game reads it',
    label: 'Free items',
    hint: 'Does nothing, as far as is known: nothing in the game’s code uses this list. No policy of the game has one.',
    columns: [
      { column: 'SetType', label: 'Set' },
      { column: 'MinItems', label: 'Fewest' },
      { column: 'MaxItems', label: 'Most' },
    ],
  },
  {
    table: 'Policy_FreePromotionUnitCombats',
    add: 'Add a promotion for a combat type',
    noEffect: 'the game loads it wrongly and nothing uses it',
    label: 'Promotion for units of a type',
    hint: 'An entry here does nothing. Use “Promotion your units get” instead.\nThe game loads this list wrongly, so it finds no entry, and nothing in its code would use one. No policy of the game uses it.',
  },
  {
    table: 'Policy_GreatWorkYieldChanges',
    add: 'Add a yield',
    label: 'Extra culture from Great Works',
    hint: 'For each Great Work, each turn. Only culture is read.\nIt comes on top of the usual culture. Creative Expression: +1 Culture.',
    columns: [someYields(['YIELD_CULTURE'], 'the game reads only culture in this list: every other yield gives nothing.')],
  },
  {
    table: 'Policy_HurryModifiers',
    add: 'Add a way of paying',
    label: 'Gold purchase cost change (%)',
    hint: 'Below 0 is cheaper, above 0 dearer, in every city. Mercantilism: -25.\nIt changes buying with gold only. A player’s policies and buildings all add up: at −100% everything costs nothing, and below that buying pays the player.',
    columns: [
      { column: 'HurryType', label: 'Paid with', kind: 'ref', ref: HURRY_GOLD_ONLY, limit: { of: HURRIES, why: HURRY_LIMIT_WHY } },
      { column: 'HurryCostModifier', label: 'Cost change, in percent' },
    ],
  },
  {
    table: 'Policy_ImprovementCultureChanges',
    add: 'Add an improvement',
    label: 'Culture from improvements',
    hint: 'Culture added to each of your tiles with this improvement. New Deal: +4 Culture on Landmarks.',
    bulk: { kind: 'amounts', target: 'ImprovementType', amount: 'CultureChange', summary: 'Set culture for several improvements' },
    columns: [{ column: 'CultureChange', label: 'Culture' }],
  },
  {
    table: 'Policy_SpecialistExtraYields',
    add: 'Add a yield',
    label: 'Extra yields from every specialist',
    hint: 'For each specialist in every city. Only food, production, gold and science work. Secularism: +2 Science.',
    columns: [someYields(CITY_RATE_YIELDS, cityRateWhy())],
  },
  {
    table: 'Policy_TourismOnUnitCreation',
    add: 'Add a unit',
    label: 'Tourism when a unit is made',
    hint: 'Added at once with every civilization you have met. Futurism: 250.\nFuturism has Great Writers, Great Artists and Great Musicians.',
  },
  {
    table: 'Policy_UnitCombatFreeExperiences',
    add: 'Add a combat type',
    label: 'Experience for new units of a type',
    hint: 'New units of that type trained in any of your cities start with this much. No policy of the game uses it.',
    columns: [{ column: 'FreeExperience', label: 'Experience' }],
  },
  {
    table: 'Policy_UnitCombatProductionModifiers',
    add: 'Add a combat type',
    label: 'Faster production of combat types',
    hint: 'Every city builds units of that type faster by this percent. Warrior Code: melee units 15% faster.',
    columns: [{ column: 'ProductionModifier', label: 'Faster by (percent)' }],
  },
  {
    table: 'Policy_ValidSpecialists',
    add: 'Add a specialist',
    noEffect: 'the game reads it but nothing uses it',
    label: 'Specialists it allows',
    hint: 'Does nothing, as far as is known: nothing in the game’s code uses this list. No policy of the game has one.',
  },
  {
    table: 'Policy_YieldModifiers',
    add: 'Add a yield',
    label: 'Percent bonus in every city',
    hint: 'For every city you own. Only food, production, gold and science work. No policy of the game uses it.',
    columns: [someYields(CITY_RATE_YIELDS, cityRateWhy()), { column: 'Yield', label: 'Percent' }],
  },
];

/** Base values the hints above cite (checked by tests/cited-values.test.ts). */
export const CITED: CitedValue[] = [
  { table: 'Policy_PrereqPolicies', type: 'POLICY_COLLECTIVE_RULE', column: 'PrereqPolicy', value: 'POLICY_REPUBLIC' },
  { table: 'Policy_BuildingClassHappiness', type: 'POLICY_NAVAL_TRADITION', column: 'Happiness', value: 1, where: { BuildingClassType: 'BUILDINGCLASS_HARBOR' } },
  { table: 'Policy_BuildingClassHappiness', type: 'POLICY_NAVAL_TRADITION', column: 'Happiness', value: 1, where: { BuildingClassType: 'BUILDINGCLASS_SEAPORT' } },
  { table: 'Policy_BuildingClassHappiness', type: 'POLICY_NAVAL_TRADITION', column: 'Happiness', value: 1, where: { BuildingClassType: 'BUILDINGCLASS_LIGHTHOUSE' } },
  { table: 'Policy_BuildingClassYieldChanges', type: 'POLICY_ORGANIZED_RELIGION', column: 'YieldChange', value: 1, where: { BuildingClassType: 'BUILDINGCLASS_SHRINE', YieldType: 'YIELD_FAITH' } },
  { table: 'Policy_BuildingClassYieldChanges', type: 'POLICY_ORGANIZED_RELIGION', column: 'YieldChange', value: 1, where: { BuildingClassType: 'BUILDINGCLASS_TEMPLE', YieldType: 'YIELD_FAITH' } },
  { table: 'Policy_CityYieldChanges', type: 'POLICY_REPUBLIC', column: 'Yield', value: 1, where: { YieldType: 'YIELD_PRODUCTION' } },
  { table: 'Policy_CapitalYieldChanges', type: 'POLICY_LANDED_ELITE', column: 'Yield', value: 2, where: { YieldType: 'YIELD_FOOD' } },
  { table: 'Policy_ImprovementYieldChanges', type: 'POLICY_FREE_THOUGHT', column: 'Yield', value: 1, where: { ImprovementType: 'IMPROVEMENT_TRADING_POST', YieldType: 'YIELD_SCIENCE' } },
  { table: 'Policy_BuildingClassProductionModifiers', type: 'POLICY_PIETY', column: 'ProductionModifier', value: 100, where: { BuildingClassType: 'BUILDINGCLASS_SHRINE' } },
  { table: 'Policy_BuildingClassProductionModifiers', type: 'POLICY_PIETY', column: 'ProductionModifier', value: 100, where: { BuildingClassType: 'BUILDINGCLASS_TEMPLE' } },
  { table: 'Policy_FreeUnitClasses', type: 'POLICY_WARRIOR_CODE', column: 'UnitClassType', value: 'UNITCLASS_GREAT_GENERAL' },
  { table: 'Policy_FreePromotions', type: 'POLICY_DISCIPLINE', column: 'PromotionType', value: 'PROMOTION_ADJACENT_BONUS' },
  // Hints of the lists the seed labelled from the table name.
  { table: 'Policy_BuildingClassCultureChanges', type: 'POLICY_TRADITION', column: 'CultureChange', value: 3, where: { BuildingClassType: 'BUILDINGCLASS_PALACE' }, hint: 'child:Policy_BuildingClassCultureChanges', shown: 'Tradition: +3 Culture' },
  { table: 'Policy_BuildingClassTourismModifiers', type: 'POLICY_MEDIA_CULTURE', column: 'TourismModifier', value: 34, where: { BuildingClassType: 'BUILDINGCLASS_BROADCAST_TOWER' }, hint: 'child:Policy_BuildingClassTourismModifiers', shown: '+34%' },
  { table: 'Policy_BuildingClassYieldModifiers', type: 'POLICY_FREE_THOUGHT', column: 'YieldMod', value: 17, where: { BuildingClassType: 'BUILDINGCLASS_UNIVERSITY', YieldType: 'YIELD_SCIENCE' }, hint: 'child:Policy_BuildingClassYieldModifiers', shown: '+17% Science' },
  { table: 'Policy_CapitalYieldModifiers', type: 'POLICY_COMMERCE', column: 'Yield', value: 25, where: { YieldType: 'YIELD_GOLD' }, hint: 'child:Policy_CapitalYieldModifiers', shown: 'Commerce: +25% Gold' },
  { table: 'Policy_CapitalYieldPerPopChanges', type: 'POLICY_MONARCHY', column: 'Yield', value: 50, where: { YieldType: 'YIELD_GOLD' }, hint: 'child:Policy_CapitalYieldPerPopChanges', shown: 'Monarchy: 50' },
  { table: 'Policy_CoastalCityYieldChanges', type: 'POLICY_MARITIME_INFRASTRUCTURE', column: 'Yield', value: 3, where: { YieldType: 'YIELD_PRODUCTION' }, hint: 'child:Policy_CoastalCityYieldChanges', shown: '+3 Production' },
  { table: 'Policy_GreatWorkYieldChanges', type: 'POLICY_CREATIVE_EXPRESSION', column: 'Yield', value: 1, where: { YieldType: 'YIELD_CULTURE' }, hint: 'child:Policy_GreatWorkYieldChanges', shown: '+1 Culture' },
  { table: 'Policy_HurryModifiers', type: 'POLICY_MERCANTILISM', column: 'HurryCostModifier', value: -25, where: { HurryType: 'HURRY_GOLD' }, hint: 'child:Policy_HurryModifiers', shown: 'Mercantilism: -25' },
  { table: 'Policy_ImprovementCultureChanges', type: 'POLICY_NEW_DEAL', column: 'CultureChange', value: 4, where: { ImprovementType: 'IMPROVEMENT_LANDMARK' }, hint: 'child:Policy_ImprovementCultureChanges', shown: '+4 Culture on Landmarks' },
  { table: 'Policy_SpecialistExtraYields', type: 'POLICY_SECULARISM', column: 'Yield', value: 2, where: { YieldType: 'YIELD_SCIENCE' }, hint: 'child:Policy_SpecialistExtraYields', shown: 'Secularism: +2 Science' },
  { table: 'Policy_TourismOnUnitCreation', type: 'POLICY_FUTURISM', column: 'Tourism', value: 250, where: { UnitClassType: 'UNITCLASS_WRITER' }, hint: 'child:Policy_TourismOnUnitCreation', shown: 'Futurism: 250' },
  { table: 'Policy_TourismOnUnitCreation', type: 'POLICY_FUTURISM', column: 'Tourism', value: 250, where: { UnitClassType: 'UNITCLASS_ARTIST' } },
  { table: 'Policy_TourismOnUnitCreation', type: 'POLICY_FUTURISM', column: 'Tourism', value: 250, where: { UnitClassType: 'UNITCLASS_MUSICIAN' } },
  { table: 'Policy_UnitCombatProductionModifiers', type: 'POLICY_WARRIOR_CODE', column: 'ProductionModifier', value: 15, where: { UnitCombatType: 'UNITCOMBAT_MELEE' }, hint: 'child:Policy_UnitCombatProductionModifiers', shown: 'melee units 15%' },
];
