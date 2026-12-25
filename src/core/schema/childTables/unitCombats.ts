/**
 * A unit type's list, worded by hand (docs/reference/game-code/ruins-victories-congress.md Part A):
 * the promotions its units can take, the rows of UnitPromotions_UnitCombats by unit type (src/core/schema/listTables.ts).
 * A new unit type starts with those of the type it is based on; a change to a game unit type edits the game's.
 */

import type { ChildTableSpecPatch } from './types';
import { startRowsFromBase } from './startRows';

/** Why a unit type with no promotion is a problem, in the words the list and its warning use (CvUnit::canAcquirePromotionAny). */
export const NO_PROMOTION_WORDS =
  'its units never level up, and ruins never give them experience. Add promotions, or base it on a combat type that has them';

export const CHILD_TABLES: ChildTableSpecPatch[] = [
  {
    table: 'UnitCombat_Promotions',
    make: 'promotion',
    kinds: ['unitCombat'],
    // Written as its own rows, starting with its base's (not copied when the game loads: that would also take a promotion
    // of this mod already on the base, by file order); row by row, as a promotion writes its unit types into the table.
    sharedTable: true,
    startsWith: (item) => startRowsFromBase('UnitCombat_Promotions', item),
    label: 'Promotions it can take',
    add: 'Add a promotion',
    present: 'promotions',
    hint:
      'Its units can take only these. A land type also needs Embarkation, or its units never board a ship.\nThey are offered them when they level up, and get a free promotion (from a building, policy or technology) only if it is here. “Embarkation with Defence” and “Embarkation with Ocean Movement” come with later technologies and some abilities: a land type needs them here too. A promotion lists the combat types it can go to: entries a promotion of this mod adds are shown under this list, and are changed on that promotion. Melee units can take 32.',
    columns: [{ column: 'PediaType', drop: true }],
    describe: (_row, value) => `Can take: ${value('PromotionType')}`,
    neededWhen: { when: () => true, why: `With no promotion in this list, ${NO_PROMOTION_WORDS}.` },
  },
];
