/**
 * The child rows a component adds or removes (`ItemEditBase.lists`), as SQL or
 * GameData rows, plus the preview's lines about them. One helper for every
 * generator; the table specs are in src/core/schema/childTables.
 *
 * SQL (the generators that write SQL, which run after the base row and its
 * copied child rows exist): each removed key is deleted, then each added row is
 * deleted by its key and inserted, so a re-run is idempotent and an added row
 * replaces a row the item started with that has the same key.
 *
 * XML (a technology or civilization, written fresh): only added rows, since a
 * new row starts with no child rows to remove.
 */

import type { ChildRow, ChildRowKey, ChildRowsEdit, ComponentKind, ModComponent } from '../types';
import { renderOps, type SqlOp } from '../emit/ops';
import type { GameDataTable } from '../emit/xml';
import { isGameTextKey } from '../schema/gameTextKeys';
import { allChildTableSpecs, copiesBaseList, resolveStartRow, baseRowsWithKey, childRowKey, numberKeyColumn, childTableSpec, childValueWords, describeChildKey, rowUnder, type TypeNames, editedRows, inOrder, rowIgnored, keptBaseRowsOf, rowsAfterList, sameChildKey, type ChildTableSpec } from '../schema/childTables';
import { listWords } from '../schema/listWords';
import type { KeptContext } from '../schema/childTables/types';
import type { TextRegistry } from './shared';
import { normalizeTypePrefix, txtKey } from '../ids';
import { gameTableOf } from '../schema/listTables';
import { isTweak, kindOf } from '../types';
import { ownNamesIn, type ItemView } from '../itemView';
import { cloneChildTables } from '../schema/cloneCoverage';
import { WORDS } from '../vocabulary';

/**
 * A component's child-row edits that have something in them, with their specs
 * (tables with no spec are left to validation). Every list of an item is its
 * edit since format 8, so every removal is written.
 */
function edits(component: ModComponent): { spec: ChildTableSpec; edit: ChildRowsEdit }[] {
  return Object.entries(component.lists ?? {})
    .map(([table, edit]) => ({ spec: childTableSpec(table), edit }))
    .filter((x): x is { spec: ChildTableSpec; edit: ChildRowsEdit } => !!x.edit && x.spec !== undefined && x.spec.kinds.includes(kindOf(component) as ComponentKind))
    // An order alone counts for a list whose order the game reads.
    .filter(({ spec, edit }) => (edit.added?.length ?? 0) > 0 || (edit.removed?.length ?? 0) > 0 || (!!spec.ordered && (edit.order?.length ?? 0) > 0));
}

/**
 * Writes the words of a `words` column as game text and returns its key
 * (TXT_KEY_…): the generator's text table, with a key unique to the row.
 */
type WordsWriter = (spec: ChildTableSpec, column: string, words: string, index: number) => string;

/**
 * The words writer every generator of a new item passes: the
 * words of a list row become `TXT_KEY_<parent>_<COLUMN>__<n>`, where `parent`
 * is the row the list hangs on (`parentOf`; a new item's own Type, or for an
 * item of several rows, the one the spec's parent column names). A change has
 * its own key scheme (generate/tweak.ts `listWordsKey`).
 */
export function itemWordsWriter(text: TextRegistry, parentOf: string | ((spec: ChildTableSpec) => string | undefined)): WordsWriter {
  return (spec, column, words, index) => {
    const parent = typeof parentOf === 'string' ? parentOf : parentOf(spec);
    if (!parent) throw new Error(`lists: ${spec.table}.${column} holds words, but its item names no ${spec.parent}`);
    const key = text.add(txtKey(parent, `${column.toUpperCase()}__${index + 1}`), words);
    if (spec.columns.find((c) => c.column === column)?.like) text.like.add(key);
    return key;
  };
}

