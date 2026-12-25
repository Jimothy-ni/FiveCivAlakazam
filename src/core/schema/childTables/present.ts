/**
 * What a list's presentation (ChildTableSpec `present`)
 * reads from and writes to the item's edit of the list, browser-safe, so the
 * renderer's presentations (src/renderer/src/editors/shared/ListPresentations.tsx)
 * hold no rule of their own; a new item's lists use them too since format 8.
 *
 * - A yield grid: a box per yield. A number is an added row (which replaces a
 *   kept row of that yield), 0 a removed key, blank neither (the kept row, if
 *   any, stays).
 * - A pick list or the promotions picker: the names the item ends with are the
 *   kept ones it does not remove and the ones it adds. Picking a kept one it
 *   removed takes the removal back; dropping a kept one removes it; picking any
 *   other adds it; dropping an added one takes it out.
 */

import type { ChildRow, ChildRowKey, ChildRowsEdit } from '../../types';
import type { ChildTableSpec } from './types';

/** The one value column of a yield grid's list (Yield). */
function valueColumn(spec: ChildTableSpec): string {
  const col = spec.columns.find((c) => !spec.key.includes(c.column));
  if (!col) throw new Error(`present: ${spec.table} has no value column`);
  return col.column;
}

/** An edit with empty parts left out (its order kept). */
function tidy(edit: { added?: ChildRow[] | undefined; removed?: ChildRowKey[] | undefined; order?: ChildRowKey[] | undefined; replaced?: ChildRow[] | undefined }): ChildRowsEdit {
  return {
    ...(edit.added?.length ? { added: edit.added } : {}),
    ...(edit.removed?.length ? { removed: edit.removed } : {}),
    ...(edit.order?.length ? { order: edit.order } : {}),
    ...(edit.replaced?.length ? { replaced: edit.replaced } : {}),
  };
}

/**
 * Rows rebuilt from their keys (a yield grid's boxes, a pick list's names, a list of ticks) with what the item's rows of
 * the same key held beyond the list's own columns: the settings another mod adds to the list, set under "From <mod>"
 * (otherModItems.ts `otherModListColumnsOf`). Every control that writes its rows afresh passes them through here, or
 * changing one entry would drop those settings from all of them.
 */
export function keepingOtherColumns(spec: ChildTableSpec, before: readonly ChildRow[] | undefined, rows: ChildRow[]): ChildRow[] {
  if (!before?.length) return rows;
  const own = new Set(spec.columns.map((c) => c.column));
  return rows.map((row) => {
    const was = before.find((b) => spec.key.every((k) => String(b[k] ?? '') === String(row[k] ?? '')));
    const extra = was ? Object.fromEntries(Object.entries(was).filter(([k]) => !own.has(k))) : {};
    return Object.keys(extra).length ? { ...extra, ...row } : row;
  });
}

/** A yield grid's boxes from the edit: an added row's value (a removed yield's box is blank, saying "Removed": {@link gridRemoved}). */
export function gridValues(spec: ChildTableSpec, edit: ChildRowsEdit | undefined): Record<string, number> {
  const column = valueColumn(spec);
  const out: Record<string, number> = {};
  for (const r of edit?.added ?? []) if (typeof r.YieldType === 'string' && r[column] !== undefined && r[column] !== '') out[r.YieldType] = Number(r[column]);
  return out;
}

/** The yields a grid's edit removes: their boxes are blank and say "Removed", as on a new item's yields. */
export function gridRemoved(edit: ChildRowsEdit | undefined): string[] {
  return (edit?.removed ?? []).map((k) => k.YieldType).filter((y): y is string => typeof y === 'string');
}

/** The yields a list keeps, by yield, for a grid's "Keep (N)". */
export function gridKept(spec: ChildTableSpec, kept: readonly ChildRow[]): Record<string, number> {
  const column = valueColumn(spec);
  return Object.fromEntries(kept.filter((r) => typeof r.YieldType === 'string').map((r) => [r.YieldType as string, Number(r[column] ?? 0)]));
}

/**
 * The edit a yield grid's boxes stand for: a number adds the row (and takes back a removal of that yield), 0
 * removes the yield, a blank box neither; the yields it removed before stay removed until a number is typed.
 */
export function editFromGrid(spec: ChildTableSpec, edit: ChildRowsEdit | undefined, values: Partial<Record<string, number>>): ChildRowsEdit {
  const column = valueColumn(spec);
  const entries = Object.entries(values).filter((e): e is [string, number] => typeof e[1] === 'number' && Number.isFinite(e[1]));
  const typed = new Set(entries.map(([y]) => y));
  return tidy({
    added: keepingOtherColumns(spec, edit?.added, entries.filter(([, n]) => n !== 0).map(([y, n]) => ({ YieldType: y, [column]: n }))),
    removed: [...(edit?.removed ?? []).filter((k) => !typed.has(String(k.YieldType))), ...entries.filter(([, n]) => n === 0).map(([y]) => ({ YieldType: y }))],
    order: edit?.order,
    replaced: edit?.replaced,
  });
}

