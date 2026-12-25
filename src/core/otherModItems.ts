/**
 * Which of another mod's settings an item of this project can set (otherMods.ts): the columns another mod
 * adds to the item's row (and a new civilization's leader's and ability's rows), and the tables another mod makes that
 * hang on the item. One reader for the generator (generate/otherMods.ts), validation (validate/otherMods.ts) and the
 * editor's "From <mod>" tab, so the three agree. Browser-safe.
 */

import { isNew, isTweak, type ChildRow, type ChildRowsEdit, type ColumnValue, type ModComponent, type ModProject, type ModRelationship } from './types';
import { componentTypeName, leaderTypeName, traitTypeName } from './ids';
import { kindTable } from './kindTables';
import { TWEAK_TARGETS, tweakTargetInfo } from './schema/tweaks';
import { allChildTableSpecs, childTablesFor, childTableSpec, listParentOf, sameChildKey, type ChildTableSpec } from './schema/childTables';
import { gameTableOf } from './schema/listTables';
import { gameTables } from './gameTables.generated';
import { cleanGuid } from './schema/packages';
import { kindOf } from './types';
import {
  isGameTable,
  learnedMods,
  sameName,
  withStored,
  otherModRowsOf,
  parentColumnOf,
  type OtherModAddedColumn,
  type OtherModRow,
  type OtherModSchema,
  type OtherModTable,
} from './otherMods';

/** The heading over the settings of an item that no mod offers now: the editor shows it, and a check names it. */
export const UNWRITTEN_SETTINGS = 'Settings that are not written to the mod';

/** The game table an item's own row is in, when another mod's columns can be set on it. */
export function otherModTableOf(c: Pick<ModComponent, 'area' | 'row'>): string | undefined {
  if ('existing' in c.row) return c.area === 'defines' ? undefined : tweakTargetInfo(c.area as Parameters<typeof tweakTargetInfo>[0]).table;
  // A computer players' leaning is written to one of several strategy tables, as its "who" says: not offered.
  if (c.area === 'aiLeaning') return undefined;
  return kindTable(c.area as Parameters<typeof kindTable>[0]);
}

/**
 * The column names the game's own lists of a table name their item by (UnitType for Units, GameSpeedType for
 * GameSpeeds), from the lists the change areas of that table write: how another mod's table that names no reference
 * is known to hang on the item.
 */
const PARENT_COLUMNS = new Map<string, string[]>();
function parentColumnsFor(table: string): readonly string[] {
  let found = PARENT_COLUMNS.get(table);
  if (!found) {
    found = [...new Set(TWEAK_TARGETS.filter((a) => a.table === table).flatMap((a) => a.childTables.map((t) => childTableSpec(t.table)?.parent).filter((p): p is string => !!p)))];
    PARENT_COLUMNS.set(table, found);
  }
  return found;
}

type Learned = ModRelationship & { learned: OtherModSchema };

/** A column another mod adds that an item's row can set. */
export interface OtherModBox {
  mod: Learned;
  row: OtherModRow;
  col: OtherModAddedColumn;
  /** Its box's key: the column, or a linked row's `<table>.<column>`. */
  field: string;
}

/** A table another mod makes that hangs on an item's row by `parent`. */
export interface OtherModList {
  mod: Learned;
  row: OtherModRow;
  table: OtherModTable;
  parent: string;
}

/** Mods in the order a setting both add is given to: the ones this mod needs first (then the rules' order). */
function needsFirst<T extends { mod: ModRelationship }>(xs: T[]): T[] {
  return [...xs].sort((a, b) => Number(b.mod.relation === 'dependency') - Number(a.mod.relation === 'dependency'));
}

/**
 * Everything of other mods an item can set: each column on its rows, and the tables hanging on them. A column or table
 * two mods add is one box or list, given to the mod this one needs ("Needs it"), else the first rule naming it.
 */
export function otherModSettingsOf(project: Pick<ModProject, 'properties'>, c: ModComponent): { boxes: OtherModBox[]; lists: OtherModList[] } {
  const mods = learnedMods(project);
  if (mods.length === 0) return { boxes: [], lists: [] };
  const rows = otherModRowsOf(c, otherModTableOf);
  const boxes: OtherModBox[] = [];
  const lists: OtherModList[] = [];
  for (const mod of needsFirst(mods.map((m) => ({ mod: m }))).map((x) => x.mod)) {
    for (const row of rows) {
      for (const col of mod.learned.columns.filter((x) => sameName(x.table, row.table))) {
        const field = `${row.fieldPrefix}${col.column}`;
        if (!boxes.some((b) => sameName(b.field, field))) boxes.push({ mod, row, col, field });
      }
      for (const table of mod.learned.tables) {
        const parent = parentColumnOf(table, row.table, parentColumnsFor(row.table));
        // A table already hung on an earlier row (a civilization's own before its leader's), or by a mod it needs, is not twice.
        if (parent && !lists.some((l) => sameName(l.table.table, table.table))) lists.push({ mod, row, table, parent });
      }
    }
  }
  // In the rules' order again, for the tabs.
  const order = (m: ModRelationship) => mods.indexOf(m as (typeof mods)[number]);
  return { boxes: boxes.sort((a, b) => order(a.mod) - order(b.mod)), lists: lists.sort((a, b) => order(a.mod) - order(b.mod)) };
}

