/**
 * The two lists of one game table (src/core/schema/listTables.ts): a promotion's unit types and a unit type's
 * promotions are UnitPromotions_UnitCombats rows; a difficulty level's rewards and a reward's difficulty levels are
 * HandicapInfo_Goodies rows. Each side's list holds only its own edits; this file gives each side what the other side's
 * items of this mod write for it, so the item view (rows), the checks, the preview and the editors see what the game
 * gets.
 *
 * Every writer of these tables writes row by row, by key (`sharedTable`), so what the game gets is
 * the game's rows, plus every row either side adds or starts with, less every row either side removes, whatever order
 * the files run in. A row one side adds and the other removes is the one case that depends on the order: an error
 * (validate/ruinAndWonderRules.ts `sharedList.oneRowBothWays`).
 */

import type { ChildRow, ChildRowKey, ModComponent, ModProject } from '../types';
import { basedOn, isTweak, kindOf } from '../types';
import { componentTypeName } from '../ids';
import { LIST_GAME_TABLES } from './listTables';
import { childRowKey, childTableSpec, describeMirroredRow, rowsAfterList, sameChildKey, type ChildTableSpec } from './childTables';
import { tweakTargetInfo } from './tweaks';

/** The list on the other side of the same game table, or undefined for a list no other list shares a table with. */
export function partnerList(list: string): string | undefined {
  const alias = LIST_GAME_TABLES[list];
  if (alias) return alias.table;
  return Object.entries(LIST_GAME_TABLES).find(([, v]) => v.table === list)?.[0];
}

/** One row the other side writes for an item, as the item's own list reads it, and which item of this mod writes it. */
interface OtherSideRow {
  row: ChildRow;
  by: ModComponent;
  /** Added (or started with, for a new item) by that item; or taken out by it. */
  how: 'adds' | 'removes';
}

/** Whether an item writes a list (a new item of its kinds, or a change whose area offers it). */
function writes(c: ModComponent, spec: ChildTableSpec): boolean {
  if (!spec.kinds.includes(kindOf(c))) return false;
  if (!isTweak(c)) return true;
  return c.area !== 'defines' && tweakTargetInfo(c.area).childTables.some((t) => t.table === spec.table);
}

/** An item's own game name in a list (a new item's Type, a change's row). */
function ownTypeOf(c: ModComponent, prefix: string): string | undefined {
  if (isTweak(c)) return c.row.existing || undefined;
  return componentTypeName(c.area, c, prefix);
}

/**
 * The rows the other side's items of this mod write for the item `type` in `list` (one of a shared pair), as `list`'s
 * rows: a new item's every row (it writes the rows it starts with and adds), a change's added rows, and the rows a
 * change or a new item takes out. Each item's own edits only: never the item itself.
 */
export function otherSideRows(list: string, type: string | undefined, project: ModProject | undefined, prefix: string, self?: ModComponent, sharedStarts = new Map<string, Map<string, ChildRow[]>>()): OtherSideRow[] {
  const partner = partnerList(list);
  const spec = childTableSpec(list);
  const other = partner ? childTableSpec(partner) : undefined;
  if (!type || !spec || !other || !project) return [];
  // The other list's key column names this item; its parent column is this list's key.
  const out: OtherSideRow[] = [];
  const mine = (row: ChildRowKey) => String(row[spec.parent] ?? '') === type;
  const asMine = (byType: string): ChildRow => ({ [other.parent]: byType }) as ChildRow;
  for (const c of project.components) {
    if (self && c.id === self.id) continue;
    if (!writes(c, other)) continue;
    const byType = ownTypeOf(c, prefix);
    if (!byType) continue;
    const edit = c.lists?.[partner!] ?? {};
    const added = isTweak(c) ? (edit.added ?? []) : rowsAfterList(other, basedOn(c), edit, { component: c, project, prefix, sharedStarts });
    if (added.some((r) => mine(r))) out.push({ row: asMine(byType), by: c, how: 'adds' });
    // Only a change takes a game row out; a new item's removals only leave rows it starts with unwritten (its own).
    if (isTweak(c) && (edit.removed ?? []).some((k) => mine(k))) out.push({ row: asMine(byType), by: c, how: 'removes' });
  }
  return out;
}

/** `rows` (what the item ends with by its own list) with what the other side writes for it folded in. */
export function withOtherSide(list: string, rows: ChildRow[], others: readonly OtherSideRow[]): ChildRow[] {
  const spec = childTableSpec(list);
  if (!spec || others.length === 0) return rows;
  const out = rows.filter((r) => !others.some((o) => o.how === 'removes' && sameChildKey(spec, r, o.row)));
  for (const o of others) if (o.how === 'adds' && !out.some((r) => sameChildKey(spec, r, o.row))) out.push(o.row);
  return out;
}

/** The rows of `list` an item's own list adds (or starts with) and the other side takes out, or the reverse: one row, both ways. */
export function rowsBothWays(list: string, ownEnds: readonly ChildRow[], ownRemoved: readonly ChildRowKey[], others: readonly OtherSideRow[]): { row: ChildRowKey; by: ModComponent; own: 'adds' | 'removes' }[] {
  const spec = childTableSpec(list);
  if (!spec) return [];
  const out: { row: ChildRowKey; by: ModComponent; own: 'adds' | 'removes' }[] = [];
  for (const o of others) {
    if (o.how === 'removes' && ownEnds.some((r) => sameChildKey(spec, r, o.row))) out.push({ row: childRowKey(spec, o.row), by: o.by, own: 'adds' });
    if (o.how === 'adds' && ownRemoved.some((k) => sameChildKey(spec, k, o.row))) out.push({ row: childRowKey(spec, o.row), by: o.by, own: 'removes' });
  }
  return out;
}

/**
 * A row the other side writes (or would take out) for an item, in words, the item that writes it named by its own name
 * (childTables `describeMirroredRow`: the one wording for a row another item of this mod writes, both ways or shared).
 */
export function describeOtherSideRow(list: string, o: { row: ChildRowKey; by: ModComponent }): string {
  const spec = childTableSpec(list);
  const partner = partnerList(list);
  const other = partner ? childTableSpec(partner) : undefined;
  return spec ? describeMirroredRow(spec, { row: o.row as ChildRow, by: o.by }, other?.parent) : '';
}
