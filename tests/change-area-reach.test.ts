/**
 * Coverage means every place: each list and box a new item of a
 * kind offers must also be offered on a change to the game's own items of that
 * kind, for every kind that has a change area, unless the area records why not.
 * This is the permanent check of that rule, run on the whole model:
 *
 * - Lists: every child-table spec a kind may write, and every list the kind's
 *   generators write from boxes of their own (the method catalogue's tables
 *   whose first column names the item), is in one of the kind's change areas
 *   (`childTables`; a change's own add-on boxes became lists in format 7), or
 *   left out with a reason (`hiddenLists`).
 * - Boxes: every column a new item's editor offers for the area's table (its
 *   table fields; every column for a table with none) is offered by the change
 *   (a stat box, a group, a text box, a pick of several columns) or hidden there
 *   with a reason.
 *
 * Areas map to kinds through AREA_KIND (src/core/schema/tweaks.ts).
 */

import { noteBeside } from './support/reasonNotes';
import { gameTableOf } from '../src/core/schema/listTables';
import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { AREA_KIND, TWEAK_TARGETS, tweakExtraGroups, type TweakTargetInfo } from '../src/core/schema/tweaks';
import { allChildTableSpecs, childTableSpec } from '../src/core/schema/childTables';
import { baseChildColumns } from '../src/core/schema/baseRows';
import { METHOD_CATALOG } from '../src/core/methodCatalog';
import { TABLE_FIELDS, columnGroupColumns } from '../src/core/schema/tableFields';
import { MANAGED_COLUMNS } from '../src/core/schema/managedColumns';
import type { ComponentKind } from '../src/core/types';

const ROOT = join(__dirname, '..');

/** The columns of a table of the all-DLC export, or undefined for a table it does not have. */
function header(table: string): string[] | undefined {
  // A list hung on another column of a game table (src/core/schema/listTables.ts): that table's columns.
  const file = join(ROOT, 'docs/reference/civ5db', `${gameTableOf(table)}.csv`);
  if (!existsSync(file)) return undefined;
  return readFileSync(file, 'utf8').replace(/^\uFEFF/, '').split(/\r?\n/, 1)[0]!.split(',').map((h) => h.replace(/^"|"$/g, '').trim()).filter(Boolean);
}

/** The column a list of each area's table names its item by. */
const ITEM_COLUMN: Record<string, string> = {
  Units: 'UnitType',
  Buildings: 'BuildingType',
  Improvements: 'ImprovementType',
  Resources: 'ResourceType',
  Technologies: 'TechType',
  Policies: 'PolicyType',
  Beliefs: 'BeliefType',
  UnitPromotions: 'PromotionType',
  Projects: 'ProjectType',
  MinorCivilizations: 'MinorCivType',
  Traits: 'TraitType',
  Leaders: 'LeaderType',
  Civilizations: 'CivilizationType',
  Eras: 'EraType',
  GameSpeeds: 'GameSpeedType',
  HandicapInfos: 'HandicapType',
};

/**
 * A reason for leaving a list or box out must hold up: it names its evidence in the game's code or files (a
 * Cv… class, a .cpp, .lua or .xml file, the game's code, or a research note), or it sends the user to the box that does it ("under “…”", "… instead"). A
 * reason that only says something was not read, or only calls a column a text key, is refused.
 */