/** The game tables whose rows 5CAM's items write: a change area's, a new kind's, and a new civilization's leader and ability. */
let ITEM_TABLES: ReadonlySet<string> | undefined;
function itemTables(): ReadonlySet<string> {
  ITEM_TABLES ??= new Set([...TWEAK_TARGETS.filter((a) => a.target !== 'defines').map((a) => a.table), 'Civilizations', 'Leaders', 'Traits']);
  return ITEM_TABLES;
}

/** The game tables whose rows a list of 5CAM's writes (every child-table spec but those told apart by words). */
let LIST_TABLES: ReadonlySet<string> | undefined;
function listTables(): ReadonlySet<string> {
  LIST_TABLES ??= new Set(
    TWEAK_TARGETS.flatMap((a) => a.childTables.map((t) => childTableSpec(t.table)))
      .concat(...(['unit', 'building', 'civilization', 'improvement', 'resource', 'technology', 'era', 'promotion', 'policy', 'belief'] as const).map((k) => childTablesFor(k)))
      .filter((s): s is ChildTableSpec => !!s && rowsFoundAgain(s))
      .map((s) => gameTableOf(s.table)),
  );
  return LIST_TABLES;
}

/** Why a game table's column of another mod is not offered, or undefined when it is (on an item's row, its kind or a list). */
export function whyNotOffered(table: string): string | undefined {
  if (itemTables().has(table) || listTables().has(table)) return undefined;
  // A new unit's or building's own kind is written with it; the game's kinds have no change of 5CAM's.
  if (table === 'UnitClasses' || table === 'BuildingClasses') return undefined;
  if (table === 'Defines') {
    return /* CvGlobals.cpp 1975 */ 'the game’s list of rules holds one value for each rule. Only the other mod’s own code reads the setting it added there, so 5CAM has no box for it';
  }
  if (!isGameTable(table)) return 'that list is not one of the game’s, and none of the mods read here makes it';
  // A list of 5CAM's whose rows cannot be found again in the game's table by their key.
  const spec = allChildTableSpecs().find((x) => gameTableOf(x.table) === table && !x.noEffect);
  if (spec?.place) return '5CAM numbers the entries of this list, and the game’s own list has no such numbers, so 5CAM cannot find an entry again to put another mod’s setting on it';
  if (spec) return '5CAM tells the entries of this list apart by words the game’s own list does not hold, so it cannot find an entry again to put another mod’s setting on it';
  return '5CAM has no part or list that fills in this list of the game’s';
}

/**
 * What a mod read adds that no box offers, in words, each with why: a column on a game list no item, kind or list of
 * 5CAM writes, the game rules', or a table that is no one's.
 */
export function notOffered(learned: OtherModSchema): { what: string; why: string }[] {
  const out: { what: string; why: string }[] = [];
  const byTable = new Map<string, string[]>();
  for (const c of learned.columns) if (whyNotOffered(c.table)) (byTable.get(c.table) ?? byTable.set(c.table, []).get(c.table)!).push(c.column);
  for (const [table, cols] of byTable) out.push({ what: `${cols.length} ${cols.length === 1 ? 'setting' : 'settings'} on ${table}`, why: whyNotOffered(table)! });
  return out;
}

/** Whether a game table's columns of another mod are offered somewhere (an item's row, its own kind, or one of its lists). */
export function offeredTable(table: string): boolean {
  return !whyNotOffered(table);
}

/** The game name an item's row has, for a statement about it: its own Type (a new row), its leader's or ability's, or the game's row it changes. */
export function rowTypeOf(c: ModComponent, row: OtherModRow, prefix: string): string | undefined {
  if (isTweak(c)) return row.holder === 'columns' ? c.row.existing || undefined : undefined;
  if (isNew(c, 'civilization') && row.holder === 'leader') return leaderTypeName(c, prefix);
  if (isNew(c, 'civilization') && row.holder === 'ability') return traitTypeName(c, prefix);
  if (row.holder === 'class') return componentTypeName(c.area === 'unit' ? 'unitClass' : 'buildingClass', c, prefix);
  return componentTypeName(c.area as Parameters<typeof componentTypeName>[0], c, prefix);
}

/** The game table another mod's table hangs on (the one whose items take its rows), or undefined when none. */
export function tableItHangsOn(t: OtherModTable): string | undefined {
  const tables = [...new Set(TWEAK_TARGETS.map((a) => a.table))];
  return tables.find((table) => !!parentColumnOf(t, table, parentColumnsFor(table)));
}

/** The table an item "Rows of another mod's list" writes to, with the mod making it (the one it names), or undefined. */
export function otherModListTable(project: Pick<ModProject, 'properties'>, c: { ext: { mod: string; table: string } }): { mod: ModRelationship & { learned: OtherModSchema }; table: OtherModTable } | undefined {
  const mod = learnedMods(project).find((m) => cleanGuid(m.id) === cleanGuid(c.ext.mod));
  const table = mod?.learned.tables.find((t) => sameName(t.table, c.ext.table));
  return mod && table ? { mod, table } : undefined;
}

