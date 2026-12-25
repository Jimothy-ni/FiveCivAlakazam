/**
 * What an item sets of another mod's columns and tables (core/otherMods.ts), written in a file of its own
 * right after the item's own files: rows of another mod's tables as INSERTs naming the item (and DELETEs of rows that
 * mod adds), then the columns as one UPDATE of each of the item's rows (its own, or a change's game row; a new
 * civilization's leader and ability too). The game's own generators leave these columns out
 * (schema/managedColumns.ts `writableExtraColumns`), so the item's own rows are written whatever the other mod does; if
 * it is missing, or a later version drops a column, the game stops at this file only ("no such column":
 * a missing column fails the statement when SQLite compiles it).
 *
 * A mod this one needs (its `<Dependencies>` entry) is there whenever this mod runs: the Mods screen does not turn this
 * mod on without it (InstalledPanel.lua 308-327). A mod it only loads after when both are on (`<References>`) may be
 * missing: its tables are then made first as empty stand-ins (CREATE TABLE IF NOT EXISTS), so their rows are written and do nothing; its columns cannot be guarded (SQLite compiles the column name
 * before any WHERE runs), so they come last and the game stops there, after the rows (game test G517). Each such mod's
 * settings are in a file of their own after the needed mods' file, so one missing mod stops only its own.
 */

import type { ChildRow, ChildRowsEdit, ColumnValue, ModComponent, ModRelationship } from '../types';
import { renderOp, sqlColumn, type SqlValue } from '../emit/ops';
import { renderSqlScript, sqlLiteral, sqlQuote } from '../emit/sql';
import { rowKeyWhere, tweakTargetInfo } from '../schema/tweaks';
import { isTweak } from '../types';
import { toFileFragment } from '../ids';
import { isGameColumn, learnedMods, linkOf, otherModColumnLabel, otherModName, otherModTableLabel, sameName, storedKey, storedValue, valuesOf, type OtherModColumn, type OtherModKind, type OtherModTable } from '../otherMods';
import { listParentType, otherModListColumnsOf, otherModSettingsOf, rowTypeOf } from '../otherModItems';
import { describeChildRow, numberKeyColumn } from '../schema/childTables';
import { listWords } from '../schema/listWords';
import { FIVE_CAM_STAMP, plainTypes, type Ctx, type GeneratedTextFile } from './shared';

/** A plain decimal number as JavaScript writes it back unchanged ("5", "-2.5"): "001" or "1e3" are words. */
function canonicalNumber(text: string): boolean {
  return /^-?\d+(\.\d+)?$/.test(text) && String(Number(text)) === text;
}

/**
 * A stored value as the other mod's column takes it: a number for a number column, 1 or 0 for Yes/No. A column of no
 * type keeps words as words ("001" stays "001"); only a number written as JavaScript writes it back ("5") is
 * written as one, as earlier versions did. Null stays null (written NULL: never a starting value).
 */
function otherModValue(kind: OtherModKind, value: ColumnValue): string | number | null {
  if (value === null) return null;
  if (kind === 'flag') return value === true || value === 1 || value === '1' ? 1 : 0;
  if (kind === 'whole' || kind === 'number') return typeof value === 'string' ? Number(value.trim()) : Number(value);
  if (kind === 'any' && typeof value === 'string' && canonicalNumber(value)) return Number(value);
  return typeof value === 'boolean' ? (value ? 1 : 0) : value;
}

/** A value in words for "What this mod does": Yes/No, a number, or words (a game name by its name, plainTypes). */
function valueWords(kind: OtherModKind, value: string | number | null): string {
  if (value === null) return 'nothing';
  if (kind === 'flag') return value ? 'Yes' : 'No';
  return typeof value === 'string' ? `“${value}”` : String(value);
}

/** SQLite's type word for a column of a stand-in table. */
const SQL_TYPE: Record<OtherModKind, string> = { whole: 'INTEGER', number: 'REAL', flag: 'BOOLEAN', text: 'TEXT', any: '' };

/**
 * A stand-in for another mod's table, made only when it is missing (a mod this one only loads after), or undefined for
 * a table 5CAM read no column of (`CREATE TABLE T ()` is no SQL; validation refuses its rows).
 */
