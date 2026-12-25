/**
 * Checks the child rows a component adds or removes (`ItemEditBase.lists`)
 * against the table specs in src/core/schema/childTables. Every other problem
 * names the table as its `field` (or, for a table a typed field edits, that
 * field: `editField`), so "Go to" lands on its rows.
 *
 * Warning, with no field (no control shows such rows; they are not written):
 * a table this kind may not write, or one no spec knows.
 * Errors: a column the
 * table does not have, a row missing a key column, two added rows with the
 * same key, a value of the wrong sort (a Type that is neither the game's nor
 * this project's, a word in a number column, a flag other than Yes/No), a
 * row its spec's `rowError` refuses, and a row of a two-way list naming the
 * item itself.
 * Warnings: a removed row the item it is based on does not have (nothing to
 * remove), and an added row whose amounts are all 0 (it gives nothing).
 */

import type { ChildRow, ChildRowKey, ModComponent, ValidationIssue } from '../types';
import type { NeededContext } from '../schema/childTables/types';
import { improvementRowsFor, itemType, itemView, viewOfType, type ItemView } from '../itemView';
import { tweakTargetInfo } from '../schema/tweaks';
import { hasBaseRows } from '../schema/baseRows';
import { BASE_MAIN } from '../schema/baseRows.generated';
import { cloneRelationship } from '../schema/cloneCoverage';
import {
  allChildTableSpecs,
  keptBaseRowsOf,
  childKeyParts,
  numberKeyColumn,
  childTableSpec,
  childValueKnown,
  choiceValues,
  sameChildKey,
  componentSourceType,
  describeChildKey,
  describeChildRow,
  keyIsYield,
  listParentOf,
  mirroredRowsFrom,
  type ChildColumnSpec,
  type ChildTableSpec,
} from '../schema/childTables';
import { beyondGameWhole, viewsOf, type V } from './shared';
import { isNumeric } from './numbers';
import { componentTypeName } from '../ids';
import { baseChildRows } from '../schema/baseRows';
import { humanizeType, messageHead, quotedName } from '../format';
import { TECHNOLOGIES } from '../schema/civ5data';
import { columnSpec } from '../schema/tableFields';
import { DB_FLAVOR_RANGES } from '../schema/civ5db.generated';
import { typePackage } from '../schema/catalog';
import { ownNamesIn, withOwnNames } from '../itemView';
import { isYes } from '../yes';
import { listWords } from '../schema/listWords';
import { fieldLabel } from '../schema/fieldLabels';
import { characterProblem } from './characters';
import { missingItemName } from '../missingName';
import { basedOn, isNew, isTweak, kindOf, ROW_KEY_MISSING } from '../types';
import { notABasis } from '../schema/tweaks';
import { listOfOtherMod } from './otherMods';
import { ruleEndsAs } from './rulePairs';
import { ruleTitleByName } from '../schema/ruleTopics';
import { otherModListColumnsOf } from '../otherModItems';
import { sameName } from '../otherMods';

const TECH_LABELS = new Map(TECHNOLOGIES.map((t) => [t.type, t.label]));

/** A game name nothing has, for a message: an item of this mod's, deleted since, by its name; else as it is. */
function missingWords(value: string | number, prefix: string): string {
  const name = missingItemName(String(value), prefix);
  return name ? `${quotedName(name)} (Modders: ${String(value)})` : `“${String(value)}”`;
}