const EVIDENCE = /\bCv[A-Z]\w+|\b[\w-]+\.(cpp|lua|xml|md)\b|game['’]s code|docs\/reference\/game-code/;
const ALLOWED = [/under [“"]|instead[.;:,]/];
const LAZY = [/was not read/i, /not found in the game/i, /^A text key\b/, /^Its picture\.$/];
function reasonProblem(reason: string): string | undefined {
  const lazy = LAZY.find((re) => re.test(reason));
  if (lazy) return `lazy (${lazy})`;
  // The evidence itself is the comment beside the reason: a player may read the reason (tests/no-research-notes.test.ts).
  if (!EVIDENCE.test(`${reason} ${noteBeside(reason)}`) && !ALLOWED.some((re) => re.test(reason))) return 'names no evidence and is in no allowed category';
  return undefined;
}

const areas = TWEAK_TARGETS.filter((t) => t.target !== 'defines' && AREA_KIND[t.target]);
const kinds = [...new Set(areas.map((a) => AREA_KIND[a.target]!))];
const areasOf = (kind: ComponentKind) => areas.filter((a) => AREA_KIND[a.target] === kind);

/** Every list a new item of `kind` has: its child-table specs, and the lists its own boxes write (the method catalogue). */
function listsOf(kind: ComponentKind): string[] {
  const specs = allChildTableSpecs()
    .filter((s) => s.kinds.includes(kind))
    .map((s) => s.table);
  const itemColumns = new Set(areasOf(kind).map((a) => ITEM_COLUMN[a.table]));
  // The generic methods (every kind's lists, a copy's settings) are the specs above; the rest are a kind's own boxes.
  const typed = METHOD_CATALOG.filter((m) => m.componentKinds.includes(kind) && !m.id.startsWith('common.') && !m.id.startsWith('cloned.'))
    .flatMap((m) => m.tables)
    .filter((t) => !areasOf(kind).some((a) => a.table === t) && itemColumns.has(header(t)?.[0] ?? ''));
  return [...new Set([...specs, ...typed])];
}

/** Where one of a kind's change areas reaches a list: as a list (a change has no add-on boxes since format 7). */
const offered = (a: TweakTargetInfo) => new Set(a.childTables.map((t) => t.table));

describe('every list a new item has is in a change to the game’s own, or the area says why not', () => {
  it('measures every kind with a change area', () => {
    // The kinds with an area: a missing AREA_KIND entry would leave an area's kind unchecked.
    expect(kinds.sort()).toEqual(['belief', 'building', 'cityState', 'civilization', 'concept', 'era', 'gameSpeed', 'goodyHut', 'handicap', 'improvement', 'policy', 'process', 'project', 'promotion', 'resource', 'technology', 'unit', 'unitCombat', 'victory', 'resolution', 'leagueSession', 'leagueName', 'leagueProject', 'leagueReward'].sort());
  });

  it('finds no list left out without a reason', () => {
    const gaps: string[] = [];
    for (const kind of kinds) {
      const here = areasOf(kind);
      for (const table of listsOf(kind)) {
        if (here.some((a) => offered(a).has(table) || a.hiddenLists.some((h) => h.table === table))) continue;
        gaps.push(`${kind}: ${table} (areas ${here.map((a) => a.target).join(', ')})`);
      }
    }
    expect(gaps).toEqual([]);
  });

  it('gives a reason in plain words, for a list the kind has and no area of it offers', () => {
    for (const a of areas) {
      for (const { table, reason } of a.hiddenLists) {
        const kind = AREA_KIND[a.target]!;
        expect(listsOf(kind), `${a.target} ${table}: not a list of ${kind}`).toContain(table);
        expect(areasOf(kind).some((x) => offered(x).has(table)), `${a.target} ${table}: offered and left out`).toBe(false);
        expect(reason.length, `${a.target} ${table}`).toBeGreaterThan(30);
        expect(reason, `${a.target} ${table}`).toMatch(/\.$/);
        // A game name (TXT_KEY_…, UNIT_WARRIOR) is no reason a beginner can read.
        expect(reason, `${a.target} ${table}`).not.toMatch(/\b[A-Z][A-Z0-9]*_[A-Z0-9_]+\b/);
        expect(reasonProblem(reason), `${a.target} ${table}: ${reason}`).toBeUndefined();
      }
    }
  });

  it('every list an area offers is one a change may write, with the game’s rows to show', () => {
    for (const a of areas) {
      for (const { table } of a.childTables) {
        const spec = childTableSpec(table);
        expect(spec, `${a.target} ${table}`).toBeDefined();
        expect(spec!.kinds, `${a.target} ${table}`).toContain('tweak');
        // The editor lists the game's rows of the item it columns: the base data holds them.
        expect(baseChildColumns(table), `${a.target} ${table}: no base rows`).toBeDefined();
        // A list of the area's item: its parent column names the item (or the build of an improvement).
        expect(header(table), table).toContain(spec!.parent);
      }
      expect(a.childTables.map((t) => t.table).filter((t, i, all) => all.indexOf(t) !== i), a.target).toEqual([]);
    }
  });
});

/** Every column a change to the game's own shows a box for, or names with a reason. */
function placedColumns(a: TweakTargetInfo): Set<string> {
  const fields = TABLE_FIELDS[a.table];
  const managed = MANAGED_COLUMNS[a.table] ?? new Set<string>();
  return new Set([
    ...a.quickFields.map((q) => q.column),
    ...columnGroupColumns(tweakExtraGroups(a.target)),
    // The table's own groups, as the change editor shows them (managed columns are left out of a change's boxes).
    ...(fields ? columnGroupColumns(fields.groups).filter((c) => !managed.has(c) && a.columns.includes(c)) : []),
    ...[a.textColumn, a.helpColumn].filter((c): c is string => !!c),
    // Columns holding the name's own key, which a new name rewrites (a city-state's short name).
    ...(a.textColumn ? (a.sameKeyAsName ?? []) : []),
    ...(a.textColumns ?? []).map((t) => t.column),
    ...(a.columnSets ?? []).flatMap((s) => s.columns),
    ...a.hidden.map((h) => h.column),
    ...(fields?.hidden ?? []).map((h) => h.column),
  ]);
}

describe('every box a new item has is on a change to the game’s own, or hidden there with a reason', () => {
  it('finds no box left out without a reason', () => {
    const gaps: string[] = [];
    for (const a of areas) {
      const fields = TABLE_FIELDS[a.table];
      // A new item's boxes: its table fields; for a table with none (a civilization's own editor), every column.
      const newOffers = (fields ? [...fields.featured, ...columnGroupColumns(fields.groups)] : (header(a.table) ?? [])).filter((c) => c !== 'ID' && c !== 'Type');
      expect(newOffers.length, a.target).toBeGreaterThan(0);
      const placed = placedColumns(a);
      for (const c of newOffers) if (!placed.has(c)) gaps.push(`${a.target}: ${a.table}.${c}`);
    }
    expect(gaps).toEqual([]);
  });

  it('a column is offered or hidden, not both, and every offered or hidden column is the table’s', () => {
    for (const a of areas) {
      const columns = new Set(header(a.table) ?? []);
      // (The columns a change may set include hidden ones on an area that takes the table's whole list: a hidden
      // column is not shown, and validation still knows it.)
      const shown = [...(a.textColumns ?? []).map((t) => t.column), ...(a.columnSets ?? []).flatMap((s) => s.columns), ...columnGroupColumns(tweakExtraGroups(a.target))];
      expect(shown.filter((c) => a.hidden.some((h) => h.column === c)), a.target).toEqual([]);
      for (const c of [...shown, ...a.hidden.map((h) => h.column)]) expect(columns.has(c), `${a.target}: ${a.table}.${c}`).toBe(true);
      for (const h of a.hidden) expect(h.reason, `${a.target} ${h.column}`).toMatch(/\.$/);
    }
  });

  it('a box hidden on a change says why with evidence, or is art, or names the box to use instead', () => {
    const bad: string[] = [];
    for (const a of areas) for (const h of a.hidden) {
      const problem = reasonProblem(h.reason);
      if (problem) bad.push(`${a.target}.${h.column}: ${problem}: ${h.reason}`);
    }
    expect(bad).toEqual([]);
    // The check refuses what it should.
    expect(reasonProblem('A text key; the wonder keeps the game’s quote.')).toBeDefined();
    expect(reasonProblem('Swapping it was not read in the game’s code, so it is not offered.')).toBeDefined();
    expect(reasonProblem('Its picture.')).toBeDefined();
  });

  it('a pick of several columns sets every one of them on each choice, and only columns the change may set', () => {
    for (const a of areas) {
      for (const set of a.columnSets ?? []) {
        expect(set.options.length, `${a.target} ${set.field}`).toBeGreaterThan(1);
        for (const o of set.options) expect(Object.keys(o.values).sort(), `${a.target} ${set.field} ${o.value}`).toEqual([...set.columns].sort());
        for (const c of set.columns) expect(a.columns, `${a.target} ${set.field}`).toContain(c);
      }
    }
  });
});
