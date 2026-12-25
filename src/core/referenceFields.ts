/**
 * Which values of an item can name another item by its Type (UNIT_…), and which are words. Only the first kind follows
 * a rename (references.ts) or counts as a use (referenceList.ts): a help text, a translation or a name that happens to
 * read like a Type stays as it was typed. Browser-safe and pure.
 */

import { isNew, isTweak, type ModComponent } from './types';
import { columnKind } from './schema/catalog';
import { childTableSpec } from './schema/childTables';
import { columnWords } from './schema/tableFields';
import { tweakTargetInfo } from './schema/tweaks';

/** The table whose columns an item's `columns` hold (a civilization's own row; its ability's are `ext.ability.columns`). */
export function tableOf(c: ModComponent): string | undefined {
  if (isTweak(c)) return tweakTargetInfo(c.area).table;
  if (isNew(c, 'civilization')) return 'Civilizations';
  if (isNew(c, 'unit') || isNew(c, 'building') || isNew(c, 'improvement') || isNew(c, 'resource') || isNew(c, 'technology')) return tweakTargetInfo(c.area).table;
  if (isNew(c, 'era')) return 'Eras';
  // A kind with no change area: a Great Work.
  if (isNew(c, 'greatWork')) return 'GreatWorks';
  if (isNew(c, 'religion')) return 'Religions';
  // A victory-points award: written fresh, no change area.
  if (isNew(c, 'victoryAward')) return 'SmallAwards';
  // A leaning of every computer player: a strategy row of its own.
  if (isNew(c, 'aiLeaning')) return 'AIEconomicStrategies';
  // A new flavor: its name only, no change area.
  if (isNew(c, 'flavor')) return 'Flavors';
  // Rows of another mod's list: another mod's table, by its own choice.
  if (isNew(c, 'otherModList')) return c.ext.table || undefined;
  return tweakTargetInfo(c.area).table;
}

/** Whether a column can hold a Type: any that is not known to be a box to type words in. */
function columnHoldsType(table: string | undefined, column: string): boolean {
  if (!table || columnKind(table, column)?.startsWith('ref:')) return true;
  const words = columnWords(table, column);
  return !words || words.box !== 'text' || ('choices' in words.spec && words.spec.choices !== undefined);
}

/** Whether a list's column can. A typed text column is only one the game calls a Type (`GreatPersonType`). */
function listColumnHoldsType(table: string, column: string): boolean {
  const kind = childTableSpec(table)?.columns.find((x) => x.column === column)?.kind;
  return kind === undefined || kind === 'ref' || (kind === 'text' && column.endsWith('Type'));
}

/** The parts of a list's edit that hold its rows (ChildRowsEdit); the numbers of its text keys are by the words themselves. */
const ROW_PARTS: ReadonlySet<string> = new Set(['added', 'removed', 'order', 'replaced', 'noOrder', 'orderFirst']);
/** Parts of `ext` that hold no Type: links by id, another mod's names, and what a page's search box holds. */
const EXT_WITHOUT_TYPES: ReadonlySet<string> = new Set(['availability', 'gameplayRules', 'uniqueComponentIds', 'mod', 'ruleFilter']);

/** Whether the value at `path` in an item (the keys to it, places in a list left out) can be another item's Type. */
export function holdsType(c: ModComponent, path: readonly string[]): boolean {
  const [part, second = '', third = '', fourth = ''] = path;
  switch (part) {
    case 'row':
      return second === 'new';
    case 'columns':
      return columnHoldsType(tableOf(c), second);
    case 'lists':
      return ROW_PARTS.has(third) && path.length === 4 && listColumnHoldsType(second, fourth);
    case 'ext':
      if (second === 'leader' || second === 'ability') return third === 'columns' && columnHoldsType(second === 'leader' ? 'Leaders' : 'Traits', fourth);
      return !EXT_WITHOUT_TYPES.has(second);
    default:
      return false;
  }
}
