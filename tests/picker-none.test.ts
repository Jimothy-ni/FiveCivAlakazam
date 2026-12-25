/**
 * A setting an item gets from the row it starts from can be taken away: every picker offers "None", or says why it never
 * may be empty.
 */
import { describe, expect, it } from 'vitest';
import { newBuilding, newProject, newTweak, newUnit } from '../src/core/factory';
import { generateMod } from '../src/core/generate';
import { allSettings } from '../src/core/settings';
import { columnWords } from '../src/core/schema/tableFields';
import { PROMOTION_PREREQ_OR_COLUMNS } from '../src/core/schema/tableFields/promotions';
import { validateProject } from '../src/core/validate';
import type { ModComponent } from '../src/core/types';

/** Kinds written fresh, which start from no row: a blank box is already none. */
const FRESH = new Set(['greatWork', 'technology', 'civilization', 'religion', 'concept']);
/** "Needs one of these first" is one list of ticks; emptying it is its own choice (`noPrereqOr`). */
const ONE_LIST = new Set(PROMOTION_PREREQ_OR_COLUMNS.map((c) => `UnitPromotions.${c}`));

/** The pickers of a new item based on a row, or of a change: by column, with their words. */
const pickers = new Map(
  allSettings().flatMap((s) => {
    const words = s.column && !FRESH.has(s.owner) ? columnWords(s.table, s.column) : undefined;
    const spec = words?.spec as { choices?: unknown; noneLabel?: string; requiredWhy?: string } | undefined;
    return spec && ((words!.box as string) === 'select' || spec.choices) ? [[`${s.table}.${s.column}`, spec] as const] : [];
  })
);

describe('every picker', () => {
  it('offers None or says why it cannot be empty, and never both', () => {
    expect(pickers.size).toBeGreaterThan(120);
    const unsettled = [...pickers].filter(([key, w]) => !ONE_LIST.has(key) && !!w.noneLabel === !!w.requiredWhy).map(([key]) => key);
    expect(unsettled).toEqual([]);
  });
  it('says None in words that start so', () => {
    expect([...pickers.values()].map((w) => w.noneLabel).filter((l) => l && !/^(None|At the end)/.test(l))).toEqual([]);
  });
});

describe('taking a setting away', () => {
  const p = newProject('None', 'T', { typePrefix: 'T' });
  p.properties.packages = { godsAndKings: 'require', braveNewWorld: 'require' };
  const petra = { ...newBuilding('Oasis Palace'), row: { new: 'BUILDING_PETRA' }, columns: { NearbyTerrainRequired: null }, ext: { availability: { mode: 'wonder' } } } as ModComponent;
  const bomb = { ...newUnit('Fire Barrel'), row: { new: 'UNIT_ATOMIC_BOMB' }, columns: { ProjectPrereq: null } } as ModComponent;
  const gardens = { ...newTweak('Gardens for all'), area: 'building', row: { existing: 'BUILDING_HANGING_GARDEN' }, columns: { PolicyBranchType: null } } as ModComponent;
  p.components.push(petra, bomb, gardens);
  it('is accepted, and written as nothing', () => {
    expect(validateProject(p).filter((i) => i.severity === 'error')).toEqual([]);
    const sql = generateMod(p).files.map((f) => f.content).join('\n');
    for (const column of ['NearbyTerrainRequired', 'ProjectPrereq', 'PolicyBranchType']) expect(sql).toMatch(new RegExp(`${column} = NULL`));
  });
});
