/**
 * Game speed child tables, worded by hand. GameSpeed_Turns is the calendar:
 * steps in order, each "this many turns of this many months". The game reads the
 * steps in the order they are written (CvInfos.cpp 3533-3543) and a step's
 * months may repeat, so it is a placed list: each step is told apart
 * by its place, and the calendar is written whole, in that order
 * (src/renderer/src/editors/cloned/gameSpeed.tsx draws it).
 */

import { plural } from '../../format';
import { PLACED_LISTS } from '../baseRows';
import type { CitedValue } from '../tableFields/types';
import type { ChildTableSpecPatch } from './types';

const STEP = PLACED_LISTS.GameSpeed_Turns!;

/** What the total of turns sets besides the end, in a beginner’s words (the calendar editor’s note). */
export const TOTAL_TURNS_WORDS =
  'The total of turns is the length the game expects: a time victory ends the game at its last turn, a game started in a later era skips that era’s share of it, and the game measures how far along it is by it (unit upkeep growth, city-state gold and gifts, computer players’ technology and Great Person plans, a winner’s final score). The years also set the Maya’s Long Count.';

/** "40 years", "6 months": a turn's length, here and in the calendar (gameSpeedCalendar.ts stepWords). */
export const lengthWords = (months: number) => (months % 12 === 0 ? `${months / 12} year${months === 12 ? '' : 's'}` : `${months} month${months === 1 ? '' : 's'}`);

export const CHILD_TABLES: ChildTableSpecPatch[] = [
  {
    table: 'GameSpeed_Turns',
    // A whole spec (its place is a column the game's table does not have, as an army's places are).
    parent: 'GameSpeedType',
    kinds: ['gameSpeed', 'tweak'],
    add: 'Add a step of the calendar',
    label: 'Game length',
    hint: 'The calendar: steps in order, each a number of turns of so many months, from turn 0 in the start year.\nStandard has 500 turns, from 4000 BC to 2050 AD.',
    key: [STEP],
    place: STEP,
    columns: [
      { column: STEP, label: 'Step', kind: 'number', min: 1, required: true },
      { column: 'MonthIncrement', label: 'Months per turn', kind: 'number', min: 1, required: true },
      // 0 is allowed: the last step's months still count after the end; an empty step before it is a warning (itemRules).
      { column: 'TurnsPerIncrement', label: 'Turns', kind: 'number', min: 0, required: true },
    ],
    describe: (row) => `Step ${Number(row[STEP] ?? 0)}: ${plural(Number(row.TurnsPerIncrement ?? 0), 'turn', 'turns')} of ${lengthWords(Number(row.MonthIncrement ?? 0))}${Number(row.TurnsPerIncrement) === 1 ? '' : ' each'}`,
  },
];

/** Base values the hints above cite (checked by tests/cited-values.test.ts). */
export const CITED: CitedValue[] = [
  { table: 'GameSpeed_Turns', type: 'GAMESPEED_STANDARD', column: 'TurnsPerIncrement', value: 75, where: { MonthIncrement: 480 } },
];