/** Why `value` does not fit column `col`, or undefined when it does; a warning when the game takes the row but ignores it. */
function badValue(v: V, col: ChildColumnSpec, value: string | number, added = true): { severity: 'error' | 'warning'; text: string; names?: boolean } | undefined {
  switch (col.kind) {
    case 'ref': {
      const own = col.refTable ? v.projectTypesByTable?.get(col.refTable) : undefined;
      // A limited list accepts only what it offers (and this mod's own): the game table holds the values it leaves out.
      const fits = col.limit ? typeof value === 'string' && (choiceValues(col.ref).has(value) || !!own?.has(value)) : typeof value === 'string' && childValueKnown(col, value, own);
      if (fits) return undefined;
      // One of the game's choices the list leaves out: the game reads the row and ignores it, or breaks on it.
      // Only a row it adds: taking such a row away harms nothing.
      const harm = added && col.limit?.harmful && typeof value === 'string' ? col.limit.harmful[value] : undefined;
      if (harm) return { severity: 'error', text: harm };
      // Taking such a row away is not using it: whether there is one to take away is said apart (nothing to remove).
      if (col.limit && typeof value === 'string' && choiceValues(col.limit.of).has(value)) return added ? { severity: 'warning', text: col.limit.why } : undefined;
      return { severity: 'error', text: `“${col.label}” is set to ${missingWords(value, v.prefix)}, which neither the game nor this mod has. Choose another, or remove the entry.`, names: true };
    }
    case 'flag':
      return value === 0 || value === 1 || value === '0' || value === '1' ? undefined : { severity: 'error', text: `“${col.label}” must be Yes or No.` };
    case 'number':
    case 'percent':
      if (!isNumeric(value)) return { severity: 'error', text: `“${col.label}” must be a number.` };
      // Every number column of a list the game has holds whole numbers (tests/fixtures/civ5-schema.json: no list has a
      // float column); a fraction is cut off when the row is read. The box takes whole numbers, as the typed fields did.
      if (!Number.isInteger(Number(value))) return { severity: 'error', text: `“${col.label}” must be a whole number, but it is ${String(value)}.` };
      if (beyondGameWhole(value)) return { severity: 'error', text: `“${col.label}” is ${beyondGameWhole(value)}.` };
      // `min` is on the value the box takes, not the stored one (a scale may turn turns into hundredths, or flip the sign).
      if (col.min !== undefined && Number(value) / (col.scale ?? 1) < col.min) return { severity: 'error', text: `“${col.label}” must be at least ${col.min}.` };
      return undefined;
    case 'text':
    case 'words':
      return String(value).trim() ? undefined : { severity: 'error', text: `“${col.label}” is empty.` };
  }
}

/** `text` with each of this mod's own Types in it said by its item's name (a game Type stays: its words are elsewhere). */
function ownNames(v: V, text: string): string {
  // (The class of its unit or building too.)
  return withOwnNames(text, viewsOf(v));
}


/** What a spec's `neededWhen` or `rowWarning` may read about the item: a reading of its view. */
function neededContext(view: ItemView): NeededContext {
  const ctx = view.context;
  const c = view.component!;
  return {
    component: c,
    mode: view.mode,
    view,
    viewOf: (table, type) => viewOfType(table, type, ctx),
    ownType: view.ownType,
    project: view.project,
    prefix: view.prefix,
    value: (column) => view.get(column),
    valueOf: (other, column) => itemView(other, ctx).get(column),
    typeOf: (other) => itemType(other, view.prefix),
    baseRows: (table) => view.keptRows(table).length,
    sourceType: view.sourceType,
    sourceRows: (table) => (view.sourceType ? (baseChildRows(table, view.sourceType) as ChildRow[]) : []),
    endRows: (table) => view.rows(table),
  };
}

/**
 * A row's place among the rows a list adds, when the list is drawn a row each (the list field's rows, keyed
 * `<table>#<place in added>`), so a problem about that row carries it (`ValidationIssue.row`) and "Go to" lands on the
 * row, falling back to the list. Undefined for a row the list does not add (by identity) or a list drawn otherwise: a
 * box per key, lines by choice, a presentation of its own, or a control of the new item's editor (`editField`).
 * Read by this file's rows and by the item rules about one row (validate/ruinAndWonderRules.ts, a shared list's row).
 */
export function drawnRowPlace(spec: ChildTableSpec, c: ModComponent, added: readonly ChildRow[] | undefined, row: ChildRowKey | undefined): number | undefined {
  const field = !isTweak(c) && spec.editField ? spec.editField : spec.table;
  const present = spec.presentNewOnly && isTweak(c) ? undefined : spec.present;
  if (!row || boxPerKey(spec, c) || present || field !== spec.table) return undefined;
  const at = (added ?? []).indexOf(row as ChildRow);
  return at >= 0 ? at : undefined;
}

