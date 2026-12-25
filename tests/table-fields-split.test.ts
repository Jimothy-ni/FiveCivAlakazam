/**
 * The column data of the tables (src/core/schema/tableFields/, one file per table) against the snapshot
 * tests/fixtures/table-fields-before-split.json: the same tables, groups and columns, in the same order, so that moving
 * or splitting a file loses none.
 *
 * The one deliberate difference: a cloned kind's Basics columns are in a group of their own, not in `featured`, so they
 * have one spec (label and hint) of their own: a game speed's six pacing percents are its `pace` group, which its Basics
 * tab shows.
 */
import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { TABLE_FIELDS, columnLabel, columnSpec } from '../src/core/schema/tableFields';
import { TABLE_FIELDS as RENDERER_TABLE_FIELDS } from '../src/renderer/src/editors/tableFields';

interface SnapGroup {
  id: string;
  label: string;
  numbers: string[];
  selects: string[];
  texts: string[];
  flags: string[];
}
const before = JSON.parse(readFileSync(join(process.cwd(), 'tests/fixtures/table-fields-before-split.json'), 'utf8')) as Record<
  string,
  { featured: string[]; groups: SnapGroup[] }
>;

const cols = (specs: { column: string }[] | undefined) => (specs ?? []).map((s) => s.column);

describe('the table fields moved to core unchanged', () => {
  it('has the same tables, and after them those that came later', () => {
    expect(Object.keys(TABLE_FIELDS)).toEqual([...Object.keys(before), 'Traits', 'Leaders', 'Projects', 'PolicyBranchTypes', 'MinorCivilizations', 'GreatWorks', 'Religions', 'Processes', 'Concepts', 'UnitCombatInfos', 'GoodyHuts', 'Natural_Wonder_Placement',
      'Victories', 'SmallAwards', 'Resolutions', 'LeagueSpecialSessions', 'LeagueNames', 'LeagueProjects', 'LeagueProjectRewards', 'AIEconomicStrategies', 'AIMilitaryStrategies', 'AICityStrategies', 'MovementRates', 'TacticalMoves', 'CitySpecializations', 'MultiUnitFormations', 'SpecialUnits']);
  });

  for (const [table, old] of Object.entries(before)) {
    it(`${table}: same featured columns, groups and columns`, () => {
      const now = TABLE_FIELDS[table]!;
      // A table a package has laid out in goal tabs (TableFields.tabs) regroups
      // its columns on purpose: it keeps every column it had, featured, grouped or hidden.
      if (now.tabs?.length) {
        const was = [...new Set([...old.featured, ...old.groups.flatMap((g) => [...g.numbers, ...g.selects, ...g.texts, ...g.flags])])];
        const kept = new Set([
          ...now.featured,
          ...now.groups.flatMap((g) => [...cols(g.numbers), ...cols(g.selects), ...cols(g.texts), ...cols(g.flags)]),
          ...(now.hidden ?? []).map((h) => h.column),
        ]);
        expect(was.filter((c) => !kept.has(c))).toEqual([]);
        return;
      }
      expect(now.featured).toEqual(old.featured);
      const groups = now.groups.map((g) => ({ id: g.id, label: g.label, numbers: cols(g.numbers), selects: cols(g.selects), texts: cols(g.texts), flags: cols(g.flags) }));
      expect(groups).toEqual(old.groups);
    });
  }

  it('the renderer still exports the same object, so old imports keep working', () => {
    expect(RENDERER_TABLE_FIELDS).toBe(TABLE_FIELDS);
  });

  it('a game speed’s Basics columns (its pacing percents) were featured columns before, and none is lost', () => {
    // Five cloned kinds had Basics columns. Promotions dropped theirs for the Combat tab's open Strength group;
    // policies, beliefs and difficulty levels for controls and goal groups of their own. Game speeds keep their six
    // pacing percents, as the `pace` group its Basics hook shows.
    const pace = cols(TABLE_FIELDS.GameSpeeds!.groups.find((g) => g.id === 'pace')!.numbers);
    expect(pace).toEqual(['GrowthPercent', 'TrainPercent', 'ConstructPercent', 'ResearchPercent', 'CulturePercent', 'GoldenAgePercent']);
    for (const c of pace) expect(before.GameSpeeds!.featured, `GameSpeeds.${c}`).toContain(c);
  });
});

describe('column labels for core', () => {
  it('reads a grouped column’s label', () => {
    expect(columnLabel('Units', 'Range')).toBe(columnSpec('Units', 'Range')!.spec.label);
    expect(columnSpec('Units', 'Range')!.group.id).toBe('reach'); // the Basics group
  });

  it('falls back to the column name in words', () => {
    expect(columnSpec('Units', 'Combat')).toBeUndefined(); // featured: its own control
    expect(columnLabel('NoSuchTable', 'GoldMaintenance')).toBe('Gold maintenance');
    expect(columnLabel('NoSuchTable', 'AIObjective')).toBe('AI objective');
  });
});