/**
 * The game text key an earlier change of this mod wrote for the words of a row it added (`row`, one of its added
 * rows), so a later change that writes the list again, or removes that row, names the key the database holds.
 * Undefined for a row of the game, whose values are already keys.
 */
type KeptWordsKey = (spec: ChildTableSpec, column: string, row: ChildRow) => string | undefined;

/** A row's values as stored: only the spec's columns, numbers as numbers, words as their game text key. */
function storedRow(spec: ChildTableSpec, row: ChildRow, index: number, words: WordsWriter | undefined): Record<string, string | number> {
  const out: Record<string, string | number> = {};
  for (const c of spec.columns) {
    // A placed list's place is the order rows are written in, not a column of the game's table.
    if (c.column === spec.place) continue;
    const v = row[c.column];
    if (v === undefined || v === '') continue;
    if (c.kind === 'words' && (isGameTextKey(String(v)) || c.gameValue?.(String(v)))) {
      // A row copied from the game's (Change on a Great Person's name) holds the game's own text key: it stays that
      // key, not words of their own that would read "TXT_KEY_…" in the game.
      out[c.column] = String(v);
    } else if (c.kind === 'words') {
      // A spec with words needs a generator that writes text: fail at export, never write raw words as a key.
      if (!words) throw new Error(`lists: ${spec.table}.${c.column} holds words, but this generator writes no text for them`);
      out[c.column] = words(spec, c.column, String(v), index);
    } else {
      out[c.column] = c.kind === 'ref' || c.kind === 'text' ? String(v) : Number(v);
    }
  }
  return out;
}

/** A kept row as the database holds it, written again unchanged: a game row's words are its keys; an earlier change's, the keys it wrote. */
function storedKeptRow(spec: ChildTableSpec, row: ChildRow, keyOf?: KeptWordsKey): Record<string, string | number> {
  const out: Record<string, string | number> = {};
  for (const c of spec.columns) {
    if (row[c.column] === undefined || row[c.column] === '' || c.column === spec.place) continue;
    out[c.column] = (c.kind === 'words' && keyOf?.(spec, c.column, row)) || row[c.column]!;
  }
  return out;
}

/** A removed key as the database holds it: words an earlier change added are its text key (`keyOf`, matched among `kept`). */
function storedKey(spec: ChildTableSpec, key: ChildRowKey, kept: readonly ChildRow[] | undefined, keyOf: KeptWordsKey | undefined): ChildRowKey {
  const row = keyOf && kept?.find((r) => sameChildKey(spec, r, key));
  return row ? childRowKey(spec, storedKeptRow(spec, row, keyOf)) : key;
}

/**
 * The rows a row-by-row write leaves: the kept rows less removed and replaced ones, then the added rows (the same
 * objects), since a new row always goes after the table's last.
 */
function appendedEnds(spec: ChildTableSpec, kept: readonly ChildRow[], edit: ChildRowsEdit): ChildRow[] {
  const added = edit.added ?? [];
  const gone = [...(edit.removed ?? []), ...added];
  return [...kept.filter((r) => !gone.some((g) => sameChildKey(spec, r, g))), ...added];
}

/**
 * A row of a two-way list (`twoWay`) as the other item reads it: the parent and
 * the named item swapped ("Tradition closes Liberty" → "Liberty closes Tradition").
 * Undefined for a one-way list, or a row that names no other item.
 */
function mirrored(spec: ChildTableSpec, parentType: string, values: Record<string, string | number>): Record<string, string | number> | undefined {
  const column = spec.twoWay?.column;
  const other = column ? values[column] : undefined;
  if (!column || other === undefined || other === '' || other === parentType) return undefined;
  const rest = Object.fromEntries(Object.entries(values).filter(([k]) => k !== spec.parent && k !== column));
  return { [spec.parent]: other, [column]: parentType, ...rest };
}