/**
 * The place, for "Go to", of the first row the item adds to `table` whose `column` is `value` (the policy it names in
 * Requires): a rule about one added row lands on it. Undefined when no added row names it, or the list draws no rows.
 */
export function addedRowPlace(c: ModComponent, table: string, column: string, value: string): number | undefined {
  const spec = childTableSpec(table);
  const added = c.lists?.[table]?.added;
  const row = added?.find((r) => String(r[column] ?? '') === value);
  return spec && row ? drawnRowPlace(spec, c, added, row) : undefined;
}

/** Whether a list is drawn as a box per key (a yield grid, the goal boxes): its rows' problems go to their boxes. */
function boxPerKey(spec: ChildTableSpec, c: ModComponent): boolean {
  if (spec.key.length !== 1) return false;
  const present = spec.presentNewOnly && isTweak(c) ? undefined : spec.present;
  // A new civilization's leader: a box per goal and attitude of the AI behaviour tab's own.
  return present === 'yieldGrid' || present === 'flavours' || (isNew(c, 'civilization') && /^Leader_(Flavors|MajorCivApproachBiases|MinorCivApproachBiases)$/.test(spec.table));
}

/** Lists the item's own setting (or base) asks for (`neededWhen`) that it ends with none of: checked even when it has no list rows at all. */
function validateNeededLists(view: ItemView): ValidationIssue[] {
  const c = view.component!;
  const out: ValidationIssue[] = [];
  // A change with no game row chosen yet has no lists to need: only "pick one" is said (validateTweak.ts).
  // Nor has one whose game row is not offered (a World Congress project's city focus, written by hand): its row's problem is said.
  if (isTweak(c) && (!c.row.existing || (c.area !== 'defines' && !tweakTargetInfo(c.area).types.has(c.row.existing)))) return out;
  // Nor a new item based on a game row its kind may not start from (a World Congress project's city focus): its row's problem is said.
  if (!isTweak(c) && notABasis(kindOf(c), basedOn(c))) return out;
  let item: NeededContext | undefined;
  for (const spec of allChildTableSpecs()) {
    const need = spec.neededWhen;
    if (!need || !spec.kinds.includes(kindOf(c))) continue;
    // A change edits only its own area's lists.
    if (isTweak(c) && !tweakTargetInfo(c.area).childTables.some((t) => t.table === spec.table)) continue;
    item ??= neededContext(view);
    const asked = (need.column === undefined || isYes(view.get(need.column))) && (need.when === undefined || need.when(item));
    if (!asked) continue;
    if (view.rows(spec.table).some((r) => need.counts?.(r, item!) ?? true)) continue;
    const text = typeof need.why === 'string' ? need.why : need.why(item);
    out.push({ severity: 'warning', componentId: c.id, field: spec.table, message: `${messageHead(c.name)}${listWords(c, spec).label}: ${text}` });
  }
  return out;
}

/**
 * Lists where a row of zeros says something: a goal's weight or an attitude of 0 is one, a build's rule for a forest
 * keeps it with no more work, and a numbered row counts by its place.
 */
const zeroCounts = (spec: ChildTableSpec) => !!spec.place || spec.table === 'BuildFeatures' || spec.key.some((k) => k === 'FlavorType' || k.endsWith('ApproachType'));

/** Whether a row's amounts are all 0 and nothing else in it is set: a row just added starts them there, and the game then gives nothing. */
function givesNothing(spec: ChildTableSpec, row: ChildRow): boolean {
  if (zeroCounts(spec)) return false;
  const rest = spec.columns.filter((c) => !spec.key.includes(c.column));
  const amounts = rest.filter((c) => (c.kind === 'number' || c.kind === 'percent') && row[c.column] !== undefined && row[c.column] !== '');
  const others = rest.filter((c) => c.kind !== 'number' && c.kind !== 'percent');
  return amounts.length > 0 && amounts.every((c) => Number(row[c.column]) === 0) && others.every((c) => [undefined, '', 0, '0'].includes(row[c.column] as never));
}

