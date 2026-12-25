/**
 * Promotion child tables, worded by hand: which units can take a promotion, its
 * bonuses against unit types, domains and units, and its terrain and feature
 * rules.
 */

import { signedNumber } from '../../format';
import type { ChildRow } from '../../types';
import type { ChildValueLabel } from './types';
import type { CitedValue } from '../tableFields/types';
import { isNew } from '../../types';
import { startRowsFromBase } from './startRows';
import type { ChildTableSpecPatch } from './types';
import { isYes } from '../../yes';


/** "Forest: +33% attack, +33% defence, moves twice as far" for a terrain or feature row. */
const placeRule = (place: string) => (row: ChildRow, value: ChildValueLabel) => {
  const parts: string[] = [];
  if (Number(row.Attack)) parts.push(`${signedNumber(row.Attack)}% attack`);
  if (Number(row.Defense)) parts.push(`${signedNumber(row.Defense)}% defence`);
  if (Number(row.DoubleMove)) parts.push('moves twice as far');
  if (Number(row.Impassable)) parts.push(row.PassableTech ? `cannot enter until ${value('PassableTech')}` : 'cannot enter');
  return `${value(place)}: ${parts.join(', ') || 'no change'}`;
};

const placeColumns = (place: string, label: string) => [
  { column: place, label },
  { column: 'Attack', label: 'Attack', kind: 'percent' as const },
  { column: 'Defense', label: 'Defence', kind: 'percent' as const },
  { column: 'DoubleMove', label: 'Moves twice as far', kind: 'flag' as const },
  { column: 'Impassable', label: 'Cannot enter', kind: 'flag' as const },
  { column: 'PassableTech', label: 'Can enter after' },
  // Every base row leaves it empty: no box for it.
  { column: 'PediaType', drop: true },
];

export const CHILD_TABLES: ChildTableSpecPatch[] = [
  {
    table: 'UnitPromotions_UnitCombats',
    kinds: ['promotion'],
    // Written as its own rows, starting with its base's (not copied when the game loads, which
    // would also take a unit type of this mod already on the base, by file order); row by row, as a unit type writes its
    // promotions into the same table (src/core/schema/listTables.ts).
    sharedTable: true,
    startsWith: (item) => (isNew(item.component, 'promotion') ? startRowsFromBase('UnitPromotions_UnitCombats', item) : []),
    add: 'Add a combat type',
    label: 'Which units can take it',
    // CvGameCoreUtils.cpp 291 (isPromotionValid), asked by CvUnit.cpp 17016.
    hint: 'Only these kinds of unit are offered it on level-up. Drill I: Melee, Mounted, Gunpowder and Armour units.',
    columns: [{ column: 'UnitCombatType', label: 'Combat type' }],
    describe: (_row, value) => `Offered to: ${value('UnitCombatType')}`,
  },
  {
    table: 'UnitPromotions_UnitCombatMods',
    add: 'Add a combat type',
    label: 'Against a combat type',
    hint: 'A bonus when fighting one kind of unit. Formation I: +33% against Mounted units.',
    columns: [
      { column: 'UnitCombatType', label: 'Combat type' },
      { column: 'Modifier', label: 'Bonus', kind: 'percent' },
      { column: 'PediaType', drop: true },
    ],
    describe: (row, value) => `${signedNumber(row.Modifier ?? 0)}% against ${value('UnitCombatType')}`,
  },
  {
    table: 'UnitPromotions_Domains',
    add: 'Add land, sea or air units',
    label: 'Against land, sea or air units',
    hint: 'A bonus when fighting units that move on land, sea or air. Targeting I: +15% against sea units.',
    columns: [
      { column: 'DomainType', label: 'Units of' },
      { column: 'Modifier', label: 'Bonus', kind: 'percent' },
      { column: 'PediaType', drop: true },
    ],
    describe: (row, value) => `${signedNumber(row.Modifier ?? 0)}% against ${value('DomainType').toLowerCase()} units`,
  },
  {
    table: 'UnitPromotions_UnitClasses',
    add: 'Add a unit',
    label: 'Against one unit',
    hint: 'A bonus when fighting one unit. “Attack vs Submarines (33)”: +33% attacking Submarines.',
    columns: [
      { column: 'UnitClassType', label: 'Unit' },
      { column: 'Modifier', label: 'Bonus', kind: 'percent' },
      { column: 'Attack', label: 'Attacking', kind: 'percent' },
      { column: 'Defense', label: 'Defending', kind: 'percent' },
      { column: 'PediaType', drop: true },
    ],
    describe: (row, value) => {
      const parts: string[] = [];
      if (Number(row.Modifier)) parts.push(`${signedNumber(row.Modifier)}%`);
      if (Number(row.Attack)) parts.push(`${signedNumber(row.Attack)}% attacking`);
      if (Number(row.Defense)) parts.push(`${signedNumber(row.Defense)}% defending`);
      return `${parts.join(', ') || 'No bonus'} against ${value('UnitClassType')}`;
    },
  },
  {
    table: 'UnitPromotions_Terrains',
    add: 'Add a terrain',
    label: 'Bonus on a terrain',
    hint: 'Combat bonuses and movement rules on one kind of terrain.\n“Bonuses in Snow, Tundra, and Hills”: +25% on snow and tundra, moving twice as far.',
    columns: placeColumns('TerrainType', 'Terrain'),
    describe: placeRule('TerrainType'),
  },
  {
    table: 'UnitPromotions_Features',
    add: 'Add a feature',
    label: 'Bonus in a forest, jungle or other feature',
    hint: 'Combat bonuses and movement rules in one feature. The Jaguar: +33% in forest and jungle.',
    columns: placeColumns('FeatureType', 'Feature'),
    describe: placeRule('FeatureType'),
  },
  {
    table: 'UnitPromotions_PostCombatRandomPromotion',
    make: 'promotion',
    add: 'Add a promotion',
    label: 'Random promotions after combat',
    hint: 'The unit swaps this promotion for one of these. Needs “Gets a random promotion after combat”.\nThe promotion is lost after the fight, and the new one picked at random. To go on changing, each of them needs the same setting and list.',
    columns: [{ column: 'NewPromotion', label: 'Promotion' }],
    // CvUnit.cpp 14011-14030: the switch is read first, then the list.
    neededWhen: { column: 'HasPostCombatPromotions', why: 'with none to pick from, a unit only loses this promotion after its first fight. Add some, or turn “Gets a random promotion after combat” off.' },
    describe: (_row, value) => `May get ${value('NewPromotion')} after combat`,
    // The picker offers this mod's promotions, the promotion itself included.
    rowWarning: (row, item) => {
      if (row.NewPromotion && row.NewPromotion === item.ownType) return 'a unit that already has this promotion cannot get it again, so this entry does nothing.';
      // Said once, on the first row.
      const first = item.component.lists?.UnitPromotions_PostCombatRandomPromotion?.added?.[0] === row;
      return first && !isYes(item.value('HasPostCombatPromotions')) ? '“Gets a random promotion after combat” is off, so this list does nothing. Turn it on.' : undefined;
    },
  },
  {
    table: 'UnitPromotions_CivilianUnitType',
    add: 'Add a unit',
    label: 'Civilian units it is for',
    // UnitPromotions_CivilianUnitType.csv: two rows.
    hint: 'In the base game only the Great General and Great Admiral speed promotions list one.',
    columns: [{ column: 'UnitType', label: 'Unit' }],
    describe: (_row, value) => `For ${value('UnitType')}`,
  },
];

