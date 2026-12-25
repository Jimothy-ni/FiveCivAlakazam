/**
 * Every box that picks something says when what it picked is gone: a game Type that does not exist (a hand edit, another
 * mod's), and an item of this mod that was deleted. Walked over every picker of every table and list, so a new one is
 * checked without a rule of its own.
 */

import { describe, expect, it } from 'vitest';
import * as F from '../src/core/factory';
import { mintedTypes, TYPE_KIND_TABLE, type TypeKind } from '../src/core/ids';
import { allChildTableSpecs } from '../src/core/schema/childTables';
import { BASE_MAIN } from '../src/core/schema/baseRows.generated';
import { MANAGED_COLUMNS, LEGACY_MANAGED } from '../src/core/schema/managedColumns';
import { REFUSED_COLUMNS } from '../src/core/schema/gameLimits';
import { columnGroupColumns, columnPicker, columnRefTable, columnWords, ownChoiceSources, TABLE_FIELDS } from '../src/core/schema/tableFields';
import { TWEAK_TARGETS } from '../src/core/schema/tweaks';
import { tableOf } from '../src/core/referenceFields';
import type { ModComponent, NewKind, TweakTarget, ValidationIssue } from '../src/core/types';
import { newRule, RULE_INPUTS } from '../src/core/gameplay';
import { validateProject } from '../src/core/validate';

const GONE = 'THING_TST_GONE';
const PREFIX = 'TST';
const projectOf = (...components: ModComponent[]) => ({ ...F.newProject('Test Mod', 'x', { typePrefix: PREFIX }), components });
const issuesOf = (...components: ModComponent[]) => validateProject(projectOf(...components));

/** Every column of a table whose box is a picker or that names a row of another table. */
const pickedColumns = (table: string, among: readonly string[]) =>
  among.filter((c) => (columnPicker(table, c) || columnRefTable(table, c)) && !MANAGED_COLUMNS[table]?.has(c) && !LEGACY_MANAGED[table]?.has(c) && !REFUSED_COLUMNS[table]?.[c]);

function change(area: TweakTarget, existing: string, columns: Record<string, string | number | null> = {}): ModComponent {
  return { ...F.newTweak('The change'), area, row: { existing }, columns, lists: {}, texts: {}, ext: {} } as ModComponent;
}

/** The areas with rows of the game to change, with one such row. */
const AREAS = TWEAK_TARGETS.filter((t) => t.target !== 'defines' && t.types.size > 0).map((t) => ({ info: t, existing: [...t.types][0]! }));
const NEW_KINDS = (Object.keys(TYPE_KIND_TABLE) as TypeKind[]).filter((k): k is TypeKind & NewKind => {
  try {
    return k !== ('otherModList' as TypeKind) && !!F.startingItem(k as NewKind);
  } catch {
    return false;
  }
});

/** The problems that name the box, its column set's box, or the box's place in a list. */
const named = (issues: readonly ValidationIssue[], column: string, boxes: readonly string[]) => issues.filter((i) => [column, ...boxes].some((f) => i.field === f || i.field?.endsWith(`.${column}`)));

