/**
 * Checks of what an item sets of another mod's settings (core/otherMods.ts): every such setting comes from
 * a mod this mod needs (a rule "Needs it": its `<Dependencies>` entry; the Mods screen refuses to turn on a mod whose
 * dependency is missing, InstalledPanel.lua 308-327), or, with a warning saying what players without it get, one it
 * only loads after (without it the game stops at a column it adds, "no such column"); its value is of the type the other mod's file declares; a row of another mod's
 * table names only that table's columns. A column no mod named adds is refused by the checks of the item's own row
 * (validate/shared.ts `checkColumns`, validateTweak, validateCivilization), with {@link notAddedWords} said there.
 */

import { andList, messageHead, possessive } from '../format';
import type { ChildRow, ChildRowsEdit, ModComponent, ModProject, ModRelationship, OtherModListComponent } from '../types';
import { childTableSpec } from '../schema/childTables';
import { listWords } from '../schema/listWords';
import {
  isGameColumn,
  learnedMods,
  modsAddingColumn,
  modsMakingTable,
  type OtherModTable,
  otherModColumnLabel,
  otherModName,
  spokenName,
  otherModRowsOf,
  otherModTableLabel,
  otherModValueProblem,
  sameName,
  storedValue,
  valuesOf,
} from '../otherMods';
import { otherModListColumnsOf, otherModListTable, otherModSettingsOf, otherModTableOf, UNWRITTEN_SETTINGS } from '../otherModItems';
import { isNumeric } from './numbers';
import type { V } from './shared';
import { baseTypeInTable, knownTableColumns } from '../schema/catalog';

const WHERE_RULES = 'under Mod properties, Advanced, “If this mod needs another mod”';

/**
 * Whether a column of an item's row is one another mod adds that this item can set: its checks are here, not with the
 * game's columns. `table` is the row's table.
 */
export function setByOtherMod(project: Pick<ModProject, 'properties'> | undefined, c: Pick<ModComponent, 'area' | 'row'>, table: string, column: string): boolean {
  if (!project || isGameColumn(table, column)) return false;
  return otherModRowsOf(c, otherModTableOf).some((r) => r.table === table) && modsAddingColumn(project, table, column).length > 0;
}

/** Whether a list of an item is one of another mod's tables that hangs on it (its checks are here). */
export function listOfOtherMod(project: Pick<ModProject, 'properties'> | undefined, c: ModComponent, table: string): boolean {
  if (!project || childTableSpec(table)) return false;
  // Rows of another mod's list: its one list (validateOtherModList checks it).
  if (c.area === 'otherModList') return (c.ext as { table?: string }).table === table;
  return otherModSettingsOf(project, c).lists.some((l) => sameName(l.table.table, table));
}

/**
 * Words for a column the game's table does not have, when this project has read other mods: none of them adds it (as
 * last read), so a later version of one may have dropped it. '' when no mod has been read.
 */
export function notAddedWords(project: Pick<ModProject, 'properties'> | undefined): string {
  const mods = project ? learnedMods(project) : [];
  if (mods.length === 0) return '';
  const named = mods.map((m) => `${otherModName(m)}${m.learned.version !== null ? ` (version ${m.learned.version})` : ''}`).join(', ');
  return ` None of the mods named under Mod properties adds it as 5CAM last read them (${named}): if one used to, its newer version no longer has it.`;
}

type Say = (severity: 'error' | 'warning', message: string, field?: string) => void;

/** A column that says it holds a game table's names (REFERENCES Units(Type)) and names one neither the game nor this mod has. */
function namesNothing(v: V, reference: string | undefined, value: unknown): boolean {
  return !!reference && !!knownTableColumns(reference)?.includes('Type') && typeof value === 'string' && value !== '' && !baseTypeInTable(reference, value) && !v.projectTypesByTable?.get(reference)?.has(value);
}

/**
 * Whether the mod giving a setting lets it be written: one this mod needs, always; one it only loads after when both are
 * on, with a warning saying what players without it get (its lists are made empty stand-ins, its columns cannot be
 * guarded, so the item's file of its settings stops there: generate/otherMods.ts, game test G517); one it cannot be used
 * with, never.
 */