/** Base values the hints above cite (checked by tests/cited-values.test.ts). */
export const CITED: CitedValue[] = [
  { table: 'UnitPromotions_UnitCombats', type: 'PROMOTION_DRILL_1', column: 'UnitCombatType', value: 'UNITCOMBAT_MELEE' },
  { table: 'UnitPromotions_UnitCombats', type: 'PROMOTION_DRILL_1', column: 'UnitCombatType', value: 'UNITCOMBAT_MOUNTED' },
  { table: 'UnitPromotions_UnitCombats', type: 'PROMOTION_DRILL_1', column: 'UnitCombatType', value: 'UNITCOMBAT_GUN' },
  { table: 'UnitPromotions_UnitCombats', type: 'PROMOTION_DRILL_1', column: 'UnitCombatType', value: 'UNITCOMBAT_ARMOR' },
  { table: 'UnitPromotions_UnitCombatMods', type: 'PROMOTION_FORMATION_1', column: 'Modifier', value: 33, where: { UnitCombatType: 'UNITCOMBAT_MOUNTED' } },
  { table: 'UnitPromotions_Domains', type: 'PROMOTION_TARGETING_1', column: 'Modifier', value: 15, where: { DomainType: 'DOMAIN_SEA' } },
  { table: 'UnitPromotions_UnitClasses', type: 'PROMOTION_ANTI_SUBMARINE_I', column: 'Attack', value: 33, where: { UnitClassType: 'UNITCLASS_SUBMARINE' } },
  { table: 'UnitPromotions_Terrains', type: 'PROMOTION_SKI_INFANTRY', column: 'Attack', value: 25, where: { TerrainType: 'TERRAIN_SNOW', DoubleMove: 1 } },
  { table: 'UnitPromotions_Terrains', type: 'PROMOTION_SKI_INFANTRY', column: 'Defense', value: 25, where: { TerrainType: 'TERRAIN_TUNDRA', DoubleMove: 1 } },
  { table: 'UnitPromotions_Features', type: 'PROMOTION_JAGUAR', column: 'Attack', value: 33, where: { FeatureType: 'FEATURE_FOREST' } },
  { table: 'UnitPromotions_Features', type: 'PROMOTION_JAGUAR', column: 'Defense', value: 33, where: { FeatureType: 'FEATURE_JUNGLE' } },
  { table: 'UnitPromotions_CivilianUnitType', type: 'PROMOTION_FAST_GENERAL', column: 'UnitType', value: 'UNIT_GREAT_GENERAL' },
  { table: 'UnitPromotions_CivilianUnitType', type: 'PROMOTION_FAST_ADMIRAL', column: 'UnitType', value: 'UNIT_GREAT_ADMIRAL' },
];