/** The delete of the rows of `parentType` with `key` (a number key column matching a missing value as 0). */
function keyWhere(spec: ChildTableSpec, parentType: string, key: Readonly<Record<string, string | number>>): SqlOp {
  const nullIsZero = spec.key.filter((c) => numberKeyColumn(spec, c));
  return { kind: 'deleteWhere', table: gameTableOf(spec.table), where: { [spec.parent]: parentType, ...childRowKey(spec, key) }, ...(nullIsZero.length ? { nullIsZero } : {}) };
}

/**
 * The SQL for one table's edit of the row `parentType`: deletes for `removed`,
 * then delete-and-insert per `added` row. A two-way list also deletes and
 * inserts each row's mirror, so the game reads it from both sides.
 */
export function childRowStatements(spec: ChildTableSpec, parentType: string, edit: ChildRowsEdit, words?: WordsWriter, kept?: readonly ChildRow[], keyOf?: KeptWordsKey): string[] {
  const ops: SqlOp[] = [];
  // A list whose order the game reads, put in another order (`ordered`, `order`): every row of the parent is deleted
  // and the rows it ends with are written again in that order, the kept ones as the game has them and the added ones
  // as written here. New rows always go after the table's last, so deleting them all is the only way to put one first;
  // a row another mod loaded earlier wrote for the same parent goes too.
  // A placed list (`place`: an army's places) has no key in the game's table: it is always written whole, by place.
  // A changed row of such a list keeps the place of the row it changes (`editedRows`): when it is not the last, a
  // row-by-row write would put it last, so the list is written whole too.
  const placed = !!spec.place && !!kept;
  const ends = kept && (placed || spec.ordered) ? inOrder(spec, editedRows(spec, kept, edit), edit.order) : undefined;
  const appended = ends && !placed ? appendedEnds(spec, kept!, edit) : undefined;
  if (ends && (placed || ends.some((r, i) => r !== appended![i]))) {
    const added = edit.added ?? [];
    ops.push({ kind: 'deleteWhere', table: gameTableOf(spec.table), where: { [spec.parent]: parentType } });
    for (const row of ends) {
      const at = added.indexOf(row);
      const values = at >= 0 ? storedRow(spec, row, at, words) : storedKeptRow(spec, row, keyOf);
      ops.push({ kind: 'insertRow', table: gameTableOf(spec.table), values: { [spec.parent]: parentType, ...values } });
    }
    return renderOps(ops);
  }
  const removals: SqlOp[] = [];
  for (const removedKey of edit.removed ?? []) {
    const key = storedKey(spec, removedKey, kept, keyOf);
    removals.push(keyWhere(spec, parentType, key));
    const mirror = mirrored(spec, parentType, childRowKey(spec, key));
    if (mirror) removals.push({ kind: 'deleteWhere', table: gameTableOf(spec.table), where: mirror });
  }
  for (const [index, row] of (edit.added ?? []).entries()) {
    const values = storedRow(spec, row, index, words);
    // A row of the same key an earlier change added is stored under that change's text key, not this one's: it goes
    // too, so the row this change writes replaces it (as a removed key names it, above).
    const own = childRowKey(spec, row);
    const earlier = storedKey(spec, own, kept, keyOf);
    if (earlier !== own && !sameChildKey(spec, earlier, childRowKey(spec, values))) {
      ops.push(keyWhere(spec, parentType, earlier));
    }
    ops.push(keyWhere(spec, parentType, values));
    ops.push({ kind: 'insertRow', table: gameTableOf(spec.table), values: { [spec.parent]: parentType, ...values } });
    const mirror = mirrored(spec, parentType, values);
    if (mirror) {
      const { [spec.parent]: other, ...rest } = mirror;
      ops.push(keyWhere(spec, String(other), rest));
      ops.push({ kind: 'insertRow', table: gameTableOf(spec.table), values: mirror });
    }
  }
  // A removed row added again (a row changed) is deleted once, where its new row is written.
  const written = renderOps(ops);
  return [...renderOps(removals).filter((sql) => !written.includes(sql)), ...written];
}

