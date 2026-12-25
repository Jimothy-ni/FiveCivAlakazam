/**
 * The computer players' lists (docs/reference/game-code/setup-lists-and-strategies.md, "How the computer plays"):
 * what a strategy adds to a player's and its cities' goals while it is on, how a leader's personality moves its trigger
 * number, the victory plans' pull and leanings, a city role's goals and the yields its workers aim for, the places of an
 * army, and the unique abilities that build a kind of carried unit faster. Only a change to the game's rows edits them
 * (the rows are code: tweaks.ts), and a leaning of this mod's own writes the first two (aiLeanings.ts).
 *
 * How the game applies them:
 * - a strategy's player list goes to the player's choices of technologies, policies and wonders, its city list to every
 *   city's choice of what to build (CvFlavorManager.cpp 307-341, 482-497; recipients CvPlayer.cpp 1155-1165, CvCity.cpp
 *   962-966), added when it goes on and taken away when it goes off (CvEconomicAI.cpp 775-813, CvMilitaryAI.cpp
 *   2600-2640, CvCityStrategyAI.cpp 1335-1390); a total below 0 counts as 0 when the choices are scored;
 * - a strategy's personality list adds the leader's goal × its number to the trigger number, for the few tests that read
 *   it (EconomicAIHelpers::GetWeightThresholdModifier, CvEconomicAI.cpp 2721-2734, and its military and city siblings);
 * - a victory plan's pull is multiplied by the leader's own goals to choose the plan (CvGrandStrategyAI.cpp 744-760); its
 *   leanings are added to the leader's goals wherever the code asks for them while it is the active plan (763-773);
 *   its yields weigh the city roles (CvCitySpecializationAI.cpp 480-490, 600-620);
 * - a city role's goals are added to the city's while it has the role (CvCityStrategyAI.cpp 479-510); its yields are
 *   the yield per worked tile (in hundredths) below which workers favour improvements that raise it (1571-1578,
 *   CvBuilderTaskingAI.cpp 2150-2200);
 * - an army's places are filled by units whose roles include the place's first or second role, first come first
 *   served; a needed place no unit fills keeps the army from setting out (CvMilitaryAI.cpp 4820-4890).
 */

import { signedNumber, faster } from '../../format';
import type { ChildColumnSpec, ChildTableSpecPatch } from './types';
import type { ChildRow } from '../../types';
import { FLAVORS, UNIT_AIS, YIELDS } from '../tableFields/choices';
import { DB_CIVILIZATIONS, DB_TRAITS } from '../civ5db.generated';
import type { CitedValue } from '../tableFields/types';
import { POSITION_LABELS } from '../aiStrategies';
import { PLACED_LISTS } from '../baseRows';

const goal: ChildColumnSpec = { column: 'FlavorType', label: 'Goal', kind: 'ref', ref: FLAVORS, refTable: 'Flavors' };
/** A goal's number added while a strategy is on: may take a goal away (below 0), as the game's own lists do. */
const amount = (label = 'How much more (or less, below 0)'): ChildColumnSpec => ({ column: 'Flavor', label, kind: 'number', min: -1000 });