describe('a box whose picked item is gone', { timeout: 300_000 }, () => {
  it('knows the table a picker offers the rows of', () => {
    // A picker of technologies, of items, and of names that are no rows; the game's own rows and the picker agree.
    expect(columnRefTable('Units', 'PillagePrereqTech')).toBe('Technologies');
    expect(columnRefTable('Projects', 'EveryoneSpecialUnit')).toBe('SpecialUnits');
    expect(columnRefTable('Buildings', 'ReplacementBuildingClass')).toBe('BuildingClasses');
    expect(columnRefTable('Improvements', 'ArtDefineTag')).toBeUndefined();
    // Every picker that offers this mod's items names their table, or a deleted one could not be told.
    const lost = Object.keys(TABLE_FIELDS).flatMap((t) => columnGroupColumns(TABLE_FIELDS[t]!.groups).filter((c) => ownChoiceSources(columnPicker(t, c)).length > 0 && !columnRefTable(t, c)).map((c) => `${t}.${c}`));
    expect(lost).toEqual([]);
  });

  it('is said on every picker of a change to the game', () => {
    const silent: string[] = [];
    let walked = 0;
    for (const { info, existing } of AREAS) {
      const columns = pickedColumns(info.table, info.columns);
      for (const c of columns) {
        const issues = issuesOf(change(info.target, existing, { [c]: GONE }));
        walked++;
        const boxes = (info.columnSets ?? []).filter((s) => s.columns.includes(c)).map((s) => s.field);
        const said = named(issues, c, boxes);
        if (said.length === 0) silent.push(`${info.table}.${c}`);
        else if (columnRefTable(info.table, c) && boxes.length === 0 && !columnWords(info.table, c)?.spec.noEffect) expect(said.some((i) => i.severity === 'error'), `${info.table}.${c}`).toBe(true);
      }
    }
    expect(silent).toEqual([]);
    expect(walked).toBeGreaterThan(140);
  });

  it('is said on every picker of a new item, its leader and its ability', () => {
    const silent: string[] = [];
    for (const kind of NEW_KINDS) {
      const item = F.startingItem(kind);
      const table = tableOf(item);
      const own = table ? pickedColumns(table, Object.keys(BASE_MAIN[table]?.usual ?? {}).concat(columnGroupColumns(TABLE_FIELDS[table]?.groups ?? []))) : [];
      const silentOn = (t: string, c: string, part: Partial<ModComponent>) => {
        if (named(issuesOf({ ...item, name: 'The item', ...part } as ModComponent), c, ['cityLook']).length === 0) silent.push(`${kind}: ${t}.${c}`);
      };
      for (const c of new Set(own)) silentOn(table!, c, { columns: { ...item.columns, [c]: GONE } } as Partial<ModComponent>);
      if (item.area !== 'civilization') continue;
      const ext = item.ext as { leader: { columns: object }; ability: { columns: object } };
      for (const [part, t] of [['leader', 'Leaders'], ['ability', 'Traits']] as const)
        for (const c of pickedColumns(t, columnGroupColumns(TABLE_FIELDS[t]!.groups))) silentOn(t, c, { ext: { ...ext, [part]: { ...ext[part], columns: { [c]: GONE } } } } as unknown as Partial<ModComponent>);
    }
    expect(silent).toEqual([]);
  });

  it('is said on every picked column of every list', () => {
    const silent: string[] = [];
    let walked = 0;
    for (const spec of allChildTableSpecs()) {
      const { table } = spec;
      const area = AREAS.find((a) => a.info.childTables.some((t) => t.table === table));
      const items = [...(area ? [change(area.info.target, area.existing)] : []), ...NEW_KINDS.filter((k) => spec.kinds.includes(k)).map((k) => F.startingItem(k))];
      for (const item of items) {
        for (const col of spec.columns.filter((c) => c.kind === 'ref')) {
          walked++;
          const row = Object.fromEntries(spec.columns.map((c) => [c.column, c === col ? GONE : c.kind === 'ref' || c.kind === 'text' || c.kind === 'words' ? 'x' : 1]));
          const c = { ...item, name: 'The item', lists: { [table]: { added: [row] } } } as ModComponent;
          if (!issuesOf(c).some((i) => i.severity === 'error' && i.message.includes(GONE))) silent.push(`${item.area}: ${table}.${col.column}`);
        }
      }
    }
    expect(silent).toEqual([]);
    expect(walked).toBeGreaterThan(150);
  });

  it('is said once an item of this mod it picked is deleted, and not before', () => {
    const wrong: string[] = [];
    let walked = 0;
    for (const { info, existing } of AREAS) {
      for (const c of pickedColumns(info.table, info.columns)) {
        const table = columnRefTable(info.table, c);
        if (!table || ownChoiceSources(columnPicker(info.table, c)).length + (columnPicker(info.table, c)?.techs ? 1 : 0) === 0) continue;
        const kind = NEW_KINDS.find((k) => mintedTypes({ ...F.startingItem(k), name: 'Walrus' } as ModComponent, PREFIX).some((m) => m.table === table));
        if (!kind) {
          wrong.push(`${info.table}.${c}: nothing makes a row of ${table}`);
          continue;
        }
        const item = { ...F.startingItem(kind), name: 'Walrus' } as ModComponent;
        const type = mintedTypes(item, PREFIX).find((m) => m.table === table)!.type;
        const picks = change(info.target, existing, { [c]: type });
        const gone = (issues: ValidationIssue[]) => named(issues, c, []).some((i) => i.componentId === picks.id && (i.message.includes('neither the game nor this mod has') || columnWords(info.table, c)?.spec.noEffect));
        walked++;
        if (!columnWords(info.table, c)?.spec.noEffect && gone(issuesOf(item, picks))) wrong.push(`${info.table}.${c}: said while ${type} is there`);
        if (!gone(issuesOf(picks))) wrong.push(`${info.table}.${c}: silent once ${type} is gone`);
      }
    }
    expect(wrong).toEqual([]);
    expect(walked).toBeGreaterThan(40);
  });

  it('is said on the pickers a new item has besides its columns and lists', () => {
    const picked: [string, NewKind, object][] = [
      ['row', 'unit', { row: { new: GONE } }],
      ['ext.prereqTech', 'improvement', { ext: { prereqTech: GONE } }],
      ['ext.builderUnits', 'improvement', { ext: { builderUnits: [GONE] } }],
      ['ext.resourceTypes', 'improvement', { ext: { resourceTypes: [GONE] } }],
      ['ext.resourceYields', 'improvement', { ext: { resourceYields: [{ resourceType: GONE, yieldType: 'YIELD_FOOD', amount: 1 }] } }],
      ['ext.leadsTo', 'technology', { ext: { leadsTo: [GONE] } }],
      ['ext.borrowArtFromCiv', 'civilization', { ext: { borrowArtFromCiv: GONE } }],
      ['ext.borrowSceneFromLeader', 'civilization', { ext: { borrowSceneFromLeader: GONE } }],
      ['ext.leaderMusic', 'civilization', { ext: { leaderMusic: GONE } }],
      ['ext.availability', 'unit', { ext: { availability: { mode: 'unique', civilizationComponentId: GONE } } }],
    ];
    for (const [field, kind, part] of picked) {
      const item = F.startingItem(kind);
      const made = { ...item, name: 'The item', ...part, ext: { ...item.ext, ...('ext' in part ? (part.ext as object) : {}) } } as ModComponent;
      expect(issuesOf(made).filter((i) => i.field?.startsWith(field)).map((i) => i.severity), field).toContain('error');
    }
  });

  it('is said by every effect during play', () => {
    const silent: string[] = [];
    for (const kind of Object.keys(RULE_INPUTS) as (keyof typeof RULE_INPUTS)[]) {
      const start = newRule(kind);
      for (const input of RULE_INPUTS[kind].filter((i) => i.kind === 'target' || i.kind === 'choice' || i.kind === 'pick')) {
        const civ = F.startingItem('civilization');
        const rule = { ...start, [input.key]: input.kind === 'pick' ? [GONE] : GONE };
        const made = { ...civ, name: 'The item', ext: { ...civ.ext, gameplayRules: [rule] } } as ModComponent;
        if (!issuesOf(made).some((i) => i.severity === 'error' && i.field?.startsWith('ext.gameplayRules'))) silent.push(`${kind}.${String(input.key)}`);
      }
    }
    expect(silent).toEqual([]);
  });
});