export function validateChildRows(v: V, c: ModComponent): void {
  const view = itemView(c, viewsOf(v));
  v.issues.push(...validateNeededLists(view));
  const tables = Object.entries(c.lists ?? {});
  if (tables.length === 0) return;

  const source = componentSourceType(c);
  const parentTable = cloneRelationship(kindOf(c))?.parentTable;
  // Only a base row of the game has rows to remove; a base that is this mod's own is not checked.
  const sourceIsBase = !!source && !!parentTable && hasBaseRows(parentTable) && BASE_MAIN[parentTable]?.rows[source] !== undefined;

  for (const [table, edit] of tables) {
    if (!edit) continue;
    const spec = childTableSpec(table);
    // A change's list outside its area is reported by validateTweak, in the area's words; once is enough.
    if (isTweak(c) && !tweakTargetInfo(c.area).childTables.some((t) => t.table === table)) continue;
    // Another mod's table that hangs on this item (validate/otherMods.ts).
    if (!spec && listOfOtherMod(v.project, c, table)) continue;
    if (!spec || !spec.kinds.includes(kindOf(c))) {
      // No control shows such rows (a hand edit or another version left them), so nothing can lead to them:
      // they are not written, which a warning with no field says.
      v.issues.push({ severity: 'warning', componentId: c.id, message: `${messageHead(c.name)}it holds settings it cannot change (Modders: ${table}), left by a hand edit or another version of 5CAM; they are not written.` });
      continue;
    }
    // A table a control of a new item's editor edits in its own shape (`editField`: a building's yield modifiers, a
    // civilization's start bias) is shown by that control: its problems go there. A change's rows are the table's own.
    const field = view.mode === 'new' && spec.editField ? spec.editField : table;
    // The list as the screen names it (core/schema/listWords.ts).
    const label = listWords(c, spec).label;
    // A problem about one row of a list drawn as a box per key (a yield grid, a goal's box) goes to that key's box, so
    // Go to lands on it ('Building_YieldChanges.YIELD_GOLD'); the rest go to the list.
    const boxes = boxPerKey(spec, c);
    // A list of lines by choice (a leader's lines by situation): a row's problem goes to its choice's heading.
    const byChoice = spec.present === 'lines' && !(spec.presentNewOnly && isTweak(c));
    const fieldOf = (row?: ChildRowKey) => {
      const value = row && (boxes || byChoice) ? row[spec.key[0]!] : undefined;
      if (typeof value !== 'string' || !value || field !== table) return field;
      // A line goes to its own box (`<table>.<choice>.<place in added>`), Go to falling back to its heading.
      const at = byChoice ? (edit.added ?? []).indexOf(row as ChildRow) : -1;
      return at >= 0 ? `${table}.${value}.${at}` : `${table}.${value}`;
    };
    // A row of a list drawn a row each (the list field's rows, keyed `<table>#<place in added>`): the problem carries its
    // place, so Go to lands on that row (falling back to the list); its field stays the list's.
    const rowOf = (row?: ChildRowKey) => drawnRowPlace(spec, c, edit.added, row);
    const say = (severity: 'error' | 'warning', message: string, row?: ChildRowKey, code?: string) => {
      const at = rowOf(row);
      v.issues.push({ severity, ...(code ? { code } : {}), componentId: c.id, field: fieldOf(row), ...(at !== undefined ? { row: at } : {}), message: `${messageHead(c.name)}${message}` });
    };
    if (spec.noEffect && (edit.added?.length ?? 0) > 0) say('warning', `${label} does nothing in the game: ${spec.noEffect}. Remove its entries unless you want them for another mod.`);
    const known = new Set(spec.columns.map((col) => col.column));
    const names = ownNamesIn(viewsOf(v));
    /** A yield as it is ("no Faith"), another entry in quotation marks. */
    const keyNamed = (key: ChildRowKey) => { const words = describeChildKey(spec, key, names); return words && !keyIsYield(key) ? `“${words}”` : words; };
    const where = (row: ChildRow) => describeChildRow(spec, row, names) || 'an entry';
    // A row named by its key (" (Yield: Gold)"), never by a describe line that would fill its blanks with 0.
    const named = (row: ChildRow) => {
      const key = describeChildKey(spec, row, names);
      return key ? ` (${key})` : '';
    };
    // Columns another mod adds to this list's game table, which a row may set (checked in validate/otherMods.ts).
    const fromOthers = (v.project ? otherModListColumnsOf(v.project, c).find((l) => l.spec.table === spec.table)?.boxes : undefined) ?? [];
    const checkRow = (row: ChildRow, what: 'added' | 'removed') => {
      for (const col of Object.keys(row)) {
        if (!known.has(col) && fromOthers.some((b) => sameName(b.col.column, col)) && what === 'added') continue;
        // A setting the game has that 5CAM leaves to the game on purpose (`noBox`) is not written: say so truly.
        if (!known.has(col) && spec.noBox?.[col]) say('warning', `${label}: ${where(row)} has a setting 5CAM leaves to the game (Modders: ${col}), so it is not written: ${spec.noBox[col]}`, row);
        else if (!known.has(col)) say('error', `${label}: ${where(row)} has a setting the game does not have (Modders: ${col}). Remove the entry and add it again.`, row);
      }
      for (const k of spec.key) {
        // A number key column's blank is 0 (a theming bonus's "whose works"): nothing to choose.
        if ((row[k] === undefined || row[k] === '') && !numberKeyColumn(spec, k)) {
          const col = spec.columns.find((x) => x.column === k);
          const named = (col?.label ?? k).toLowerCase();
          // A key of words is typed, not chosen (a leader's line).
          const missing = col?.kind === 'words' ? `an entry has no ${named}. Type them, or remove the entry.` : `an entry has no ${named} chosen. Choose one, or remove the entry.`;
          if (what === 'added') say('error', `${label}: ${missing}`, row, ROW_KEY_MISSING);
          else say('error', `${label}: an entry it takes away names no ${named}. Undo taking it away.`, row);
        }
      }
      for (const col of spec.columns) {
        const value = row[col.column];
        if (value === undefined || value === '') {
          if (what === 'added' && col.required && !spec.key.includes(col.column)) say('error', `${label}${named(row)}: “${col.label}” is empty. Fill it in, or remove the entry.`, row);
          continue;
        }
        // Words with a character XML 1.0 cannot carry would be changed silently by the text writer: refused.
        // The one check of what a text can hold (./characters.ts): a name list's words are one line each.
        // A box of names is the list's own box ("City names"); a row's box is its column's, the row named.
        const names = spec.present === 'names';
        const problem = what === 'added' && (col.kind === 'words' || col.kind === 'text') && typeof value === 'string' ? characterProblem(names ? label : col.label, value, names) : undefined;
        if (problem) say('error', names ? problem : `${label}${named(row)}: ${problem}`, row);
        const found = badValue(v, col, value, what === 'added');
        // A list a beginner reads in words alone (a leader's lines) names an unknown value's code only in the aside.
        const bad = found?.names && spec.present === 'lines' ? { ...found, text: `${col.label}: this entry names one the game does not have (Modders: ${String(value)}). Choose another, or remove the entry.` } : found;
        // An unknown value names itself; any other problem names its row first.
        if (bad) say(bad.severity, `${label}${bad.names ? '' : named(row)}: ${bad.text}`, row);
        // An AI flavour's weight, up to the largest the game's own rows of the table use and never below 20, for a new item and a change alike.
        // Only the tables whose range the game's own rows measure (DB_FLAVOR_RANGES).
        else if (what === 'added' && col.column === 'Flavor' && DB_FLAVOR_RANGES[spec.table]) {
          const range = DB_FLAVOR_RANGES[spec.table]!;
          const limit = Math.max(20, range.max);
          const n = Number(value);
          if (!Number.isInteger(n) || n < 0 || n > limit) {
            say('error', `${label}${named(row)}: how much computer players want it must be a whole number from 0 to ${limit} (the game uses ${range.min} to ${range.max}).`, row);
          }
        }
      }
    };
    const limit = spec.rowsWarning;
    const most = limit && ('rule' in limit ? Math.trunc(ruleEndsAs(limit.rule, v.project?.components ?? [])) : limit.count);
    if (limit && most !== undefined && view.rows(spec.table).length > most) {
      say('refused' in limit && limit.refused ? 'error' : 'warning', `${label}: ${'rule' in limit ? limit.why(most, ruleTitleByName(limit.rule)) : limit.why}`);
    }
    if (spec.atGameStart && (edit.added?.length ?? 0) > 0) {
      const tech = abilityTech(v, view);
      if (tech) say('warning', `${label}: ${tech}`);
    }
    const seen = new Set<string>();
    const item = spec.rowWarning || spec.rowError ? neededContext(view) : undefined;
    // A two-way list is written for both items: a row naming the item itself would close it with itself (the game undoes it).
    const self = spec.twoWay ? view.ownType : undefined;
    for (const row of edit.added ?? []) {
      checkRow(row, 'added');
      // A game unit, building or class of a DLC or expansion the mod does not declare (the Mausoleum): for players
      // without it the row names nothing. Every list, a new item and a change alike.
      for (const col of spec.columns) {
        const value = row[col.column];
        const from = col.kind === 'ref' && typeof value === 'string' && value ? typePackage(col.refTable, value) : undefined;
        if (from) v.checkPackage(c.id, c.name, `${label}: ${from.label}`, from.pkg, field);
      }
      if (self && row[spec.twoWay!.column] === self) say('error', `${label}${named(row)}: it cannot name itself. Remove the entry.`, row);
      const problem = item && spec.rowError?.(row, item);
      if (problem) say('error', `${label}${named(row)}: ${ownNames(v, problem)}`, row);
      const note = !problem && item && spec.rowWarning?.(row, item);
      if (note) say('warning', `${label}${named(row)}: ${ownNames(v, note)}`, row);
      // One that replaces a row it keeps takes that row's amount away, which is a real edit.
      if (!problem && !note && !spec.noEffect && givesNothing(spec, row) && !view.keptRows(spec.table).some((r) => sameChildKey(spec, r, row))) {
        say('warning', `${label}${named(row)}: it is 0, so this entry does nothing. Give it a number, or remove the entry.`, row);
      }
      const key = keyText(spec, row);
      if (seen.has(key)) say('error', `${label}: “${where(row)}” is there twice. Remove one.`, row);
      seen.add(key);
    }
    // A two-way list: rows other items of this mod write for this one through their mirror.
    const mirrored = spec.twoWay && self ? mirroredRowsFrom(spec, v.project?.components ?? [], self, listParentOf(spec, v.prefix)) : [];
    const builds = view.ownType ? improvementRowsFor(spec.table, view.ownType, { project: v.project, prefix: v.prefix }) : [];
    for (const key of edit.removed ?? []) {
      checkRow(key, 'removed');
      // What it keeps as it is written, the rows this mod's improvements gave its base among them.
      const keptNow = view.keptRows(spec.table).some((r) => sameChildKey(spec, r, key));
      // An improvement of this mod writes the row for this item: before or after it, as the two stand in the project.
      const giver = keptNow ? undefined : builds.find((m) => sameChildKey(spec, m.row, key))?.by;
      if (giver) {
        const [box, noun] = spec.table === 'Unit_Builds' ? ['ext.builderUnits', 'unit'] : ['ext.resourceTypes', 'resource'];
        say('warning', `${label}: your improvement ${quotedName(giver.name)} names this ${noun} under “${fieldLabel('improvement', box)!.label}”, so removing the improvement here does not work for sure. Remove the ${noun} there instead.`);
        continue;
      }
      const writer = mirrored.find((m) => sameChildKey(spec, m.row, key));
      if (writer) {
        say(
          'warning',
          `${label}: ${quotedName(writer.by.name)} adds ${keyNamed(key) || 'that entry'} here, so removing it here does not work for sure. Remove it in ${quotedName(writer.by.name)} instead.`
        );
      }
      // The base whose rows it keeps here: its own base, or another row of it (a build's, for an improvement).
      const keptFrom = spec.baseParent ? view.keptFrom(spec.table) : source;
      const keptHere = keptBaseRowsOf(spec, keptFrom, { component: c, project: v.project, prefix: v.prefix });
      if (sourceIsBase && keptFrom && !keptNow && !keptHere.some((r) => sameChildKey(spec, r, key))) {
        // The base may have the row while the copy leaves it out (spec `kept`): say which.
        const inBase = baseChildRows(spec.table, keptFrom).some((r) => sameChildKey(spec, r as ChildRow, key));
        say(
          'warning',
          // A list every new item starts with (its own rows, not its base's): say it starts without that entry.
          spec.startsWith && view.mode === 'new'
            ? `${label}: it does not start with ${keyNamed(key) || 'that entry'}, so there is nothing to remove.`
            : inBase
              ? `${label}: ${keyNamed(key) || 'that entry'} is not kept from the item it is based on in the first place, so there is nothing to remove.`
              : `${label}: the item it is based on has no ${keyNamed(key) || 'such entry'}${keyIsYield(key) ? ' here' : ' in this list'}, so there is nothing to remove.`
        );
      }
    }
  }
}