/** The one key column of a pick list (PromotionType, ResourceType, …). */
function pickColumn(spec: ChildTableSpec): string {
  return spec.key[0]!;
}

const keyValue = (spec: ChildTableSpec, row: ChildRow | ChildRowKey): string => String(row[pickColumn(spec)] ?? '');

/** The names a pick list's item adds, in order. */
export function pickedAdded(spec: ChildTableSpec, edit: ChildRowsEdit | undefined): string[] {
  return (edit?.added ?? []).map((r) => keyValue(spec, r)).filter(Boolean);
}

/** The names the item ends with: the kept ones it does not remove, then the ones it adds. */
export function pickedEnds(spec: ChildTableSpec, edit: ChildRowsEdit | undefined, kept: readonly ChildRow[]): string[] {
  const removed = new Set((edit?.removed ?? []).map((k) => keyValue(spec, k)));
  return [...new Set([...kept.map((r) => keyValue(spec, r)).filter((v) => v && !removed.has(v)), ...pickedAdded(spec, edit)])];
}

/** The edit with one name picked (`on`) or dropped, as the file's head says. */
export function editPicking(spec: ChildTableSpec, edit: ChildRowsEdit | undefined, kept: readonly ChildRow[], value: string, on: boolean): ChildRowsEdit {
  const column = pickColumn(spec);
  const added = (edit?.added ?? []).filter((r) => keyValue(spec, r) !== value);
  if (on) added.push(...pickedRow(spec, edit, kept, value));
  const removed = (edit?.removed ?? []).filter((k) => keyValue(spec, k) !== value);
  if (!on && kept.some((r) => keyValue(spec, r) === value)) removed.push({ [column]: value });
  return tidy({ added, removed, order: edit?.order, replaced: edit?.replaced });
}

/**
 * The row a picked name adds: the item's own row of it as it is (with another mod's settings on it), else a new one;
 * none for a name it keeps, unless its own row of it holds such a setting.
 */
function pickedRow(spec: ChildTableSpec, edit: ChildRowsEdit | undefined, kept: readonly ChildRow[], value: string): ChildRow[] {
  const [row] = keepingOtherColumns(spec, edit?.added, [{ [pickColumn(spec)]: value }]);
  const isKept = kept.some((r) => keyValue(spec, r) === value);
  return isKept && Object.keys(row!).length === 1 ? [] : [row!];
}

/** The edit with the added names replaced by `names` (a pick list's own list), its removals kept but for names it adds back. */
export function editWithAdded(spec: ChildTableSpec, edit: ChildRowsEdit | undefined, kept: readonly ChildRow[], names: readonly string[]): ChildRowsEdit {
  const wanted = [...new Set(names)];
  return tidy({
    added: wanted.flatMap((v) => pickedRow(spec, edit, kept, v)),
    removed: (edit?.removed ?? []).filter((k) => !wanted.includes(keyValue(spec, k))),
    order: edit?.order,
    replaced: edit?.replaced,
  });
}

/** The one key column of a weight list (FlavorType). */
const weightKey = (spec: ChildTableSpec): string => spec.key[0]!;

/** A flavours list's boxes from the edit: an added row's weight, by its key (0 included: a weight of 0 is written). */
export function weightValues(spec: ChildTableSpec, edit: ChildRowsEdit | undefined): Record<string, number> {
  const key = weightKey(spec);
  const column = valueColumn(spec);
  const out: Record<string, number> = {};
  for (const r of edit?.added ?? []) if (typeof r[key] === 'string' && r[column] !== undefined && r[column] !== '') out[r[key] as string] = Number(r[column]);
  return out;
}

/** The weights a list keeps, by key, for a box's "Keep (N)". */
export function weightKept(spec: ChildTableSpec, kept: readonly ChildRow[]): Record<string, number> {
  const key = weightKey(spec);
  const column = valueColumn(spec);
  return Object.fromEntries(kept.filter((r) => typeof r[key] === 'string').map((r) => [r[key] as string, Number(r[column] ?? 0)]));
}

/** The keys a weight list's edit removes (their boxes are blank and say "Removed" until a weight is typed). */
export function weightRemoved(spec: ChildTableSpec, edit: ChildRowsEdit | undefined): string[] {
  const key = weightKey(spec);
  return (edit?.removed ?? []).map((k) => k[key]).filter((v): v is string => typeof v === 'string');
}