function fromWhom(say: Say, mods: ModRelationship[], what: string, field: string, column: boolean): void {
  if (mods.some((m) => m.relation === 'dependency')) return;
  const m = mods[0]!;
  const name = otherModName(m);
  if (m.relation === 'block') {
    say('error', `it sets ${what}, which ${name} adds, but this mod cannot be used with ${name}. Choose “Needs it” for ${name} ${WHERE_RULES}, or remove the setting.`, field);
    return;
  }
  say(
    'warning',
    column
      ? `it sets ${what}, which ${name} adds, and this mod only loads after ${name} when both are on. For players without ${name}, the game stops reading this item’s settings of other mods, so they do nothing; the rest of the mod should still work. Choose “Needs it” for ${name} ${WHERE_RULES} if your mod should not run without it.`
      : `it sets ${what}, which ${name} makes, and this mod only loads after ${name} when both are on: for players without it, 5CAM makes the list empty first, so these entries do nothing and nothing stops. Choose “Needs it” for ${name} ${WHERE_RULES} if your mod should not run without it.`,
    field,
  );
}

/**
 * The checks of rows added to or removed from another mod's table (an item's list hanging on it by `parent`, or the
 * rows of the kind "Rows of another mod's list"): each column one the table has as last read, each value of its type and
 * naming what exists, every column that must be filled in filled, a removed row matched by at least one value; and a
 * table made "if not exists" said to be shared.
 */