/**
 * Every child-row edit of a component, as SQL statements (with a comment per
 * table) and the preview's lines. `sourceType` is the base row, so a removed
 * row can be named in words. Empty when the component edits none.
 */
export function childRowsSql(
  component: ModComponent,
  parentType: string | Record<string, string>,
  sourceType?: string,
  words?: WordsWriter,
  /** The project and its prefix, for a list whose kept rows depend on the item's other parts (childTables `kept`), or on this mod's earlier changes. */
  kept?: Omit<KeptContext, 'component'>,
  /** For a change: the text keys earlier changes wrote for the words of rows it keeps. */
  keyOf?: KeptWordsKey
): { statements: string[]; details: string[] } {
  const statements: string[] = [];
  const details: string[] = [];
  // Lists every new item starts with (a new city-state's first city name): written whole, edited or not,
  // since the new row has none of its own to keep (childRowTables does the same for an item written fresh).
  if (!isTweak(component)) {
    for (const spec of allChildTableSpecs().filter((s) => s.startsWith && s.kinds.includes(kindOf(component) as ComponentKind))) {
      const parent = typeof parentType === 'string' ? parentType : parentType[spec.parent];
      if (!parent) continue;
      const edit = component.lists?.[spec.table] ?? {};
      const rows = rowsAfterList(spec, undefined, edit, { component, ...kept }).map((r) => resolveStartRow(r, component));
      // A table another list also writes (`sharedTable`): each row by its key, so that list's rows for this item stay.
      const ops: SqlOp[] = spec.sharedTable ? [] : [{ kind: 'deleteWhere', table: gameTableOf(spec.table), where: { [spec.parent]: parent } }];
      for (const [index, row] of rows.entries()) {
        const values = { [spec.parent]: parent, ...storedRow(spec, row, index, words) };
        if (spec.sharedTable) ops.push(keyWhere(spec, parent, values));
        ops.push({ kind: 'insertRow', table: gameTableOf(spec.table), values });
      }
      // A list sharing its table with no rows has nothing to write: no heading over nothing.
      if (ops.length > 0) statements.push('', `-- ${spec.label}: every row it has (${gameTableOf(spec.table)}).`, ...renderOps(ops));
      if ((edit.added?.length ?? 0) > 0 || (edit.removed?.length ?? 0) > 0 || (edit.order?.length ?? 0) > 0) details.push(...explainChildRows(spec, edit, undefined, { component, ...kept }));
    }
  }
  for (const { spec, edit } of edits(component)) {
    // A list every new item starts with is written whole above.
    if (spec.startsWith && !isTweak(component)) continue;
    // One parent for every list, or one per parent column (an improvement's lists, and its build's by BuildType).
    const parent = typeof parentType === 'string' ? parentType : parentType[spec.parent];
    if (!parent) throw new Error(`lists: ${kindOf(component)} writes ${spec.table} but names no ${spec.parent}`);
    // A list keyed by another row (a build's, for an improvement) is compared with that row's base rows.
    const base = sourceType && spec.baseParent ? spec.baseParent(kindOf(component) as ComponentKind, sourceType) : sourceType;
    // The rows it keeps, for a list whose order it changes (written again whole, in order).
    const keptRows = spec.ordered || spec.place || keyOf ? keptBaseRowsOf(spec, base, { component, ...kept }) : undefined;
    const written = childRowStatements(spec, parent, edit, words, keptRows, keyOf);
    if (written.length > 0) statements.push('', `-- ${spec.label}: rows it adds, changes or removes (${gameTableOf(spec.table)}).`, ...written);
    details.push(...explainChildRows(spec, edit, base, { component, ...kept }));
  }
  return { statements, details };
}

/** A row of one of an item's lists in words, led by the list's name ("Upgrades to: Pikeman"). */
export function listRowWords(component: ModComponent, spec: ChildTableSpec, row: ChildRow, view: ItemView): string {
  const { label } = listWords(component, spec);
  return `${label}: ${rowUnder(spec, label, row, ownNamesIn(view.context))}`;
}

