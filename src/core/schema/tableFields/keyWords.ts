/**
 * The words of an action's keyboard key, one source for every table that has one (keyboard shortcuts
 * as one feature): Commands, InterfaceModes, Controls, Missions, Automates, Builds and UnitPromotions,
 * on a change, on a new promotion and on a new improvement's build.
 *
 * What the game does with them (docs/reference/game-code/keyboard-shortcuts-and-post-defines.md): the key and the held
 * keys are read by CvHotKeyInfo::CacheResults (CvInfos.cpp 491-520; a key name it does not know is no key,
 * 168-290); when a key is pressed CvGame::GetAction (CvGame.cpp 10084-10118) takes, among the actions that can be done
 * now, the highest priority, and on equal priority the one first in its list, which is sorted by the place among the
 * buttons (CvDllDatabaseUtility.cpp 901). A slip at 10112: an action picked by its second key passes on its first
 * key's priority to the actions after it.
 */

import type { CitedValue, ColumnFlagSpec, ColumnNumberSpec, ColumnTextSpec } from './types';
import { n, f } from './build';
import { KEYS } from '../uiActions';

/** The columns of a key slot: the key, Shift, Ctrl, Alt and the priority (CvHotKeyInfo::CacheResults, CvInfos.cpp 491-520). */
export const SLOT_COLUMNS = [
  { key: 'HotKey', shift: 'ShiftDown', ctrl: 'CtrlDown', alt: 'AltDown', priority: 'HotKeyPriority' },
  { key: 'HotKeyAlt', shift: 'ShiftDownAlt', ctrl: 'CtrlDownAlt', alt: 'AltDownAlt', priority: 'HotKeyPriorityAlt' },
] as const;

/** Every column of a key: both slots, as the boxes show them. */
export const KEY_COLUMN_NAMES: readonly string[] = SLOT_COLUMNS.flatMap((s) => [s.key, s.shift, s.ctrl, s.alt, s.priority]);

/** The field of a new improvement's build key boxes (`ext.buildKeys`, its own record of its build's key columns). */
export const BUILD_KEYS_FIELD = 'ext.buildKeys';

/** Where the whole project's keys are listed, as a hint names it. */
const KEYS_SUMMARY_PLACE = 'Mod properties, Keyboard shortcuts';

/** The hint of a key's priority: the game's whole rule. */
const KEY_PRIORITY_HINT =
  'Of several actions on one key, the one with the highest number is done. Most have 0 or 1.\nOnly the actions that can be done at that moment count; on equal priority, the one placed first among the buttons is done.';

/** The hint of the second key's priority, with the game's slip. */
export const KEY_PRIORITY_ALT_HINT =
  'Of several actions on this key, the one with the highest number is done, as for the first key.\nA slip in the game: once this key has picked the action, the actions placed after it among the buttons are compared with the first key’s priority, not this one.';

/** The words of the key columns (both keys, their held keys and priorities). */
export function keyColumnWords(): { numbers: ColumnNumberSpec[]; flags: ColumnFlagSpec[]; texts: ColumnTextSpec[] } {
  const held = (which: string, alt = false) =>
    f(`${which}Down${alt ? 'Alt' : ''}`, `With ${which} held${alt ? ' (second key)' : ''}`, `Yes: the ${alt ? 'second ' : ''}key works only with ${which} held.`);
  return {
    numbers: [n('HotKeyPriority', 'Priority of the key', KEY_PRIORITY_HINT, 0), n('HotKeyPriorityAlt', 'Priority of the second key', KEY_PRIORITY_ALT_HINT, 0)],
    flags: [held('Shift'), held('Ctrl'), held('Alt'), held('Shift', true), held('Ctrl', true), held('Alt', true)],
    texts: [
      {
        column: 'HotKey',
        label: 'Key',
        hint: `The key that does it. Only the keys the game knows are offered.\n${KEYS_SUMMARY_PLACE} lists the keys already in use and what shares this one.`,
        choices: { options: [...KEYS], onlyThese: true },
        noneLabel: 'None: no key',
      },
      { column: 'HotKeyAlt', label: 'Second key', hint: 'A second key that does the same.', choices: { options: [...KEYS], onlyThese: true }, noneLabel: 'None: no key' },
    ],
  };
}

/**
 * The words of an action's place among the buttons, which also settles a tie between keys: `panel` for a button of the
 * unit panel's main or other actions (above 100 it is among the main ones, UnitPanel.lua 275), else a worker's or a
 * promotion's button, which the panel puts in a row of their own whatever the number (UnitPanel.lua 243-253).
 */
export function orderPriorityWords(panel: boolean): ColumnNumberSpec {
  return panel
    ? n(
        'OrderPriority',
        'Place among the buttons',
        'Higher comes first; above 100, among the main actions. The upgrade button has 150.\nOf two actions with the same key and priority, the one with the higher number is done.'
      )
    : n(
        'OrderPriority',
        'Place among the buttons',
        'Its button comes before those with a lower number. The Farm has 97.\nOf two actions with the same key and priority, the one with the higher number is done.'
      );
}

/** Base values the hints above cite (checked by tests/cited-values.test.ts). */
export const CITED: CitedValue[] = [
  { table: 'Commands', type: 'COMMAND_UPGRADE', column: 'OrderPriority', value: 150 },
  { table: 'Builds', type: 'BUILD_FARM', column: 'OrderPriority', value: 97 },
];