export function checkOtherModRows(v: V, say: Say, mod: ModRelationship, t: OtherModTable, edit: ChildRowsEdit, field: string, parent?: string): void {
  const label = `“${otherModTableLabel(t.table)}” (Modders: ${t.table})`;
  const adds = (edit.added?.length ?? 0) > 0;
  // A table 5CAM read no column of it can write (an INTEGER PRIMARY KEY alone), or one with a column that must be filled
  // in under a name 5CAM does not write: no line of it can be added.
  if (adds && t.columns.length === 0) say('error', `${label}: 5CAM found no setting in this list that it can fill in, so an entry added to it would hold nothing. Remove the entries.`, field);
  if (adds && t.unwritable?.length) say('error', `${label}: every entry of this list needs ${andList(t.unwritable.map((n) => `“${spokenName(n)}”`))}, which 5CAM cannot fill in, so the game would refuse the entries. Remove them.`, field);
  if ((adds || (edit.removed?.length ?? 0) > 0) && t.unsupported?.length) {
    say('warning', `${label}: 5CAM could read only part of this list, so the game may still refuse an entry that looks right here. Try the mod in a game. (Modders: not checked: ${t.unsupported.join('; ')}.)`, field);
  }
  const check = (r: ChildRow, where: string, removed: boolean) => {
    for (const [column, value] of Object.entries(r)) {
      const col = t.columns.find((x) => sameName(x.column, column));
      if (!col || sameName(column, parent)) {
        say('error', `${where}: ${sameName(column, parent) ? 'names its item itself, which 5CAM writes' : `has a setting ${possessive(otherModName(mod))} list does not have as last read (Modders: ${column})`}. Remove the entry and add it again.`, field);
        continue;
      }
      const want = otherModValueProblem(col.kind, value);
      if (want && value !== '') say('error', `${where}: “${otherModColumnLabel(column)}” takes ${want}, but it is set to ${String(value)}.`, field);
      else if (namesNothing(v, col.reference, value)) say('error', `${where}: “${otherModColumnLabel(column)}” is set to something that neither the game nor this mod has (Modders: ${String(value)}). Choose another, or remove it.`, field);
    }
    if (removed) {
      if (!Object.values(r).some((x) => x !== '' && x !== undefined)) say('error', `${where}: an entry to remove gives no value, so it would remove ${parent ? 'every entry of the item (to do that on purpose, press “Remove every entry of this list naming this item (from any mod)…”)' : 'every entry of the list'}. Give the values of the entries to remove.`, field);
      return;
    }
    // A column that must have a value (NOT NULL with no starting value): the game refuses the row without it. A value
    // given as nothing (null) is refused in any NOT NULL column, a starting value or not: it is written as NULL.
    for (const col of t.columns) {
      if (col.column === parent) continue;
      const value = storedValue(r, col.column) as unknown;
      if (col.required && (value === undefined || value === '' || value === null)) say('error', `${where}: “${otherModColumnLabel(col.column)}” must be filled in, as ${otherModName(mod)} declares it; the game would refuse the entry and stop there.`, field);
      else if (col.notNull && value === null) say('error', `${where}: “${otherModColumnLabel(col.column)}” is set to nothing, which ${otherModName(mod)} does not allow; the game would refuse the entry and stop there. Type a value, or leave it empty for its starting value.`, field);
    }
  };
  // Two lines added with the same value of a column that takes each value once (UNIQUE, a PRIMARY KEY), or of a set of
  // columns that does: the game refuses the second and stops there. A line left blank takes the starting
  // value; one set to nothing (NULL) matches no other.
  const keys = [...t.columns.filter((c) => c.unique).map((c) => [c.column]), ...(t.keys ?? [])];
  // Every line of an item names the item: a key of the item's column alone takes one line of the item, at most.
  if (parent && keys.some((k) => k.every((x) => sameName(x, parent))) && (edit.added?.length ?? 0) > 1) {
    say('error', `${label}: ${otherModName(mod)} takes one entry per item in this list, so only one entry can be added; the game would refuse the second and stop there.`, field);
  }
  const unique = keys.map((k) => k.filter((x) => !sameName(x, parent))).filter((k) => k.length > 0);
  for (const key of unique) {
    const seen = new Map<string, number>();
    (edit.added ?? []).forEach((r, i) => {
      const values = key.map((column) => {
        const col = t.columns.find((c) => c.column === column);
        const raw = storedValue(r, column) as unknown;
        const given = raw === undefined || raw === '' ? col?.default : raw;
        // Yes is stored as 1, and a column of words keeps a number as its words, so 1 and '1' are one value there.
        const plain = typeof given === 'boolean' ? Number(given) : given;
        const v = col?.kind === 'text' && typeof plain === 'number' ? String(plain) : plain;
        return v === undefined || v === null ? undefined : JSON.stringify(typeof v === 'string' && col && col.kind !== 'text' && col.kind !== 'any' && isNumeric(v) ? Number(v) : v);
      });
      if (values.some((v) => v === undefined)) return;
      const k = values.join('|');
      const first = seen.get(k);
      if (first !== undefined) say('error', `${label}, entry ${i + 1}: it has the same ${key.map(otherModColumnLabel).map((x) => `“${x}”`).join(' and ')} as entry ${first + 1}, and ${otherModName(mod)} takes each only once; the game would refuse the entry and stop there.`, field);
      else seen.set(k, i);
    });
  }
  // Every row of the item's: only where the rows name their item (an item's list), never a whole list of no item.
  if (edit.removedAll && !parent) say('error', `${label}: it removes every entry of a list that belongs to no item, other mods’ included. Give the values of the entries to remove instead.`, field);
  (edit.added ?? []).forEach((r, i) => check(r, `${label}, entry ${i + 1}`, false));
  (edit.removed ?? []).forEach((r, i) => check(r, `${label}, removed entry ${i + 1}`, true));
  if (t.ifNotExists && ((edit.added?.length ?? 0) > 0 || (edit.removed?.length ?? 0) > 0 || edit.removedAll)) {
    say(
      'warning',
      `${label} is a list that several mods may share. If another mod you play with made it first with different settings, an entry using a setting that one lacks stops the game reading the rest. Use only the settings that all those mods have. (Modders: CREATE TABLE IF NOT EXISTS.)`,
      field,
    );
  }
}

