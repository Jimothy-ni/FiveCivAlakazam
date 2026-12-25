/**
 * The words of a column a change to the game edits, as its box shows them: the
 * column's own, from the one word source
 * (tableFields `columnWords`), which its stat box and its typed box (tweakExtraGroups) read too. For the
 * preview (generate/tweak.ts) and the problems (validate/validateTweak.ts), so a
 * message names the box the player sees.
 */

import { columnLabel } from './tableFields';
import type { TweakTargetInfo } from './tweaks';

export function tweakColumnLabel(info: TweakTargetInfo, column: string): string {
  return columnLabel(info.table, column);
}