/** The lists a strategy table has, by table name: what it adds while on (the player's, its cities'), and the personality list. */
function strategyLists(prefix: 'AIEconomicStrategy' | 'AIMilitaryStrategy'): ChildTableSpecPatch[] {
  const parent = `${prefix}Type`;
  // A leaning of this mod's own keeps its lists under the economic tables' names, whichever table it is written to.
  const kinds: ChildTableSpecPatch['kinds'] = prefix === 'AIEconomicStrategy' ? ['tweak', 'aiLeaning'] : ['tweak'];
  return [
    {
      table: `${prefix}_Player_Flavors`,
      parent,
      kinds,
      key: ['FlavorType'],
      role: 'effect',
      present: 'flavours',
      add: 'Add a goal',
      label: 'While it is on, the player leans towards',
      hint:
        'What its research, policies and wonders lean towards. Below 0 leans away; 5 is a clear lean.\nThey are added to the player’s own goals, and taken away when it goes off. The game’s leaders have goals of 0 to 12, each moved by up to 2 at random in a game. While at war the game adds 15 to Offence, and in a happiness crisis 250 to Happiness. On you it only changes which technologies your advisors recommend.',
      columns: [goal, amount()],
      describe: (row, value) => `${value('FlavorType')} ${signedNumber(row.Flavor)}`,
    },
    {
      table: `${prefix}_City_Flavors`,
      parent,
      kinds,
      key: ['FlavorType'],
      role: 'effect',
      present: 'flavours',
      add: 'Add a goal',
      label: 'While it is on, its cities lean towards',
      hint:
        'What its cities’ buildings, units and projects lean towards. Below 0 leans away.\nAdded to the goals of every city of the player, also one founded later, and taken away when it goes off. In your own cities it steers only puppets, automated cities and what the advisors recommend.',
      columns: [goal, amount()],
      describe: (row, value) => `${value('FlavorType')} ${signedNumber(row.Flavor)} in its cities`,
    },
    {
      table: `${prefix}_PersonalityFlavorThresholdMods`,
      parent,
      kinds: ['tweak'],
      key: ['FlavorType'],
      role: 'effect',
      present: 'flavours',
      add: 'Add a goal',
      label: 'How the leader’s personality moves its trigger number',
      hint:
        `Moves the trigger number for leaders who care about a goal, so they switch it on earlier or later than others.\nThe leader’s own value for the goal, times this number, is added to the trigger number${prefix === 'AIEconomicStrategy' ? /* CvEconomicAI.cpp 3184-3190 */ ' (for “Needs happiness” it is divided by the trigger number instead)' : ''}. Only the few tests that read a trigger number read this list; the note at the top of “When it is on” says whether this one does.`,
      columns: [goal, amount('Added per point of the leader’s goal')],
      describe: (row, value) => `${signedNumber(row.Flavor)} per point of the leader’s ${value('FlavorType')}`,
    },
  ];
}

/** Every trait (unique ability) in words, with its civilization. */
const TRAIT_CHOICES = { options: DB_TRAITS.map((t) => ({ value: t.type, label: `${t.label} (${DB_CIVILIZATIONS.find((c) => c.type === t.civ)?.label ?? 'no civilization'})` })) };
const POSITION_CHOICES = { options: Object.entries(POSITION_LABELS).map(([value, label]) => ({ value, label })) };