export function validateOtherModSettings(v: V, c: ModComponent): void {
  const project = v.project;
  if (!project) return;
  const say: Say = (severity, message, field) => v.issues.push({ severity, componentId: c.id, message: `${messageHead(c.name)}${message}`, ...(field ? { field } : {}) });
  const err = (message: string, field?: string) => say('error', message, field);
  // Settings of its own kind no row of it writes: with no mod read, or a unique unit or building, which uses the game's
  // kind. Checked first: the checks below need a mod read.
  const classColumns = (c.ext as { classColumns?: Record<string, unknown> } | undefined)?.classColumns ?? {};
  const classRow = otherModRowsOf(c, otherModTableOf).find((r) => r.holder === 'class');
  if (!classRow) {
    const table = c.area === 'building' ? 'BuildingClasses' : 'UnitClasses';
    for (const column of Object.keys(classColumns)) {
      err(`it has a setting from another mod that is not written (Modders: ${table}.${column}), because ${(c.ext as { availability?: { mode?: string } }).availability?.mode === 'unique' ? 'an item for one civilization cannot have it' : 'this item cannot have it'}. Press “Remove them” under “${UNWRITTEN_SETTINGS}”.`, `${table}.${column}`);
    }
  }
  if (learnedMods(project).length === 0) {
    if (classRow) for (const column of Object.keys(classColumns)) err(`it has a setting that neither the game nor a mod named under Mod properties has (Modders: ${classRow.table}.${column}), so it is not written. Press “Remove them” under “${UNWRITTEN_SETTINGS}”, or choose the mod that adds it again under Mod properties.`, `${classRow.fieldPrefix}${column}`);
    return;
  }

  // Its columns, on each of its rows.
  for (const row of otherModRowsOf(c, otherModTableOf)) {
    for (const [column, value] of Object.entries(valuesOf(c, row))) {
      if (isGameColumn(row.table, column)) continue;
      const found = modsAddingColumn(project, row.table, column);
      const giver = found.find((f) => f.mod.relation === 'dependency') ?? found[0];
      // Its box goes by the column as the mod spells it now, whatever spelling the value was stored under.
      const field = `${row.fieldPrefix}${giver?.col.column ?? column}`;
      // Its own kind's settings are checked only here (the others with the game's columns of their row).
      if (found.length === 0 && row.holder === 'class') err(`it has a setting that neither the game nor a mod named under Mod properties has (Modders: ${row.table}.${column}). Remove it.${notAddedWords(project)}`, field);
      if (!giver) continue;
      const label = `“${otherModColumnLabel(column)}” (Modders: ${row.table}.${column})`;
      fromWhom(say, found.map((f) => f.mod), label, field, true);
      if (value === '') err(`${label} was added but has no value. Type a value or remove it.`, field);
      else if (value === null && giver.col.notNull) err(`${label} is empty, which ${otherModName(giver.mod)} does not allow, so the game would stop there. Type a value or remove it.`, field);
      else {
        const want = otherModValueProblem(giver.col.kind, value);
        if (want) err(`${label} takes ${want}, as ${otherModName(giver.mod)} asks, but it is set to ${String(value)}.`, field);
        else if (namesNothing(v, giver.col.reference, value)) err(`${label} is set to something that neither the game nor this mod has (Modders: ${String(value)}). Choose another, or remove it.`, field);
      }
    }
  }

  // Another mod's settings on rows of the item's own lists.
  for (const lc of otherModListColumnsOf(project, c)) {
    (c.lists?.[lc.spec.table]?.added ?? []).forEach((r, i) => {
      for (const b of lc.boxes) {
        const value = storedValue(r, b.col.column);
        if (value === undefined) continue;
        const label = `${listWords(c, lc.spec).label}, entry ${i + 1}: “${otherModColumnLabel(b.col.column)}” (Modders: ${lc.table}.${b.col.column})`;
        fromWhom(say, modsAddingColumn(project, lc.table, b.col.column).map((f) => f.mod), label, lc.field, true);
        const want = value === '' ? 'a value' : otherModValueProblem(b.col.kind, value);
        if (want) err(`${label} takes ${want}, as ${otherModName(b.mod)} declares it, but it is set to ${String(value) || 'nothing'}.`, lc.field);
        else if (namesNothing(v, b.col.reference, value)) err(`${label} is set to something that neither the game nor this mod has (Modders: ${String(value)}). Choose another, or remove it.`, lc.field);
      }
    });
  }

  // Rows of another mod's tables.
  const lists = otherModSettingsOf(project, c).lists;
  for (const [table, edit] of Object.entries(c.lists ?? {})) {
    if (!edit || childTableSpec(table)) continue;
    const list = lists.find((l) => sameName(l.table.table, table));
    if (!list) continue;
    fromWhom(say, modsMakingTable(project, table).map((f) => f.mod), `entries of “${otherModTableLabel(table)}” (Modders: ${table})`, list.table.table, false);
    checkOtherModRows(v, say, list.mod, list.table, edit, list.table.table, list.parent);
  }
}