/**
 * A list of the item's own (a child-table spec: a building's yields, a unit's unique names) whose game table another
 * mod adds columns to: those columns, one each (the mod this one needs first), set on the rows the item ends with. The game's own generators write only the spec's columns (generate/childRows.ts storedRow); these are
 * written after the item, each row found by its parent and the spec's key (generate/otherMods.ts). A list whose rows
 * are told apart by words (written under text keys) is left out: its rows cannot be found again by their words.
 */
export interface OtherModListColumns {
  spec: ChildTableSpec;
  /** The game table its rows are in. */
  table: string;
  boxes: { mod: Learned; col: OtherModAddedColumn }[];
  /** The key of its part of the "From <mod>" tab. */
  field: string;
}

/** The key of the box of another mod's settings on the rows of a list. */
const otherModListField = (table: string): string => `${table}.fromOtherMods`;

export function otherModListColumnsOf(project: Pick<ModProject, 'properties'>, c: ModComponent): OtherModListColumns[] {
  const mods = learnedMods(project);
  if (mods.length === 0 || c.area === 'defines' || c.area === 'otherModList') return [];
  const specs = isTweak(c)
    ? tweakTargetInfo(c.area).childTables.map((t) => childTableSpec(t.table)).filter((s): s is ChildTableSpec => !!s)
    : childTablesFor(kindOf(c));
  const out: OtherModListColumns[] = [];
  for (const spec of specs) {
    if (!rowsFoundAgain(spec)) continue;
    const table = gameTableOf(spec.table);
    const boxes: OtherModListColumns['boxes'] = [];
    for (const mod of needsFirst(mods.map((m) => ({ mod: m }))).map((x) => x.mod)) {
      for (const col of mod.learned.columns.filter((x) => sameName(x.table, table))) if (!boxes.some((b) => sameName(b.col.column, col.column))) boxes.push({ mod, col });
    }
    if (boxes.length) out.push({ spec, table, boxes, field: otherModListField(spec.table) });
  }
  return out;
}

/**
 * Whether the rows of one of the item's lists can be found again in the game's table by their parent and key, so
 * another mod's settings can be written on them: not a list with no effect, nor one told apart by words (written
 * under text keys), nor one whose key is a column the game's table does not have (a calendar's steps, an army's
 * places, a victory's places: the place is the order rows are written in).
 */
export function rowsFoundAgain(spec: ChildTableSpec): boolean {
  if (spec.noEffect || spec.place) return false;
  if (spec.key.some((k) => spec.columns.find((x) => x.column === k)?.kind === 'words')) return false;
  const columns = gameTables[gameTableOf(spec.table)];
  return !columns || [spec.parent, ...spec.key].every((k) => columns.includes(k));
}

/** The game name a row of a list of the item names as its parent (a civilization's leader's and ability's lists name those). */
export function listParentType(c: ModComponent, spec: ChildTableSpec, prefix: string): string | undefined {
  if (isNew(c, 'civilization') && spec.parent === 'LeaderType') return leaderTypeName(c, prefix);
  if (isNew(c, 'civilization') && spec.parent === 'TraitType') return traitTypeName(c, prefix);
  return listParentOf(spec, prefix)(c);
}

/**
 * A list's edit with another mod's setting `column` set to `value` (undefined: cleared) on the row of `row`'s key.
 * Setting one on an inherited row copies that row into the list's added rows, the one model of a list; a
 * copy made only to hold such settings goes again when the last of them is cleared and it holds the inherited row's
 * values, so it does not mask a later change of the inherited row, nor delete and write again a row another mod
 * changed. A row the item changed itself stays.
 */
export function withListExtra(spec: ChildTableSpec, kept: readonly ChildRow[], edit: ChildRowsEdit, row: ChildRow, column: string, value: ColumnValue | undefined): ChildRowsEdit {
  const added = edit.added ?? [];
  const at = added.findIndex((a) => sameChildKey(spec, a, row));
  const next: ChildRow = withStored(at >= 0 ? added[at]! : row, column, value === null ? undefined : typeof value === 'boolean' ? (value ? 1 : 0) : value);
  const inherited = (edit.removed ?? []).some((r) => sameChildKey(spec, r, row)) ? undefined : kept.find((k) => sameChildKey(spec, k, row));
  const same = (a: unknown, b: unknown) => String(a ?? '') === String(b ?? '');
  const copyOnly = !!inherited && [...new Set([...Object.keys(next), ...Object.keys(inherited)])].every((k) => same(next[k], inherited[k]));
  const rows = copyOnly ? added.filter((_, i) => i !== at) : at >= 0 ? added.map((a, i) => (i === at ? next : a)) : [...added, next];
  const out: ChildRowsEdit = { ...edit };
  if (rows.length) out.added = rows;
  else delete out.added;
  return out;
}