/** More kept effects than this are counted, not listed: the editor lists them all. */
const KEPT_LISTED = 6;

/**
 * The effects a new item still has from the one it is based on: the rows of each copied list that its own edits
 * neither change nor remove (a Library-based bakery with Food of its own still gives the Library's Science). Nothing
 * when there are none left.
 */
export function keptEffectsLine(component: ModComponent, view: ItemView, base: string): string[] {
  let room = KEPT_LISTED;
  let more = 0;
  const lists = cloneChildTables(kindOf(component)).filter((t) => t.role === 'effect').flatMap(({ table }) => {
    const spec = childTableSpec(table);
    if (!spec || !copiesBaseList(component, table)) return [];
    const edit = component.lists?.[table];
    const touched = (row: ChildRow) => [...(edit?.added ?? []), ...(edit?.removed ?? [])].some((k) => sameChildKey(spec, k, row));
    const ends = view.rows(table);
    const rows = (view.before()?.rows(table) ?? []).filter((row) => !touched(row) && ends.some((r) => sameChildKey(spec, r, row)));
    const shown = rows.slice(0, room);
    room -= shown.length;
    more += rows.length - shown.length;
    if (shown.length === 0) return [];
    // The list's name once, and what every line of it starts with ("Can build: ") once.
    const [first, ...rest] = shown.map((row) => listRowWords(component, spec, row, view));
    const lead = first!.slice(0, first!.lastIndexOf(': ') + 2);
    return [[first!, ...rest.map((w) => (lead.length > 2 && w.startsWith(lead) ? w.slice(lead.length) : w))].join(', ')];
  });
  if (lists.length === 0) return [];
  const rest = more > 0 ? `; and ${more} more, listed under “${WORDS.keepsFrom(base.replace(/^the /, ''))}” in its editor` : '';
  return [`Still has from ${base}: ${lists.join('; ')}${rest}.`];
}

/** The game tables of the lists a component adds rows to or takes rows from, for "Game lists it writes to". */
export function editedListTables(component: ModComponent): string[] {
  return Object.entries(component.lists ?? {}).filter(([, e]) => (e?.added?.length ?? 0) + (e?.removed?.length ?? 0) > 0).map(([table]) => gameTableOf(table));
}

/** Every added child row of a component as GameData tables, for a generator that writes a fresh row in XML. */
export function childRowTables(component: ModComponent, parents: Record<string, string>, words?: WordsWriter, writtenElsewhere?: ReadonlySet<string>, names?: TypeNames): { tables: GameDataTable[]; details: string[] } {
  const tables: GameDataTable[] = [];
  const details: string[] = [];
  // Lists every new item starts with (a civilization's starting kit): all their rows, edited or not; not those the
  // generator writes itself (`writtenElsewhere`: a new civilization's leader's goals and attitudes).
  const starting = allChildTableSpecs().filter((spec) => spec.startsWith && spec.kinds.includes(kindOf(component) as ComponentKind) && !writtenElsewhere?.has(spec.table));
  for (const spec of starting) {
    const parentType = parents[spec.parent];
    if (!parentType) continue;
    const edit = component.lists?.[spec.table] ?? {};
    const rows = rowsAfterList(spec, undefined, edit, { component }).map((r) => resolveStartRow(r, component));
    if (rows.length > 0) tables.push({ name: gameTableOf(spec.table), rows: rows.map((r, i) => ({ [spec.parent]: parentType, ...storedRow(spec, r, i, words) })) });
    if ((edit.added?.length ?? 0) > 0 || (edit.removed?.length ?? 0) > 0 || (edit.order?.length ?? 0) > 0) details.push(...explainChildRows(spec, edit, undefined, { component }, component, names));
  }
  for (const { spec, edit } of edits(component)) {
    if (spec.startsWith) continue;
    const parentType = parents[spec.parent];
    if (!parentType || !(edit.added?.length ?? 0)) continue;
    const added = edit.added ?? [];
    // In the stored order, for a list whose order the game reads; each row keeps its own text key.
    const rows = inOrder(spec, added, edit.order).map((r) => ({ [spec.parent]: parentType, ...storedRow(spec, r, added.indexOf(r), words) }));
    // A two-way list's rows are written for both items.
    const mirrors = rows.map((r) => mirrored(spec, parentType, r)).filter((r): r is Record<string, string | number> => !!r);
    tables.push({ name: gameTableOf(spec.table), rows: [...rows, ...mirrors] });
    details.push(...explainChildRows(spec, { added: edit.added ?? [] }, undefined, undefined, component, names));
  }
  return { tables, details };
}

