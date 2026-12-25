/**
 * The game's terrains, features and specialists in
 * full. Their lists: hill and river yields (a feature's replace the land's,
 * CvPlot::calculateNatureYield) and where a feature grows when a map is made
 * (CvPlot::canHaveFeature).
 */
import { describe, expect, it } from 'vitest';
import { newProject, newTweak } from '../src/core/factory';
import { validateProject } from '../src/core/validate';
import { childTableSpec } from '../src/core/schema/childTables';
import { tweakTargetInfo } from '../src/core/schema/tweaks';
import { DB_TABLE_COLUMNS } from '../src/core/schema/civ5db.generated';
import type { ModComponent, ModProject } from '../src/core/types';
import { rows, runOnRealDb } from './support/civ5dbReal';

const projectOf = (...components: ModComponent[]): ModProject => {
  const p = newProject('Land', 'Test');
  p.components.push(...components);
  return p;
};
const issuesOf = (p: ModProject, id: string) => validateProject(p).filter((i) => i.componentId === id);

describe('terrain and feature lists', () => {
  it('only a change to the game writes them, on the terrain or feature area', () => {
    for (const t of ['Terrain_HillsYieldChanges', 'Terrain_RiverYieldChanges', 'Feature_HillsYieldChanges', 'Feature_RiverYieldChanges', 'Feature_TerrainBooleans']) {
      expect(childTableSpec(t)!.kinds, t).toEqual(['tweak']);
    }
    expect(tweakTargetInfo('terrain').childTables.map((t) => t.table)).toEqual(['Terrain_Yields', 'Terrain_HillsYieldChanges', 'Terrain_RiverYieldChanges']);
    expect(tweakTargetInfo('feature').childTables.map((t) => t.table)).toContain('Feature_TerrainBooleans');
  });

  it('richer grassland hills and forests by rivers, and forests on desert, on the real database', () => {
    const grass = newTweak('Rich hills');
    grass.area = 'terrain';
    grass.row = { existing: 'TERRAIN_GRASS' };
    grass.lists = { Terrain_HillsYieldChanges: { added: [{ YieldType: 'YIELD_FOOD', Yield: -1 }] } };
    const forest = newTweak('River forests');
    forest.area = 'feature';
    forest.row = { existing: 'FEATURE_FOREST' };
    forest.lists = {
      Feature_RiverYieldChanges: { added: [{ YieldType: 'YIELD_GOLD', Yield: 1 }] },
      Feature_TerrainBooleans: { added: [{ TerrainType: 'TERRAIN_DESERT' }], removed: [{ TerrainType: 'TERRAIN_TUNDRA' }] },
    };
    const p = projectOf(grass, forest);
    for (const c of [grass, forest]) expect(issuesOf(p, c.id).filter((i) => i.severity === 'error')).toEqual([]);
    const db = runOnRealDb(p, /^(Terrains|Terrain_.*|Features|Feature_.*)$/);
    expect(rows(db, "SELECT YieldType, Yield FROM Terrain_HillsYieldChanges WHERE TerrainType = 'TERRAIN_GRASS' ORDER BY YieldType")).toEqual([
      { YieldType: 'YIELD_FOOD', Yield: -1 },
      { YieldType: 'YIELD_PRODUCTION', Yield: 2 },
    ]);
    expect(rows(db, "SELECT YieldType, Yield FROM Feature_RiverYieldChanges WHERE FeatureType = 'FEATURE_FOREST'")).toEqual([{ YieldType: 'YIELD_GOLD', Yield: 1 }]);
    expect(rows(db, "SELECT TerrainType FROM Feature_TerrainBooleans WHERE FeatureType = 'FEATURE_FOREST' ORDER BY TerrainType").map((r) => r.TerrainType)).toEqual([
      'TERRAIN_DESERT',
      'TERRAIN_GRASS',
      'TERRAIN_PLAINS',
    ]);
    db.close();
  });
});