/**
 * For a unique ability that starts or stops at a technology, why a list the
 * game gives once at the start of a game goes wrong, and what to do; undefined
 * otherwise. A civilization's own ability, or a change to one of the game's.
 * A change keeps the game's value for a blank (its generator writes no blank),
 * so only a technology it names replaces the game's, and "None" (the column set
 * to nothing, written as NULL) clears it.
 */
function abilityTech(v: V, view: ItemView): string | undefined {
  // An ability's own row: a new civilization's (written with it), or a change to a game civilization's ability.
  const table = view.area === 'civilization' && view.mode === 'new' ? 'Traits' : view.area === 'trait' ? view.table : undefined;
  if (!table) return undefined;
  const value = (col: 'PrereqTech' | 'ObsoleteTech') => {
    const x = view.value(table, col);
    return x === null ? undefined : x;
  };
  const start = value('PrereqTech');
  const stop = value('ObsoleteTech');
  // Where the technology is cleared, in the words of the editor that shows it.
  let fix: string;
  if (view.mode === 'new') {
    fix = 'Move it to another list, or clear the technology on the Unique ability tab.';
  } else {
    // The box that clears the technology, in its own words (tableFields/traits.ts).
    const box = columnSpec('Traits', start ? 'PrereqTech' : 'ObsoleteTech')?.spec;
    const none = box && 'noneLabel' in box ? box.noneLabel : undefined;
    fix = box && none ? `Move it to another list, or choose “${none}” under “${box.label}”.` : 'Move it to another list.';
  }
  const name = (t: unknown) => (typeof t === 'string' && t.trim() ? techName(v, t) : undefined);
  // CvPlayer.cpp 590-604: given in CvPlayer::init only, and taken back nowhere.
  if (name(start)) return `the game gives this once, when a game starts, but this unique ability only starts working at ${name(start)}, so it is never given. ${fix}`;
  if (name(stop)) return `the game gives this once, when a game starts, and never takes it away, so it lasts after the unique ability stops working at ${name(stop)}. ${fix}`;
  return undefined;
}

/** A technology's name: the game's, or this mod's own technology's. */
function techName(v: V, type: string): string {
  const own = v.project?.components.find((x) => isNew(x, 'technology') && componentTypeName('technology', x, v.prefix) === type);
  return TECH_LABELS.get(type) ?? own?.name ?? humanizeType(type, 'TECH_');
}

function keyText(spec: ChildTableSpec, row: ChildRow): string {
  return childKeyParts(spec, row).join('\u0000');
}