export const CHILD_TABLES: ChildTableSpecPatch[] = [
  ...strategyLists('AIEconomicStrategy'),
  ...strategyLists('AIMilitaryStrategy'),
  {
    table: 'AICityStrategy_Flavors',
    parent: 'AICityStrategyType',
    kinds: ['tweak'],
    key: ['FlavorType'],
    role: 'effect',
    present: 'flavours',
    add: 'Add a goal',
    label: 'While it is on, the city leans towards',
    hint: 'What the city’s buildings, units and projects lean towards. Below 0 leans away.\nAdded to the city’s own goals, and taken away when it goes off. In your own cities it steers only puppets, automated cities and what the advisors recommend.',
    columns: [goal, amount()],
    describe: (row, value) => `${value('FlavorType')} ${signedNumber(row.Flavor)}`,
  },
  {
    table: 'AICityStrategy_PersonalityFlavorThresholdMods',
    parent: 'AICityStrategyType',
    kinds: ['tweak'],
    key: ['FlavorType'],
    role: 'effect',
    present: 'flavours',
    add: 'Add a goal',
    label: 'How the leader’s personality moves its trigger number',
    hint:
      'Moves the trigger number for leaders who care about a goal, so they switch it on earlier or later than others.\nThe leader’s own value for the goal, times this number, is added to the trigger number. Only the few tests that read a trigger number read this list; the note at the top of “When it is on” says whether this one does.',
    columns: [goal, amount('Added per point of the leader’s goal')],
    describe: (row, value) => `${signedNumber(row.Flavor)} per point of the leader’s ${value('FlavorType')}`,
  },
  // The four victory plans (CvGrandStrategyAI.cpp).
  {
    table: 'AIGrandStrategy_Flavors',
    parent: 'AIGrandStrategyType',
    kinds: ['tweak'],
    key: ['FlavorType'],
    role: 'effect',
    present: 'flavours',
    add: 'Add a goal',
    label: 'How strongly a leader’s personality pulls towards it',
    hint:
      'A leader with high values for the goals here is likelier to choose this plan.\nEach turn a computer player scores the four victory plans. The score is each number here times the leader’s own value for that goal, added up, plus the plan’s own situation in the game, a random 0 to 50, and 50 for the plan it already follows. A plan loses some of its score for every rival it thinks follows the same plan. It follows the highest for at least 10 turns. The domination plan has Offence 9, culture Culture 10, diplomatic Diplomacy 10, science Spaceship 13. An Offence goal also makes the plan count as a military one when a computer player gives its cities their roles.',
    columns: [goal, { column: 'Flavor', label: 'Weight', kind: 'number', min: 0 }],
    describe: (row, value) => `${value('FlavorType')} × ${Number(row.Flavor ?? 0)}`,
  },
  {
    table: 'AIGrandStrategy_FlavorMods',
    parent: 'AIGrandStrategyType',
    kinds: ['tweak'],
    key: ['FlavorType'],
    role: 'effect',
    present: 'flavours',
    add: 'Add a goal',
    label: 'While going for it, the leader leans towards',
    hint:
      'Added to the leader’s own goals while this is its plan.\nThey steer its diplomacy, its wars, the sites it settles, its research, its policies and its spies. A goal never goes below 0. The culture plan has Culture +2 and Wonder +2, Expansion and Spaceship -2; the science plan has Religion -5.',
    columns: [goal, amount('How much more (or less)')],
    describe: (row, value) => `${value('FlavorType')} ${signedNumber(row.Flavor)}`,
  },
  {
    table: 'AIGrandStrategy_Yields',
    parent: 'AIGrandStrategyType',
    kinds: ['tweak'],
    key: ['YieldType'],
    role: 'effect',
    present: 'yieldGrid',
    add: 'Add a yield',
    label: 'Which city roles it wants more of',
    hint:
      'Food is for settler cities, gold for gold cities, science for science cities.\nThe number is added to how much it wants such cities while this is its plan. Production goes to army cities if the plan’s pull has an Offence goal, else to spaceship cities if it has a Spaceship goal, else nowhere. The domination plan has Production 200; the science plan Science 100 and Production 100.',
    columns: [
      {
        column: 'YieldType',
        label: 'Yield',
        kind: 'ref',
        ref: { options: (YIELDS.options ?? []).filter((o) => ['YIELD_FOOD', 'YIELD_PRODUCTION', 'YIELD_GOLD', 'YIELD_SCIENCE'].includes(o.value)) },
        limit: { of: YIELDS, why: 'the game reads only food, production, gold and science here: no city role is for culture or faith' },
        // (CvCitySpecializationAI.cpp 488-490, 608.)
      },
      { column: 'Yield', label: 'Amount', kind: 'number' },
    ],
    describe: (row, value) => `${value('YieldType')} ${signedNumber(row.Yield)}`,
  },
  // City roles (CitySpecializations).
  {
    table: 'CitySpecialization_Flavors',
    parent: 'CitySpecializationType',
    kinds: ['tweak'],
    key: ['FlavorType'],
    role: 'effect',
    present: 'flavours',
    add: 'Add a goal',
    label: 'A city with this role leans towards',
    hint: 'What a computer player’s city with this role likes to build. Below 0 leans away.\nAdded to the city’s own goals while it has this role: they steer which buildings, units and projects it chooses.',
    columns: [goal, amount()],
    describe: (row, value) => `${value('FlavorType')} ${signedNumber(row.Flavor)}`,
  },
  {
    table: 'CitySpecialization_TargetYields',
    parent: 'CitySpecializationType',
    kinds: ['tweak'],
    key: ['YieldType'],
    role: 'effect',
    present: 'yieldGrid',
    add: 'Add a yield',
    label: 'Yield per tile its workers aim for (in hundredths)',
    hint:
      '233 is 2.33 a tile. Below it, a computer player’s workers improve land for that yield.\nIt is the average of the city’s best tiles. Your own workers follow it too when automated. Most roles aim for 233 Food and 120 Production.',
    columns: [
      { column: 'YieldType', label: 'Yield', kind: 'ref', ref: YIELDS },
      { column: 'Yield', label: 'Hundredths per tile', kind: 'number', min: 0 },
    ],
    describe: (row, value) => `${value('YieldType')}: ${(Number(row.Yield ?? 0) / 100).toFixed(2)} per tile`,
  },
  // An army's places (MultiUnitFormation_SlotEntries): a place may be there twice, so each row is told apart by its place.
  {
    table: 'MultiUnitFormation_SlotEntries',
    parent: 'MultiUnitFormationType',
    kinds: ['tweak'],
    key: [PLACED_LISTS.MultiUnitFormation_SlotEntries!],
    place: PLACED_LISTS.MultiUnitFormation_SlotEntries,
    role: 'effect',
    add: 'Add a place',
    label: 'Places in the army',
    hint:
      'Choose the same role twice if only one fits.\nEach place takes one unit whose roles include its first or second role; a unit goes to the first place it fits, in this order. A needed place no unit can fill keeps the army from setting out, so the attack it is for never happens: check that some unit has one of its roles. 5CAM writes the army’s places again in this order whenever it changes them.',
    columns: [
      { column: PLACED_LISTS.MultiUnitFormation_SlotEntries!, label: 'Place', kind: 'number', min: 1, required: true },
      { column: 'PrimaryUnitType', label: 'Unit role', kind: 'ref', ref: UNIT_AIS, refTable: 'UnitAIInfos', required: true },
      { column: 'SecondaryUnitType', label: 'Or this role', kind: 'ref', ref: UNIT_AIS, refTable: 'UnitAIInfos', required: true },
      { column: 'MultiUnitPositionType', label: 'Where it goes', kind: 'ref', ref: POSITION_CHOICES, refTable: 'MultiUnitPositions', required: true },
      { column: 'RequiredSlot', label: 'Needed before it sets out', kind: 'flag' },
    ],
    describe: (row, value) =>
      `Place ${Number(row[PLACED_LISTS.MultiUnitFormation_SlotEntries!] ?? 0)}: ${[...new Set([value('PrimaryUnitType'), value('SecondaryUnitType')])].join(' or ')}, ${value('MultiUnitPositionType').toLowerCase()}${Number(row.RequiredSlot ?? 0) ? ' (needed)' : ''}`,
  },
  // A kind of carried unit's production bonus by unique ability (SpecialUnit_ProductionTraits; CvPlayer.cpp 7865-7885).
  {
    table: 'SpecialUnit_ProductionTraits',
    parent: 'SpecialUnitType',
    kinds: ['tweak'],
    key: ['TraitType'],
    role: 'effect',
    add: 'Add a unique ability',
    label: 'Built faster with a unique ability',
    hint: 'For a player with this unique ability, by this percent.\nIt counts for every unit of this kind. No kind in the game has one.',
    columns: [
      { column: 'TraitType', label: 'Unique ability', kind: 'ref', ref: TRAIT_CHOICES, refTable: 'Traits' },
      { column: 'Trait', label: 'Faster by (%)', kind: 'number', required: true },
    ],
    describe: (row, value) => `${value('TraitType')}: built ${faster(row.Trait)}`,
  },
];