describe('terrains, features and specialists in full', () => {
  it('every column of their game tables is offered, or left out with a reason', () => {
    for (const target of ['terrain', 'feature', 'specialist', 'build'] as const) {
      const info = tweakTargetInfo(target);
      const all = (DB_TABLE_COLUMNS[info.table] ?? []).filter((c) => c !== 'ID' && c !== 'Type');
      expect(all.length, target).toBeGreaterThan(5);
      const placed = new Set([...info.columns, ...info.hidden.map((h) => h.column)]);
      expect(all.filter((c) => !placed.has(c)), target).toEqual([]);
      // No column is both offered and left out.
      expect(info.columns.filter((c) => info.hidden.some((h) => h.column === c)), target).toEqual([]);
    }
  });

  it('a change to grassland and to the forest writes its new values on the real database', () => {
    const grass = newTweak('Slow grass');
    grass.area = 'terrain';
    grass.row = { existing: 'TERRAIN_GRASS' };
    grass.columns = { Movement: 2, FoundFreshWater: 1 };
    const forest = newTweak('Burning forest');
    forest.area = 'feature';
    forest.row = { existing: 'FEATURE_FOREST' };
    forest.columns = { TurnDamage: 5, NoCity: 1 };
    const p = projectOf(grass, forest);
    for (const c of [grass, forest]) expect(issuesOf(p, c.id).filter((i) => i.severity === 'error')).toEqual([]);
    const db = runOnRealDb(p, /^(Terrains|Features)$/);
    expect(rows(db, "SELECT Movement, FoundFreshWater FROM Terrains WHERE Type = 'TERRAIN_GRASS'")).toEqual([{ Movement: 2, FoundFreshWater: 1 }]);
    expect(rows(db, "SELECT TurnDamage, NoCity FROM Features WHERE Type = 'FEATURE_FOREST'")).toEqual([{ TurnDamage: 5, NoCity: 1 }]);
    db.close();
  });

  it('finder gold on a feature that is not a natural wonder warns; on a natural wonder it is quiet', () => {
    const forest = newTweak('Golden forest');
    forest.area = 'feature';
    forest.row = { existing: 'FEATURE_FOREST' };
    forest.columns = { FirstFinderGold: 100 };
    expect(issuesOf(projectOf(forest), forest.id).filter((i) => i.field === 'FirstFinderGold').map((i) => i.message).join(' ')).toMatch(/only works on a natural wonder/);
    forest.columns.NaturalWonder = 1;
    expect(issuesOf(projectOf(forest), forest.id).filter((i) => i.field === 'FirstFinderGold')).toEqual([]);
    const dorado = newTweak('Richer El Dorado');
    dorado.area = 'feature';
    dorado.row = { existing: 'FEATURE_EL_DORADO' };
    dorado.columns = { FirstFinderGold: 800 };
    expect(issuesOf(projectOf(dorado), dorado.id).filter((i) => i.field === 'FirstFinderGold')).toEqual([]);
  });

  it('warns for a common feature made a natural wonder, a wonder made common, yields replacing the land\'s with none, and points leading nowhere', () => {
    const forest = newTweak('Wonder forest');
    forest.area = 'feature';
    forest.row = { existing: 'FEATURE_FOREST' };
    forest.columns = { NaturalWonder: 1 };
    expect(issuesOf(projectOf(forest), forest.id).filter((i) => i.field === 'NaturalWonder').map((i) => i.message).join(' ')).toMatch(/every tile of it now counts as a natural wonder/);
    const dorado = newTweak('Plain El Dorado');
    dorado.area = 'feature';
    dorado.row = { existing: 'FEATURE_EL_DORADO' };
    dorado.columns = { NaturalWonder: 0 };
    expect(issuesOf(projectOf(dorado), dorado.id).filter((i) => i.field === 'NaturalWonder').map((i) => i.message).join(' ')).toMatch(/no longer a natural wonder/);
    const marsh = newTweak('Bare ice');
    marsh.area = 'feature';
    marsh.row = { existing: 'FEATURE_ICE' };
    marsh.columns = { YieldNotAdditive: 1 };
    expect(issuesOf(projectOf(marsh), marsh.id).filter((i) => i.field === 'YieldNotAdditive')).toHaveLength(1);
    // The forest replaces the land's with its own 1 Food 1 Production: quiet.
    const plain = newTweak('Forest as it is');
    plain.area = 'feature';
    plain.row = { existing: 'FEATURE_FOREST' };
    plain.columns = { YieldNotAdditive: 1 };
    expect(issuesOf(projectOf(plain), plain.id).filter((i) => i.field === 'YieldNotAdditive')).toEqual([]);
    const citizen = newTweak('Busy citizens');
    citizen.area = 'specialist';
    citizen.row = { existing: 'SPECIALIST_CITIZEN' };
    citizen.columns = { GreatPeopleRateChange: 2 };
    expect(issuesOf(projectOf(citizen), citizen.id).filter((i) => i.field === 'GreatPeopleRateChange').map((i) => i.message).join(' ')).toMatch(/lead to no Great Person/);
    const grass = newTweak('Instant grass');
    grass.area = 'terrain';
    grass.row = { existing: 'TERRAIN_GRASS' };
    grass.columns = { BuildModifier: -100 };
    expect(issuesOf(projectOf(grass), grass.id).filter((i) => i.field === 'BuildModifier' && i.severity === 'error')).toHaveLength(1);
  });

  it('a warning names the box as the player sees it', () => {
    const forest = newTweak('Golden forest');
    forest.area = 'feature';
    forest.row = { existing: 'FEATURE_FOREST' };
    forest.columns = { FirstFinderGold: 100 };
    expect(issuesOf(projectOf(forest), forest.id).find((i) => i.field === 'FirstFinderGold')!.message).toContain('“Gold for finding it first”');
  });
});