export function standInTable(t: OtherModTable): string | undefined {
  if (t.columns.length === 0) return undefined;
  const defs = t.columns.map((c) => [sqlColumn(c.column), SQL_TYPE[c.kind], c.default !== undefined && c.default !== null ? `DEFAULT ${sqlLiteral(c.default)}` : ''].filter(Boolean).join(' '));
  return `CREATE TABLE IF NOT EXISTS ${sqlColumn(t.table)} (${defs.join(', ')});`;
}

/**
 * The value naming an item in a column of another mod's table: its game name, or, for a column holding the
 * row number (`REFERENCES Units(ID)`, or a whole number with no column named), the ID of the row with that name, looked
 * up when the file runs (the item's own row is written before it).
 */
function linkValue(col: Pick<OtherModColumn, 'kind' | 'referenceColumn'> | undefined, table: string, type: string): SqlValue {
  return col && linkOf(col) === 'ID' ? { rawSql: `(SELECT ID FROM ${sqlColumn(table)} WHERE Type = ${sqlQuote(type)})` } : type;
}

/**
 * The statements of rows added to and removed from another mod's table (`edit`), each naming `parent` when the rows
 * hang on an item; with the words of each for "What this mod does". A removed row is matched by the values it gives
 * (null as a missing value, `IS NULL`); a row of starting values alone is written with DEFAULT VALUES.
 */
export function otherModRowStatements(t: OtherModTable, edit: ChildRowsEdit | undefined, parent?: { column: string; value: SqlValue }): { statements: string[]; words: string[] } {
  const statements: string[] = [];
  const words: string[] = [];
  const valuesOfRow = (r: ChildRow) => {
    const values: Record<string, SqlValue> = parent ? { [parent.column]: parent.value } : {};
    const parts: string[] = [];
    for (const col of t.columns) {
      if (col.column === parent?.column) continue;
      const raw = storedValue(r, col.column) as ColumnValue | undefined;
      // Left out or blank: not written, so the column keeps its starting value (a removed line: matches any).
      if (raw === undefined || raw === '') continue;
      const v = otherModValue(col.kind, raw);
      values[col.column] = v;
      parts.push(`${otherModColumnLabel(col.column)} ${valueWords(col.kind, v)}`);
    }
    return { values, parts };
  };
  // "Remove every row … gives this item": only on an item's list, matched by the column naming the item alone, so other
  // items' rows stay (validation refuses it on a list of no item). Every row naming the item goes, whichever mod added
  // it: a table has no column saying which mod wrote a row.
  if (edit?.removedAll && parent) {
    statements.push(...renderOp({ kind: 'deleteWhere', table: t.table, where: { [parent.column]: parent.value } }));
    words.push('removes every entry of this list that names this item, whichever mod added it');
  }
  for (const r of edit?.removed ?? []) {
    const { values, parts } = valuesOfRow(r);
    if (parts.length === 0) continue;
    statements.push(...renderOp({ kind: 'deleteWhere', table: t.table, where: values }));
    words.push(`removes the entries with ${parts.join(', ')}`);
  }
  for (const r of edit?.added ?? []) {
    const { values, parts } = valuesOfRow(r);
    statements.push(...renderOp({ kind: 'insertRow', table: t.table, values }));
    words.push(`adds ${parts.join(', ') || 'an entry with its starting values'}`);
  }
  return { statements, words };
}

/** How a mod is held, said once in "What this mod does". */
export function otherModNeedWords(mods: readonly ModRelationship[]): string[] {
  const needed = [...new Set(mods.filter((m) => m.relation === 'dependency').map(otherModName))];
  const after = [...new Set(mods.filter((m) => m.relation !== 'dependency').map(otherModName))];
  return [
    ...(needed.length ? [`This mod needs ${needed.join(' and ')}: the game’s Mods screen should not let a player turn it on without ${needed.length === 1 ? 'it' : 'them'}.`] : []),
    ...(after.length ? [`Without ${after.join(' or ')} these settings do nothing, and the rest of your mod should still work.`] : []),
  ];
}

/**
 * The file name of an item's settings of other mods: from the item itself, never from a file it happens to write first.
 * The settings of mods it needs are in the one file; each mod it only loads after has a file of its own (`after`, its
 * place among the rules), so one missing mod stops only its own settings.
 */
function fileOf(c: ModComponent, after?: number): string {
  return `SQL/OtherMods_${isTweak(c) ? 'Change' : c.area}_${toFileFragment(c)}${after !== undefined ? `_After${after}` : ''}.sql`;
}