/** Checks of each rule naming a mod 5CAM has read (validate/index.ts validateModRelationships). */
export function otherModRuleWarnings(project: ModProject): string[] {
  const out: string[] = [];
  for (const m of learnedMods(project)) {
    const name = otherModName(m);
    if (m.learned.unread.length > 0) {
      out.push(`5CAM could not read ${m.learned.unread.length === 1 ? 'one of the files' : `${m.learned.unread.length} of the files`} ${name} runs (${m.learned.unread.slice(0, 3).join(', ')}${m.learned.unread.length > 3 ? ', …' : ''}), so any settings ${m.learned.unread.length === 1 ? 'it adds are' : 'they add are'} not offered. Choose the mod again to read it afresh.`);
    }
    const v = m.learned.version;
    if (v !== null && ((m.minVersion ?? 0) > v || (m.maxVersion ?? 999) < v)) {
      out.push(`${name} was read at version ${v}, outside the versions this mod accepts (${m.minVersion ?? 0} to ${m.maxVersion ?? 999}): its settings may differ in the versions it accepts. Choose the mod again, or change the versions.`);
    }
    if (m.learned.unclear?.length) {
      out.push(`5CAM could not follow everything ${name} changes in the game’s lists, so what you see here may differ from what the game has. Check that mod’s own description. (Modders: ${m.learned.unclear.slice(0, 2).join('; ')}${m.learned.unclear.length > 2 ? '; …' : ''}.)`);
    }
    if (m.relation === 'block') out.push(`${name} is read for its settings, but this mod cannot be used with it: none of its settings can be set. Choose “Needs it” if this mod builds on it.`);
  }
  return out;
}

/** Every setting of other mods this mod's items set, by mod title: the reasons it needs each (What players need). */
export function otherModUses(project: ModProject): { title: string; id: string; uses: { componentId: string; name: string; field: string; words: string }[] }[] {
  return learnedMods(project).map((m) => {
    const uses: { componentId: string; name: string; field: string; words: string }[] = [];
    for (const c of project.components) {
      const { boxes, lists } = otherModSettingsOf(project, c);
      for (const b of boxes) {
        if (b.mod !== m) continue;
        const value = storedValue(valuesOf(c, b.row), b.col.column);
        if (value !== undefined && value !== '') uses.push({ componentId: c.id, name: c.name, field: b.field, words: `${c.name || 'Unnamed'}: ${otherModColumnLabel(b.col.column)}` });
      }
      // Rows of its tables an item adds or removes, or every row of the item's removed: each needs the mod.
      const writes = (table: string) => {
        const e = storedValue(c.lists, table);
        return !!e && ((e.added?.length ?? 0) > 0 || (e.removed?.length ?? 0) > 0 || !!e.removedAll);
      };
      for (const l of lists) {
        if (l.mod === m && writes(l.table.table)) uses.push({ componentId: c.id, name: c.name, field: l.table.table, words: `${c.name || 'Unnamed'}: ${otherModTableLabel(l.table.table)}` });
      }
      // Rows of another mod's list that hangs on no item (its own kind of item).
      if (c.area === 'otherModList') {
        const found = otherModListTable(project, c as OtherModListComponent);
        if (found?.mod === m && writes(c.ext.table as string)) uses.push({ componentId: c.id, name: c.name, field: found.table.table, words: `${c.name || 'Unnamed'}: ${otherModTableLabel(found.table.table)}` });
      }
      for (const lc of otherModListColumnsOf(project, c)) {
        const used = lc.boxes.filter((b) => b.mod === m && (c.lists?.[lc.spec.table]?.added ?? []).some((r) => ![undefined, ''].includes(storedValue(r, b.col.column) as string | undefined)));
        if (used.length) uses.push({ componentId: c.id, name: c.name, field: lc.field, words: `${c.name || 'Unnamed'}: ${listWords(c, lc.spec).label}, ${used.map((b) => otherModColumnLabel(b.col.column)).join(', ')}` });
      }
    }
    return { title: otherModName(m), id: m.id, uses };
  });
}