/**
 * Every added child row of an item written fresh in XML (a technology, a
 * civilization), split by what it names: a row naming a Type this mod makes
 * (`ownTypes`) goes in SQL, which runs after every XML file, since that Type
 * may not exist yet when the XML runs (a promotion, unit or building is made
 * in SQL); every other row goes in the XML with the item's own row.
 */
export function freshChildRows(
  component: ModComponent,
  parents: Record<string, string>,
  words: WordsWriter | undefined,
  ownTypes: ReadonlySet<string>,
  /** Tables the generator writes itself, whose starting rows are not written here. */
  writtenElsewhere?: ReadonlySet<string>,
  names?: TypeNames
): { tables: GameDataTable[]; sqlStatements: string[]; details: string[] } {
  const xml: NonNullable<ModComponent['lists']> = {};
  const late: NonNullable<ModComponent['lists']> = {};
  for (const [table, edit] of Object.entries(component.lists ?? {})) {
    if (!edit) continue;
    const added = edit.added ?? [];
    const named = added.filter((row) => Object.values(row).some((v) => typeof v === 'string' && ownTypes.has(v)));
    xml[table] = { ...edit, added: added.filter((row) => !named.includes(row)) };
    if (named.length > 0) late[table] = { added: named };
  }
  const { tables, details } = childRowTables(component.lists ? { ...component, lists: xml } : component, parents, words, writtenElsewhere, names);
  const sqlStatements: string[] = [];
  for (const [table, edit] of Object.entries(late)) {
    const spec = childTableSpec(table);
    const parentType = spec ? parents[spec.parent] : undefined;
    if (!spec || !edit || !parentType || !spec.kinds.includes(kindOf(component) as ComponentKind)) continue;
    sqlStatements.push(`-- ${spec.label}: rows naming something this mod makes, after it exists (Modders: ${table}).`, ...childRowStatements(spec, parentType, { added: edit.added ?? [] }, words));
    details.push(...explainChildRows(spec, { added: edit.added ?? [] }, undefined, undefined, component, names));
  }
  return { tables, sqlStatements, details };
}

/** Ends the words of a row set to what it already was. */
const UNCHANGED = ' (unchanged)';
/**
 * An added row in words. One that replaces a row of the same key the base has
 * says what changes, the way a stat box does:
 * "Offence 4 → 9" for a table with one value column, else "<old row> → <new row>".
 */