/** What one file of an item's settings of other mods holds, in the order it is written. */
interface Part {
  stand: string[];
  rows: string[];
  updates: string[];
  said: string[];
  technical: string[];
  mods: ModRelationship[];
}

/** Assignments of an UPDATE. */
const assignments = (set: Record<string, string | number | null>) => Object.entries(set).map(([col, v]) => `${sqlColumn(col)} = ${sqlLiteral(v)}`).join(', ');

/**
 * The files of what `c` sets of other mods' settings, none when it sets none: first the settings of the mods it needs
 * (always there when it runs), then one file per mod it only loads after (which may be missing: the game stops at the
 * first column that mod adds, in that mod's file alone). Their words go on the item's entry of "What this mod does"
 * (`explainStart`); left out, nothing is said, only the files are given.
 */
export function otherModFiles(ctx: Ctx, c: ModComponent, explainStart?: number): GeneratedTextFile[] {
  const { boxes, lists } = otherModSettingsOf(ctx.project, c);
  const listColumns = otherModListColumnsOf(ctx.project, c);
  if (boxes.length === 0 && lists.length === 0 && listColumns.length === 0) return [];
  const parts = new Map<ModRelationship | 'needed', Part>();
  const partOf = (mod: ModRelationship): Part => {
    const key = mod.relation === 'dependency' ? 'needed' : mod;
    let part = parts.get(key);
    if (!part) parts.set(key, (part = { stand: [], rows: [], updates: [], said: [], technical: [], mods: [] }));
    part.mods.push(mod);
    return part;
  };

  // Rows of another mod's tables, each naming the item (a stand-in table first for a mod it only loads after).
  for (const list of lists) {
    const edit = storedValue(c.lists, list.table.table);
    const parentType = rowTypeOf(c, list.row, ctx.prefix);
    if (!parentType || !edit) continue;
    const parentCol = list.table.columns.find((x) => x.column === list.parent);
    const { statements, words } = otherModRowStatements(list.table, edit, { column: list.parent, value: linkValue(parentCol, list.row.table, parentType) });
    if (statements.length === 0) continue;
    const part = partOf(list.mod);
    const stand = list.mod.relation !== 'dependency' ? standInTable(list.table) : undefined;
    if (stand) part.stand.push(stand);
    part.rows.push(...statements);
    part.said.push(`${otherModTableLabel(list.table.table)} (from ${otherModName(list.mod)}): ${words.join('; ')}.`);
    part.technical.push(`${list.table.table}: ${(edit.added?.length ?? 0)} added, ${(edit.removed?.length ?? 0)} removed${edit.removedAll ? ', every entry of the item removed first' : ''}.`);
  }

  // Its columns, one statement per row of the item and mod, last in their file: unguardable when their mod is missing.
  for (const row of [...new Set(boxes.map((b) => b.row))]) {
    const values = valuesOf(c, row);
    const type = rowTypeOf(c, row, ctx.prefix);
    if (!type) continue;
    const where = isTweak(c) && row.holder === 'columns' && c.area !== 'defines' ? rowKeyWhere(tweakTargetInfo(c.area), type) : { Type: type };
    const conditions = Object.entries(where).map(([col, v]) => `${sqlColumn(col)} = ${typeof v === 'number' ? v : sqlQuote(v)}`).join(' AND ');
    const whose = row.holder === 'leader' ? 'Its leader’s settings from other mods' : row.holder === 'ability' ? 'Its unique ability’s settings from other mods' : row.holder === 'class' ? 'Settings from other mods for its kind (every unit or building of it)' : 'Its settings from other mods';
    const byPart = new Map<Part, { set: Record<string, string | number | null>; words: string[] }>();
    for (const [column, value] of Object.entries(values)) {
      if (value === '' || value === undefined || isGameColumn(row.table, column)) continue;
      const box = boxes.find((b) => b.row === row && sameName(b.col.column, column));
      // One name held in two spellings is one setting: the mod's own spelling, the one its box shows.
      if (!box || storedKey(values, box.col.column) !== column) continue;
      const v = otherModValue(box.col.kind, value);
      const part = partOf(box.mod);
      const at = byPart.get(part) ?? byPart.set(part, { set: {}, words: [] }).get(part)!;
      at.set[box.col.column] = v;
      at.words.push(`${otherModColumnLabel(box.col.column)} ${valueWords(box.col.kind, v)} (from ${otherModName(box.mod)})`);
    }
    for (const [part, { set, words }] of byPart) {
      part.updates.push(`UPDATE ${sqlColumn(row.table)} SET ${assignments(set)} WHERE ${conditions};`);
      part.said.push(`${whose}: ${words.join(', ')}.`);
      part.technical.push(`${row.table}: ${Object.keys(set).join(', ')}.`);
    }
  }
  // Another mod's settings on rows of the item's own lists (a building's yields): each row found by its parent and key,
  // a number key left blank matching a missing value as 0 and a words key left blank matching a missing one, as the
  // item's own file wrote them.
  for (const lc of listColumns) {
    const parent = listParentType(c, lc.spec, ctx.prefix);
    if (!parent) continue;
    const said = new Map<Part, string[]>();
    const nullIsZero = lc.spec.key.filter((k) => numberKeyColumn(lc.spec, k));
    for (const r of c.lists?.[lc.spec.table]?.added ?? []) {
      const where: Record<string, SqlValue> = { [lc.spec.parent]: parent };
      for (const k of lc.spec.key) {
        const v = r[k];
        where[k] = v === undefined || v === '' ? (nullIsZero.includes(k) ? 0 : null) : nullIsZero.includes(k) ? Number(v) : v;
      }
      const byPart = new Map<Part, { set: Record<string, string | number | null>; parts: string[] }>();
      for (const b of lc.boxes) {
        const value = storedValue(r, b.col.column);
        if (value === undefined || value === '') continue;
        const part = partOf(b.mod);
        const at = byPart.get(part) ?? byPart.set(part, { set: {}, parts: [] }).get(part)!;
        at.set[b.col.column] = otherModValue(b.col.kind, value);
        at.parts.push(`${otherModColumnLabel(b.col.column)} ${valueWords(b.col.kind, at.set[b.col.column]!)}`);
      }
      for (const [part, { set, parts: words }] of byPart) {
        part.updates.push(...renderOp({ kind: 'updateWhere', table: lc.table, set, where, ...(nullIsZero.length ? { nullIsZero } : {}) }));
        (said.get(part) ?? said.set(part, []).get(part)!).push(`${describeChildRow(lc.spec, r) || 'an entry'}: ${words.join(', ')}`);
      }
    }
    for (const [part, words] of said) {
      part.said.push(`${listWords(c, lc.spec).label}, settings from other mods: ${words.join('; ')}.`);
      part.technical.push(`${lc.table}: ${lc.boxes.map((b) => b.col.column).join(', ')} on ${words.length} ${words.length === 1 ? 'row' : 'rows'}.`);
    }
  }

  const rules = learnedMods(ctx.project);
  const place = (key: ModRelationship | 'needed') => (key === 'needed' ? -1 : rules.findIndex((r) => r === key || r.id === key.id));
  const ordered = [...parts.entries()].sort(([a], [b]) => place(a) - place(b));
  const files: GeneratedTextFile[] = [];
  const entry = explainStart === undefined ? undefined : ctx.explain[explainStart];
  const allMods: ModRelationship[] = [];
  for (const [key, part] of ordered) {
    const statements = [...new Set(part.stand), ...part.rows, ...part.updates];
    if (statements.length === 0) continue;
    const path = key === 'needed' ? fileOf(c) : fileOf(c, place(key) + 1);
    const names = [...new Set(part.mods.map(otherModName))];
    allMods.push(...part.mods);
    if (entry) {
      entry.details.push(...part.said.map((line) => plainTypes(ctx, line)));
      (entry.technical ??= []).push(
        `File: ${path} (settings ${key === 'needed' ? 'of the mods it needs' : `of ${names[0]}, a mod it only loads after`}, written after the item).`,
        ...part.technical,
      );
    }
    files.push({
      path,
      updateDatabase: true,
      content: renderSqlScript({
        header:
          `${FIVE_CAM_STAMP}\n"${c.name}": the settings other mods add (${names.join(', ')}).\n` +
          (key === 'needed'
            ? `This mod lists ${names.length === 1 ? 'that mod' : 'those mods'} under Dependencies: the Mods screen does not turn it on without ${names.length === 1 ? 'it' : 'them'}.`
            : `${names[0]} is listed only under References and may be missing: its lists are made empty first if so, and its columns come last, where the game stops without it. Only its settings are in this file, so the rest stand.`),
        statements,
      }),
    });
  }
  if (entry && allMods.length) entry.details.push(...otherModNeedWords(allMods));
  return files;
}
