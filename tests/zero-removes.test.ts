/**
 * The generator side of the 0 note: every field whose editor says "0 removes …"
 * really deletes that row in the emitted SQL, and every field whose editor says
 * "0 … changes nothing" really changes nothing (the mod is the same as with the
 * box left blank). tests/zero-note.test.tsx checks the editors' words for the
 * same fields.
 */
import { describe, it, expect } from 'vitest';
import { newBuilding, newProject, newResource, newTweak, newUnit } from '../src/core/factory';
import { generateMod } from '../src/core/generate';
import type { ModComponent } from '../src/core/types';

const output = (comp: ModComponent) => {
  const project = newProject('Zero', 'T');
  project.components.push(comp);
  return generateMod(project)
    .files.map((f) => f.content)
    .join('\n');
};

const tweakOf = (target: 'unit' | 'building', type: string) => ({ ...newTweak('Tweak'), area: target, row: { existing: type } }) as ReturnType<typeof newTweak>;

/** [what, the component with a 0 set, the table whose row a 0 removes] */
const REMOVES: [string, () => ModComponent, string][] = [
  ['unit yields from kills', () => ({ ...newUnit('Raider'), lists: { Unit_YieldFromKills: { removed: [{ YieldType: 'YIELD_FOOD' }] } } }), 'Unit_YieldFromKills'],
  // A new building's yields are lists since format 8: a 0 in a yield grid, or Remove on a kept row, is the list's removal.
  ...(
    [
      ['Building_YieldChanges', { YieldType: 'YIELD_FOOD' }],
      ['Building_SeaPlotYieldChanges', { YieldType: 'YIELD_FOOD' }],
      ['Building_TechEnhancedYieldChanges', { YieldType: 'YIELD_FOOD' }],
      ['Building_ResourceYieldChanges', { ResourceType: 'RESOURCE_WHEAT', YieldType: 'YIELD_FOOD' }],
      ['Building_TerrainYieldChanges', { TerrainType: 'TERRAIN_DESERT', YieldType: 'YIELD_FOOD' }],
      ['Building_SpecialistYieldChanges', { SpecialistType: 'SPECIALIST_SCIENTIST', YieldType: 'YIELD_FOOD' }],
    ] as const
  ).map(([table, key]): [string, () => ModComponent, string] => [`building ${table} removal`, () => ({ ...newBuilding('Forge'), lists: { [table]: { removed: [{ ...key }] } } }), table]),
  // A new item's yields are lists since format 8: a 0 in a yield grid is the list's removal.
  ['resource yields', () => ({ ...newResource('Amber'), lists: { Resource_YieldChanges: { removed: [{ YieldType: 'YIELD_FOOD' }] } } }), 'Resource_YieldChanges'],
  // A change's yields are lists since format 7: its yield boxes write a 0 as the list's removal (core/schema/childTables/present.ts).
  ...(
    [
      ['unit', 'UNIT_WARRIOR', 'Unit_YieldFromKills', { YieldType: 'YIELD_FOOD' }],
      ['building', 'BUILDING_MARKET', 'Building_YieldChanges', { YieldType: 'YIELD_FOOD' }],
      ['building', 'BUILDING_MARKET', 'Building_SeaPlotYieldChanges', { YieldType: 'YIELD_FOOD' }],
      ['building', 'BUILDING_MARKET', 'Building_ResourceYieldChanges', { ResourceType: 'RESOURCE_WHEAT', YieldType: 'YIELD_FOOD' }],
      ['building', 'BUILDING_MARKET', 'Building_TerrainYieldChanges', { TerrainType: 'TERRAIN_DESERT', YieldType: 'YIELD_FOOD' }],
      ['building', 'BUILDING_MARKET', 'Building_SpecialistYieldChanges', { SpecialistType: 'SPECIALIST_SCIENTIST', YieldType: 'YIELD_FOOD' }],
    ] as const
  ).map(([target, type, table, key]): [string, () => ModComponent, string] => [
    `${target} tweak ${table} removal`,
    () => ({ ...tweakOf(target, type), lists: { [table]: { removed: [{ ...key }] } } }),
    table,
  ]),
];

// (A 0 that left a row out: a unique ability's keyed yields were the last such typed rows. They are lists since format 8,
// where a 0 typed in a row is a row of 0, as in a change's lists.)

describe('a 0 the editor says removes a row', () => {
  for (const [what, make, table] of REMOVES) {
    it(`${what}: deletes the ${table} row`, () => {
      expect(output(make())).toMatch(new RegExp(`DELETE FROM ${table} WHERE [^;]*'YIELD_FOOD'`));
    });
  }
});

