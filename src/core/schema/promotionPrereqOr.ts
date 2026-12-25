/**
 * A promotion's "needs one of these first" list (UnitPromotions.PromotionPrereqOr1…9)
 * as one list, the way the promotion editor and a change to the game's
 * promotion (a tweak) show and write it. Browser-safe: the editors and the
 * generators share it.
 *
 * Stored as the slots in `columns` (PromotionPrereqOr1, 2, … in order), plus
 * a "needs none" flag (`noPrereqOr` on a promotion and on a tweak) for a list
 * emptied while the row it starts from needs some. A list the same as the
 * starting row's writes nothing.
 */

import { PROMOTION_PREREQ_OR_COLUMNS } from './tableFields/promotions';

type Changes = Readonly<Record<string, string | number | boolean | null>>;
type Row = Readonly<Record<string, unknown>> | undefined;

const types = (values: unknown[]): string[] => values.filter((v): v is string => typeof v === 'string' && v !== '');

/**
 * The slots a record of changes sets, in order, each with its column, so a
 * problem about PromotionPrereqOr5 leads to the entry it holds even when an
 * older file left gaps. A value that is not a Type (a number from a hand edit)
 * is listed as written, so it can be seen and removed.
 */
export function ownPrereqOrSlots(changes: Changes): { column: string; type: string }[] {
  return PROMOTION_PREREQ_OR_COLUMNS.flatMap((column) => {
    const v = changes[column];
    return v === undefined || v === '' ? [] : [{ column, type: String(v) }];
  });
}

/** The list a record of changes sets, in slot order (blank slots skipped). */
function ownPrereqOr(changes: Changes): string[] {
  return ownPrereqOrSlots(changes).map((s) => s.type);
}

/** The list a row (the game's, or the one a new promotion is based on) has. */
export function rowPrereqOr(row: Row): string[] {
  return types(PROMOTION_PREREQ_OR_COLUMNS.map((c) => row?.[c]));
}

/** Whether the list was emptied: "needs none" counts only while the changes set no slot. */
export function needsNoPrereqOr(changes: Changes, none: boolean | undefined): boolean {
  return !!none && ownPrereqOr(changes).length === 0;
}

/** The list it ends up with: its own, none when emptied, else the starting row's. */
export function effectivePrereqOr(changes: Changes, none: boolean | undefined, row: Row): string[] {
  const own = ownPrereqOr(changes);
  if (own.length > 0) return own;
  return needsNoPrereqOr(changes, none) ? [] : rowPrereqOr(row);
}

/**
 * Writes a new list: the changes with the nine slots rewritten (none of them
 * when the list is the starting row's), and whether it now needs none (emptied
 * while the starting row needs some). At most nine are kept.
 */
export function writePrereqOr<T extends Changes>(changes: T, row: Row, next: string[]): { columns: T; none: boolean } {
  const out: Record<string, string | number | boolean | null> = { ...changes };
  for (const c of PROMOTION_PREREQ_OR_COLUMNS) delete out[c];
  const kept = rowPrereqOr(row);
  const same = next.length === kept.length && next.every((t, i) => t === kept[i]);
  if (!same) next.slice(0, PROMOTION_PREREQ_OR_COLUMNS.length).forEach((t, i) => (out[PROMOTION_PREREQ_OR_COLUMNS[i]!] = t));
  return { columns: out as T, none: next.length === 0 && kept.length > 0 };
}

/**
 * The slots a written list leaves empty, which must be set to NULL so the
 * starting row's extra entries do not stay: every slot it does not set once it
 * sets any, all nine when it needs none, none when it keeps the starting row's list.
 */
export function prereqOrClears(changes: Changes, none: boolean | undefined): string[] {
  const set = PROMOTION_PREREQ_OR_COLUMNS.filter((col) => changes[col] !== undefined && changes[col] !== '');
  if (set.length === 0 && !none) return [];
  return PROMOTION_PREREQ_OR_COLUMNS.filter((col) => !set.includes(col));
}