function addedRowWords(spec: ChildTableSpec, label: string, row: ChildRow, names: TypeNames | undefined, sourceType?: string, item?: KeptContext): string {
  // The row the item keeps with this key, as it keeps it (a copy may leave rows out or change them).
  // (A list every new item starts with compares with those starting rows.)
  const base = sourceType || (spec.startsWith && item) ? (item ? keptBaseRowsOf(spec, sourceType, item).find((r) => sameChildKey(spec, r, row)) : baseRowsWithKey(spec, sourceType!, row)[0]) : undefined;
  const under = (r: ChildRow) => rowUnder(spec, label, r, names);
  if (!base) return under(row);
  const values = spec.columns.filter((c) => !spec.key.includes(c.column));
  if (values.length === 1) {
    const col = values[0]!.column;
    const was = childValueWords(spec, col, base[col] ?? 0) || '0';
    const now = childValueWords(spec, col, row[col] ?? 0) || '0';
    if (was === now) return `${under(row)}${UNCHANGED}`;
    // The number alone, where the row's words say that number ("+1 Science for every 2 citizens" does not say its 50).
    if ((values[0]!.kind === 'number' || values[0]!.kind === 'percent') && under(base).includes(was.replace('-', ''))) return `${describeChildKey(spec, row, names)} ${was} → ${now}`;
  }
  const was = under(base);
  const now = under(row);
  return was === now ? `${now}${UNCHANGED}` : `${was} → ${now}`;
}

/** The preview's lines for one table's edit, under the list's name on the screen: one line for what is added, one for what is removed. */
export function explainChildRows(spec: ChildTableSpec, edit: ChildRowsEdit, sourceType?: string, item?: KeptContext, of: ModComponent | undefined = item?.component, own?: TypeNames): string[] {
  const label = of ? listWords(of, spec).label : spec.label;
  const names = own ?? (item?.project ? ownNamesIn({ project: item.project, prefix: item.prefix ?? normalizeTypePrefix(item.project.properties.typePrefix) }) : undefined);
  const lines: string[] = [];
  // A row the game ignores is written, as the project holds it, but never promised as something the mod does.
  const all = (edit.added ?? []).filter((r) => !rowIgnored(spec, r)).map((r) => addedRowWords(spec, label, r, names, sourceType, item));
  // Of a list every new item starts with (a leader's 38 goals), only what is set otherwise.
  const changed = spec.startsWith && item && !isTweak(item.component) ? all.filter((w) => !w.endsWith(UNCHANGED)) : all;
  const added = changed.length > 0 ? changed : all;
  const ignored = (edit.added ?? []).filter((r) => rowIgnored(spec, r)).map((r) => describeChildKey(spec, r, names));
  if (added.length > 0) lines.push(`${label}: ${added.join('; ')}.${spec.twoWay ? ` ${spec.twoWay.note}` : ''}`);
  if (ignored.length > 0) lines.push(`${label}, ignored by the game: ${ignored.join('; ')}. This does nothing.`);
  // A removed row added again with the same key is a change of it, said once above ("3 × booster → 4 × booster").
  const removed = (edit.removed ?? []).filter((key) => !(edit.added ?? []).some((a) => sameChildKey(spec, a, key))).map((key) => {
    const base = sourceType || (spec.startsWith && item) ? (item ? keptBaseRowsOf(spec, sourceType, item).find((r) => sameChildKey(spec, r, key)) : baseRowsWithKey(spec, sourceType!, key)[0]) : undefined;
    return base ? rowUnder(spec, label, base, names) : describeChildKey(spec, key, names);
  });
  if (removed.length > 0) lines.push(`${label}, removed: ${removed.join('; ')}.${spec.twoWay ? ` ${spec.twoWay.note}` : ''}`);
  // A list whose order the game reads, put in another order: the whole list in its new order.
  if (spec.ordered && edit.order?.length) {
    const ends = rowsAfterList(spec, sourceType, edit, item);
    const unordered = rowsAfterList(spec, sourceType, { added: edit.added ?? [], removed: edit.removed ?? [] }, item);
    // The first few, which the order is about; a long list (a civilization's 59 city names) is counted.
    const FIRST = 5;
    const words = ends.slice(0, FIRST).map((r) => rowUnder(spec, label, item ? resolveStartRow(r, item.component) : r, names));
    const more = ends.length > FIRST ? `; and ${ends.length - FIRST} more, as before` : '';
    if (ends.some((r, i) => r !== unordered[i])) lines.push(`${label}, in this order (${spec.ordered.why}): ${words.join('; ')}${more}.`);
  }
  return lines;
}