/** A row of an army's places in words, for checks. */
export function slotRoles(row: ChildRow): string[] {
  return [row.PrimaryUnitType, row.SecondaryUnitType].filter((v): v is string => typeof v === 'string' && v !== '');
}

/** Base values the hints above cite (checked by tests/cited-values.test.ts). */
export const CITED: CitedValue[] = [
  { table: 'AIMilitaryStrategy_Player_Flavors', type: 'MILITARYAISTRATEGY_AT_WAR', column: 'Flavor', value: 15, where: { FlavorType: 'FLAVOR_OFFENSE' }, hint: 'child:AIEconomicStrategy_Player_Flavors', shown: '15 to Offence' },
  { table: 'AIEconomicStrategy_Player_Flavors', type: 'ECONOMICAISTRATEGY_NEED_HAPPINESS_CRITICAL', column: 'Flavor', value: 250, where: { FlavorType: 'FLAVOR_HAPPINESS' }, hint: 'child:AIEconomicStrategy_Player_Flavors', shown: '250 to Happiness' },
  { table: 'AIGrandStrategy_Flavors', type: 'AIGRANDSTRATEGY_CONQUEST', column: 'Flavor', value: 9, where: { FlavorType: 'FLAVOR_OFFENSE' }, hint: 'child:AIGrandStrategy_Flavors', shown: 'Offence 9' },
  { table: 'AIGrandStrategy_Flavors', type: 'AIGRANDSTRATEGY_CULTURE', column: 'Flavor', value: 10, where: { FlavorType: 'FLAVOR_CULTURE' }, hint: 'child:AIGrandStrategy_Flavors', shown: 'Culture 10' },
  { table: 'AIGrandStrategy_Flavors', type: 'AIGRANDSTRATEGY_UNITED_NATIONS', column: 'Flavor', value: 10, where: { FlavorType: 'FLAVOR_DIPLOMACY' }, hint: 'child:AIGrandStrategy_Flavors', shown: 'Diplomacy 10' },
  { table: 'AIGrandStrategy_Flavors', type: 'AIGRANDSTRATEGY_SPACESHIP', column: 'Flavor', value: 13, where: { FlavorType: 'FLAVOR_SPACESHIP' }, hint: 'child:AIGrandStrategy_Flavors', shown: 'Spaceship 13' },
  { table: 'AIGrandStrategy_FlavorMods', type: 'AIGRANDSTRATEGY_CULTURE', column: 'Flavor', value: 2, where: { FlavorType: 'FLAVOR_CULTURE' }, hint: 'child:AIGrandStrategy_FlavorMods', shown: 'Culture +2' },
  { table: 'AIGrandStrategy_FlavorMods', type: 'AIGRANDSTRATEGY_CULTURE', column: 'Flavor', value: 2, where: { FlavorType: 'FLAVOR_WONDER' }, hint: 'child:AIGrandStrategy_FlavorMods', shown: 'Wonder +2' },
  { table: 'AIGrandStrategy_FlavorMods', type: 'AIGRANDSTRATEGY_CULTURE', column: 'Flavor', value: -2, where: { FlavorType: 'FLAVOR_EXPANSION' }, hint: 'child:AIGrandStrategy_FlavorMods', shown: 'Expansion and Spaceship -2' },
  { table: 'AIGrandStrategy_FlavorMods', type: 'AIGRANDSTRATEGY_SPACESHIP', column: 'Flavor', value: -5, where: { FlavorType: 'FLAVOR_RELIGION' }, hint: 'child:AIGrandStrategy_FlavorMods', shown: 'Religion -5' },
  { table: 'AIGrandStrategy_Yields', type: 'AIGRANDSTRATEGY_CONQUEST', column: 'Yield', value: 200, where: { YieldType: 'YIELD_PRODUCTION' }, hint: 'child:AIGrandStrategy_Yields', shown: 'Production 200' },
  { table: 'AIGrandStrategy_Yields', type: 'AIGRANDSTRATEGY_SPACESHIP', column: 'Yield', value: 100, where: { YieldType: 'YIELD_SCIENCE' }, hint: 'child:AIGrandStrategy_Yields', shown: 'Science 100' },
  { table: 'CitySpecialization_TargetYields', type: 'CITYSPECIALIZATION_COMMERCE', column: 'Yield', value: 233, where: { YieldType: 'YIELD_FOOD' }, hint: 'child:CitySpecialization_TargetYields', shown: '233 Food' },
  { table: 'CitySpecialization_TargetYields', type: 'CITYSPECIALIZATION_COMMERCE', column: 'Yield', value: 120, where: { YieldType: 'YIELD_PRODUCTION' }, hint: 'child:CitySpecialization_TargetYields', shown: '120 Production' },
];
