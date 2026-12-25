/**
 * An ancient ruin reward's list, worded by hand (docs/reference/game-code/ruins-victories-congress.md
 * Part B): the difficulty levels whose ruins give it, the rows of HandicapInfo_Goodies by reward
 * (src/core/schema/listTables.ts). The game picks a reward at random among those on the difficulty level of the player
 * whose unit enters the ruin (CvPlayer::doGoody); computer players play at AI Default. A new reward starts on the
 * game's difficulty levels of the reward it is based on (`startsWith`).
 */

import { HANDICAPS } from '../tableFields/choices';
import { isNew } from '../../types';
import { startRowsFromBase } from './startRows';
import type { ChildTableSpecPatch } from './types';

/** Why a reward on no difficulty level is a problem, in the words the list and its warning use. */
export const NO_DIFFICULTY_WORDS = 'no ruin ever gives it, and it is not offered on the Shoshone’s choice of rewards either';

export const CHILD_TABLES: ChildTableSpecPatch[] = [
  {
    table: 'Goody_Handicaps',
    kinds: ['goodyHut'],
    // A new reward starts on the game's difficulty levels of the reward it is based on, written as rows of its own (not
    // copied when the game loads): a copy would also take any level of this mod that the base reward reached before it,
    // depending on the order the files run, which the list could not show.
    sharedTable: true,
    startsWith: (item) => (isNew(item.component, 'goodyHut') ? startRowsFromBase('Goody_Handicaps', item) : []),
    label: 'On these difficulty levels',
    add: 'Add a difficulty level',
    present: 'checklist',
    hint:
      'Ruins give it only to a player whose difficulty level is ticked; computer players play at AI Default.\nThe game picks one reward at random among those a level lists that can be given there, never one of the last 2 the player got. A difficulty level lists its rewards too: entries a level of this mod (or a change to a game level) adds or removes are shown under this list, and are changed there.',
    columns: [{ column: 'HandicapType', label: 'Difficulty level', kind: 'ref', ref: HANDICAPS, refTable: 'HandicapInfos' }],
    describe: (_row, value) => `Found at ${value('HandicapType')}`,
    neededWhen: { when: () => true, why: `No difficulty level is ticked, so ${NO_DIFFICULTY_WORDS}. Tick at least one (AI Default is for the computer players).` },
  },
];
