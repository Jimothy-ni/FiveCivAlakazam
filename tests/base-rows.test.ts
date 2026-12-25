/**
 * Base rows in the app: src/core/schema/baseRows.generated.ts holds the main row
 * of every base item and every row of each copied child table, written by
 * tools/generate-civ5db.mjs from docs/reference/civ5db. The reader
 * (src/core/schema/baseRows.ts) must give back exactly the CSVs' values, and
 * each table must stay within its size budget (tools/base-rows-budget.mjs).
 */
import { describe, it, expect } from 'vitest';
import { cliOutput } from './support/cli';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { BASE_CHILD, BASE_MAIN } from '../src/core/schema/baseRows.generated';
import { baseChildRows, baseRow, baseYields, inheritedChildRows, ONE_VALUE_PER_KEY, PLACED_LISTS } from '../src/core/schema/baseRows';
import { CLONE_RELATIONSHIPS, cloneChildRole, copiedChildTables } from '../src/core/schema/cloneCoverage';
import { parseCsv } from '../src/core/vendor/modules/csv';
import { TABLE_FIELDS, columnGroupColumns } from '../src/core/schema/tableFields';
import { TWEAK_TARGETS } from '../src/core/schema/tweaks';
import { gameTableOf } from '../src/core/schema/listTables';
// @ts-expect-error: a plain .mjs script without type declarations
import { baseKeyColumns, baseRowName, skippedBaseColumn } from '../tools/base-rows-skip.mjs';
// @ts-expect-error: a plain .mjs script without type declarations
import { BASE_CHILD_BUDGET, BASE_MAIN_BUDGET, BASE_ROWS_TOTAL_BUDGET, checkBaseRowsBudget, measureBaseRows } from '../tools/base-rows-budget.mjs';

const ROOT = process.cwd();
const csv = (table: string) => {
  const [header = [], ...rows] = parseCsv(readFileSync(join(ROOT, 'docs/reference/civ5db', `${table}.csv`), 'utf8'));
  return { header, rows: rows.filter((r) => r.length === header.length) };
};
const asStored = (v: string) => (v === '' ? undefined : /^-?\d+(\.\d+)?$/.test(v) ? Number(v) : v);