/**
 * The edit a flavours list's boxes stand for: each weight typed is an added row (0 included), which replaces the
 * kept row of its key and takes back a removal of it; a blank box adds nothing, so the kept row stays.
 */
export function editFromWeights(spec: ChildTableSpec, edit: ChildRowsEdit | undefined, values: Partial<Record<string, number>>): ChildRowsEdit {
  const key = weightKey(spec);
  const column = valueColumn(spec);
  const entries = Object.entries(values).filter((e): e is [string, number] => typeof e[1] === 'number' && Number.isFinite(e[1]));
  const typed = new Set(entries.map(([k]) => k));
  return tidy({
    added: keepingOtherColumns(spec, edit?.added, entries.map(([k, n]) => ({ [key]: k, [column]: n }))),
    removed: (edit?.removed ?? []).filter((k) => !typed.has(String(k[key]))),
    order: edit?.order,
    replaced: edit?.replaced,
  });
}

/**
 * A list of lines by choice (`lines`: a leader's lines by situation): the rows the item adds, grouped under their
 * first key column's choice in the order each choice first comes, each line with its place in `added` (which the
 * edit's other helpers take). Rows whose choice `drawn` refuses (none, or one the picker does not offer) are left to
 * the list's stray rows.
 */
export function lineGroups(spec: ChildTableSpec, edit: ChildRowsEdit | undefined, drawn: (choice: string) => boolean): { choice: string; lines: { at: number; words: string }[] }[] {
  const [choiceColumn, wordsColumn] = spec.key as [string, string];
  const groups = new Map<string, { at: number; words: string }[]>();
  (edit?.added ?? []).forEach((r, at) => {
    const choice = String(r[choiceColumn] ?? '').trim();
    if (!choice || !drawn(choice)) return;
    if (!groups.has(choice)) groups.set(choice, []);
    groups.get(choice)!.push({ at, words: String(r[wordsColumn] ?? '') });
  });
  return [...groups].map(([choice, lines]) => ({ choice, lines }));
}

/** The edit with a new, empty line under `choice` (its words still to type), after the rows the item adds. */
export function editAddingLine(spec: ChildTableSpec, edit: ChildRowsEdit | undefined, choice: string): ChildRowsEdit {
  return { ...(edit ?? {}), added: [...(edit?.added ?? []), { [spec.key[0]!]: choice }] };
}

/** The edit with the words of the line at `at` (its place in `added`) replaced; blank words leave the line empty. */
export function editSettingLine(spec: ChildTableSpec, edit: ChildRowsEdit | undefined, at: number, words: string): ChildRowsEdit {
  const wordsColumn = spec.key[1]!;
  const added = (edit?.added ?? []).map((r, i) => {
    if (i !== at) return r;
    const next = { ...r };
    if (words === '') delete next[wordsColumn];
    else next[wordsColumn] = words;
    return next;
  });
  return { ...(edit ?? {}), added };
}

/** The edit with another column of the line at `at` set (a line's "How often"); null clears it. */
export function editSettingLineValue(edit: ChildRowsEdit | undefined, at: number, column: string, value: number | null): ChildRowsEdit {
  const added = (edit?.added ?? []).map((r, i) => {
    if (i !== at) return r;
    const next = { ...r };
    if (value === null) delete next[column];
    else next[column] = value;
    return next;
  });
  return { ...(edit ?? {}), added };
}

/** The edit without the line at `at` (its place in `added`). */
export function editRemovingLine(edit: ChildRowsEdit | undefined, at: number): ChildRowsEdit {
  return { ...(edit ?? {}), added: (edit?.added ?? []).filter((_r, i) => i !== at) };
}

/** Pasted text as lines: one per non-blank line, trimmed (a beginner pasting a list means a line each). */
export function pastedLines(text: string): string[] {
  return text
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter(Boolean);
}

/**
 * The edit with the line at `at` (its place in `added`) holding `first`, and `more` lines of the same choice right
 * after it, in order: a paste of several lines into one box. Returns the edit and the place of the last new line.
 */
export function editPastingLines(spec: ChildTableSpec, edit: ChildRowsEdit | undefined, at: number, first: string, more: readonly string[]): { edit: ChildRowsEdit; last: number } {
  const [choiceColumn, wordsColumn] = spec.key as [string, string];
  const added = [...(edit?.added ?? [])];
  const row = added[at];
  if (!row) return { edit: edit ?? {}, last: at };
  added[at] = { ...row, [wordsColumn]: first };
  added.splice(at + 1, 0, ...more.map((w) => ({ [choiceColumn]: row[choiceColumn]!, [wordsColumn]: w })));
  return { edit: { ...(edit ?? {}), added }, last: at + more.length };
}
