/** A new civilization's own ability and a change to a game ability set the same boxes, so the same value gets the same answer in either. */

import { describe, expect, it } from 'vitest';
import * as F from '../src/core/factory';
import { columnGroupColumns, TABLE_FIELDS } from '../src/core/schema/tableFields';
import type { ModComponent } from '../src/core/types';
import { validateProject } from '../src/core/validate';

type Value = string | number | boolean | null;
const problems = (part: ModComponent, column: string) => {
  const project = { ...F.newProject('Test Mod', 'x', { typePrefix: 'TST' }), components: [part] };
  return validateProject(project)
    // (A likeness to a game ability is said of a new one only; the civilization is named as it is in either.)
    .filter((i) => i.field === column && !i.message.includes('Players may see it as a copy'))
    .map((i) => `${i.severity} ${i.message}`.replaceAll('England', 'Same'))
    .sort();
};
/** What each says about the column: a new civilization's ability, and a change to a game ability. */
function both(columns: Record<string, Value>, column: string) {
  const civ = F.newCivilization('Same');
  civ.ext.ability.columns = columns as typeof civ.ext.ability.columns;
  const change = { ...F.newTweak('Same'), area: 'trait', row: { existing: 'TRAIT_OCEAN_MOVEMENT' }, columns, lists: {}, texts: {}, ext: {} } as unknown as ModComponent;
  return { civ: problems(civ, column), change: problems(change, column) };
}

const COLUMNS = columnGroupColumns(TABLE_FIELDS.Traits!.groups);
const VALUES: Value[] = [-250, -1, 0, 1, 2, 2.5, 25, 300, 1_000_000, 3_000_000_000, true, 'abc', '', null, 'TECH_GONE', 'BUILDING_LIBRARY', 'TECH_POTTERY', 'UNITCLASS_ARCHER', 'IMPROVEMENT_FARM'];

describe('a new civilization’s own ability', () => {
  it('is checked box by box as a change to a game ability is', () => {
    const differ: string[] = [];
    for (const column of COLUMNS)
      for (const value of VALUES) {
        const { civ, change } = both({ [column]: value }, column);
        if (JSON.stringify(civ) !== JSON.stringify(change)) differ.push(`${column}=${String(value)}\n  new: ${civ.join(' / ')}\n  change: ${change.join(' / ')}`);
      }
    expect(differ).toEqual([]);
    expect(COLUMNS.length).toBeGreaterThan(70);
  }, 300_000);

  it('may not walk a range that stops the game', () => {
    for (const n of [25, 1_000_000]) {
      const said = both({ NearbyImprovementBonusRange: n, NearbyImprovementCombatBonus: 5, CombatBonusImprovement: 'IMPROVEMENT_FARM' }, 'NearbyImprovementBonusRange').civ;
      expect(said).toHaveLength(1);
      expect(said[0]).toMatch(/^error .*20 or less/);
    }
    // Its extra land is a count of tiles, claimed one at a time.
    const land = both({ ExtraFoundedCityTerritoryClaimRange: 1_000_000 }, 'ExtraFoundedCityTerritoryClaimRange').civ;
    expect(land).toHaveLength(1);
    expect(land[0]).toMatch(/^error .*one at a time.*1,000 or less/);
  });

  it('still opens and exports with the number an older version stored in a box that is now Yes or No', () => {
    expect(both({ FreeSocialPoliciesPerEra: 2 }, 'FreeSocialPoliciesPerEra').civ).toEqual([expect.stringMatching(/^warning .*is Yes or No, and it holds 2/)]);
  });
});