describe('baseRows.generated.ts', () => {
  it('is up to date with the CSVs (npm run check:civ5db)', () => {
    const out = cliOutput([join(ROOT, 'tools/generate-civ5db.mjs'), '--check']);
    expect(out).toMatch(/baseRows\.generated\.ts is up to date/);
  });

  it('keeps every table within its budget in tools/base-rows-budget.mjs, so bloat is caught', () => {
    const text = readFileSync(join(ROOT, 'src/core/schema/baseRows.generated.ts'), 'utf8');
    const sizes = measureBaseRows(text) as { main: Record<string, number>; child: Record<string, number>; total: number };
    // Every table of both exports is measured, and only those.
    expect(Object.keys(sizes.main).sort()).toEqual(Object.keys(BASE_MAIN).sort());
    expect(Object.keys(sizes.child).sort()).toEqual(Object.keys(BASE_CHILD).sort());
    // Every table has a budget, none is over it, no budget is stale.
    expect(Object.keys(BASE_MAIN_BUDGET).sort()).toEqual(Object.keys(sizes.main).sort());
    expect(Object.keys(BASE_CHILD_BUDGET).sort()).toEqual(Object.keys(sizes.child).sort());
    expect(checkBaseRowsBudget(text)).toEqual([]);
    expect(sizes.total).toBeLessThanOrEqual(BASE_ROWS_TOTAL_BUDGET);
    expect(sizes.total).toBeGreaterThan(100 * 1024);
  });

  it('the budget check names an over-budget table, an unbudgeted one and a stale budget', () => {
    const text = readFileSync(join(ROOT, 'src/core/schema/baseRows.generated.ts'), 'utf8');
    const bloated = text.replace('  Units: {\n', `  Units: {\n    pad: "${'x'.repeat(10_000)}",\n`);
    expect(checkBaseRowsBudget(bloated).join('\n')).toMatch(/BASE_MAIN Units is \d+ bytes, over its budget of \d+: check for bloat/);
    // One table past every spare byte is that table's fault, not the text's outside the tables.
    const huge = checkBaseRowsBudget(text.replace('  Units: {\n', `  Units: {\n    pad: "${'x'.repeat(300_000)}",\n`));
    expect(huge).toHaveLength(1);
    expect(huge[0]).toMatch(/^BASE_MAIN Units is /);
    expect(checkBaseRowsBudget(`${text}// ${'x'.repeat(300_000)}\n`)).toEqual([expect.stringMatching(/its text outside the tables grew/)]);
    const renamed = text.replace(/^ {2}Unit_Flavors: \{$/m, '  Unit_Flavours: {');
    const problems = checkBaseRowsBudget(renamed).join('\n');
    expect(problems).toMatch(/BASE_CHILD Unit_Flavours is \d+ bytes and has no budget: add it to tools\/base-rows-budget\.mjs on purpose/);
    expect(problems).toMatch(/BASE_CHILD Unit_Flavors has a budget but is no longer in the file/);
  });

  it('holds every table a clone copies, with its parent column', () => {
    for (const r of CLONE_RELATIONSHIPS) {
      for (const t of r.copied) {
        expect(BASE_CHILD[t.table], t.table).toBeDefined();
        expect(BASE_CHILD[t.table]!.parent, t.table).toBe(t.parentColumn);
      }
    }
  });
});

describe('baseRow', () => {
  it('gives the spot values the editors show', () => {
    expect(baseRow('Units', 'UNIT_ARCHER')!.Range).toBe(2);
    expect(baseRow('Units', 'UNIT_WARRIOR')!.Combat).toBe(8);
    expect(baseRow('Policies', 'POLICY_ARISTOCRACY')!.WonderProductionModifier).toBe(15);
    expect(baseRow('Units', 'UNIT_MISSIONARY')!.SpreadReligion).toBe(1);
    expect(baseRow('Buildings', 'BUILDING_WALLS')!.Defense).toBe(500);
  });

  it('is undefined for a Type that is not a base row, or no Type', () => {
    expect(baseRow('Units', 'UNIT_MYMOD_SKY_FORTRESS')).toBeUndefined();
    expect(baseRow('Units', null)).toBeUndefined();
    expect(baseRow('NoSuchTable', 'UNIT_ARCHER')).toBeUndefined();
  });

  it('gives back every value of every row of the main tables, as the CSV has it (text keys and art aside), every offered setting included', () => {
    const missingOffered: string[] = [];
    for (const table of Object.keys(BASE_MAIN)) {
      const { header, rows } = csv(table);
      const kept = Object.keys(BASE_MAIN[table]!.usual);
      expect(kept.length, table).toBeGreaterThan(0);
      // Every setting a box offers for the table (a new item's groups, a change's columns) is kept, unless it holds text keys or art:
      // a blank box shows the base's value from here.
      const offered = new Set([...(TABLE_FIELDS[table] ? columnGroupColumns(TABLE_FIELDS[table]!.groups) : []), ...TWEAK_TARGETS.filter((t) => t.table === table).flatMap((t) => t.columns)]);
      for (const col of offered) {
        const at = header.indexOf(col);
        if (at < 0 || skippedBaseColumn(table, col) || rows.some((r) => r[at]!.startsWith('TXT_KEY_'))) continue;
        if (!kept.includes(col)) missingOffered.push(`${table}.${col}`);
      }
      // A table whose rows are known by another column (a natural wonder's placement by its feature, a rank by its name's
      // text key): that column, the one its change area is keyed by too.
      const area = TWEAK_TARGETS.find((t) => t.table === table);
      if (area) expect(area.keyColumns ?? [area.keyColumn], `${table}: its change area's key`).toEqual(baseKeyColumns(table));
      for (const r of rows) {
        const type = baseRowName(table, header, r);
        const row = baseRow(table, type)!;
        for (const col of kept) expect(row[col], `${table} ${type}.${col}`).toBe(table === 'MovementRates' && col === 'CurveRoll' ? parseFloat(r[header.indexOf(col)]!) : asStored(r[header.indexOf(col)]!));
      }
    }
    expect(missingOffered).toEqual([]);
  });
});

describe('child rows', () => {
  it('give the spot values the keeps list shows', () => {
    expect(baseChildRows('Building_YieldModifiers', 'BUILDING_MARKET')).toContainEqual({ YieldType: 'YIELD_GOLD', Yield: 25 });
    expect(baseChildRows('Unit_ResourceQuantityRequirements', 'UNIT_SWORDSMAN')).toContainEqual({ ResourceType: 'RESOURCE_IRON', Cost: 1 });
    expect(baseYields('Building_YieldChanges', 'BUILDING_MARKET')).toEqual({ YIELD_GOLD: 1 });
    expect(baseChildRows('Building_YieldModifiers', 'BUILDING_NOPE')).toEqual([]);
  });

  it('give back every row of every copied table, as the CSV has it', () => {
    for (const [table, t] of Object.entries(BASE_CHILD)) {
      // A list hung on another column of a game table (src/core/schema/listTables.ts) has that table's rows.
      const { header, rows } = csv(gameTableOf(table));
      const at = header.indexOf(t.parent);
      const parents = new Set(rows.map((r) => r[at]!));
      expect(Object.keys(t.rows).sort(), table).toEqual([...parents].sort());
      for (const p of parents) {
        // A placed list's rows (an army's places, baseRows.ts PLACED_LISTS) are numbered by their place, 1 first.
        const place = PLACED_LISTS[table];
        // A table the game reads one value per key from: a key's last row only, as the game ends with it.
        const one = ONE_VALUE_PER_KEY[table]?.map((k) => header.indexOf(k));
        const own = rows.filter((r) => r[at] === p);
        const expected = own
          .filter((r, i) => !one || !own.slice(i + 1).some((later) => one.every((k) => later[k] === r[k])))
          .map((r, n) => ({ ...(place ? { [place]: n + 1 } : {}), ...Object.fromEntries(header.flatMap((h, i) => (i === at || r[i] === '' ? [] : [[h, asStored(r[i]!)]]))) }));
        expect(baseChildRows(table, p), `${table} ${p}`).toEqual(expected);
      }
    }
  });

  it('inheritedChildRows lists the tables a copy starts with, each with its role', () => {
    const barracks = inheritedChildRows('building', 'BUILDING_BARRACKS');
    const xp = barracks.find((t) => t.table === 'Building_DomainFreeExperiences')!;
    expect(xp.role).toBe('effect');
    expect(xp.rows).toContainEqual({ DomainType: 'DOMAIN_LAND', Experience: 15 });
    expect(barracks.find((t) => t.table === 'Building_Flavors')?.role).toBe('ai');
    expect(inheritedChildRows('unit', 'UNIT_WARRIOR').find((t) => t.table === 'UnitGameplay2DScripts')?.role).toBe('plumbing');
    expect(inheritedChildRows('unit', 'UNIT_MYMOD_X')).toEqual([]);
  });
});

describe('roles of copied tables', () => {
  it('flavours are AI wishes; sounds, Roles for computer players, era audio and the turn schedule plumbing; the rest effects', () => {
    expect(cloneChildRole('Unit_Flavors')).toBe('ai');
    expect(cloneChildRole('Policy_Flavors')).toBe('ai');
    for (const t of ['UnitGameplay2DScripts', 'Unit_AITypes', 'Unit_NotAITypes', 'Era_Soundtracks', 'Era_NewEraVOs', 'Era_CitySoundscapes', 'GameSpeed_Turns']) {
      expect(cloneChildRole(t), t).toBe('plumbing');
    }
    expect(cloneChildRole('Unit_ClassUpgrades')).toBe('effect');
    expect(cloneChildRole('Unit_Builds')).toBe('effect');
    for (const r of CLONE_RELATIONSHIPS) for (const t of r.copied) expect(t.role, t.table).toBe(cloneChildRole(t.table));
  });

  it('copiedChildTables leaves out exactly the effect tables when asked', () => {
    const all = copiedChildTables('policy', false);
    expect(all.skipped).toEqual([]);
    const none = copiedChildTables('policy', true);
    expect(none.copied.map((t) => t.table)).toEqual(['Policy_Flavors']);
    expect(none.skipped.length + none.copied.length).toBe(all.copied.length);
  });
});
