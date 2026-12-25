/**
 * An improvement's yields by where it is, its build
 * requirement on the tile's own yields, and what computer players want of it.
 * How the game applies each list is in
 * docs/reference/game-code/ability-and-improvement-lists.md:
 * - a negative "next to your own city" value is ignored (min 1);
 * - a route row is for that exact route (a road row stops on railroad);
 * - Improvement_PrereqNatureYields is a requirement, not a yield;
 * - Improvement_Flavors only steers the computer;
 * - Improvement_FreshWaterYields is never added to a tile's yield, so it is
 *   left out (tests/db-coverage.test.ts LEFT_OUT).
 */
import { describe, expect, it } from 'vitest';
import { newImprovement, newProject, newTweak } from '../src/core/factory';
import { generateMod } from '../src/core/generate';
import { validateProject } from '../src/core/validate';
import { childTableSpec } from '../src/core/schema/childTables';
import { TWEAK_TABLE_NAMES } from '../src/core/schema/tweaks';
import type { ImprovementComponent, ModComponent, ModProject } from '../src/core/types';
import { rows, runOnRealDb } from './support/civ5dbReal';
import { pickEdit } from './support/lists';

const NEW_TABLES = [
  'Improvement_RiverSideYields',
  'Improvement_HillsYields',
  'Improvement_CoastalLandYields',
  'Improvement_AdjacentCityYields',
  'Improvement_RouteYieldChanges',
  'Improvement_PrereqNatureYields',
  'Improvement_Flavors',
];

const projectOf = (...components: ModComponent[]): ModProject => {
  const p = newProject('Place lists', 'Test');
  p.components.push(...components);
  return p;
};
const issuesOf = (p: ModProject, id: string) => validateProject(p).filter((i) => i.componentId === id);

/** A land improvement using every new list once. */
function sawpit(): ImprovementComponent {
  const i = newImprovement('Sawpit');
  i.row = { ...i.row, new: 'IMPROVEMENT_FARM' };
  i.lists = { ...i.lists, Improvement_ValidTerrains: pickEdit('TerrainType', ['TERRAIN_GRASS', 'TERRAIN_PLAINS']) };
  i.ext.builderUnits = ['UNIT_WORKER'];
  i.lists = { ...i.lists,
    Improvement_RiverSideYields: { added: [{ YieldType: 'YIELD_GOLD', Yield: 1 }] },
    Improvement_HillsYields: { added: [{ YieldType: 'YIELD_PRODUCTION', Yield: 1 }] },
    Improvement_CoastalLandYields: { added: [{ YieldType: 'YIELD_FOOD', Yield: 1 }] },
    Improvement_AdjacentCityYields: { added: [{ YieldType: 'YIELD_SCIENCE', Yield: 1 }] },
    Improvement_RouteYieldChanges: {
      added: [
        { RouteType: 'ROUTE_ROAD', YieldType: 'YIELD_GOLD', Yield: 1 },
        { RouteType: 'ROUTE_RAILROAD', YieldType: 'YIELD_GOLD', Yield: 2 },
      ],
    },
    Improvement_PrereqNatureYields: { added: [{ YieldType: 'YIELD_PRODUCTION', Yield: 1 }] },
    Improvement_Flavors: { added: [{ FlavorType: 'FLAVOR_PRODUCTION', Flavor: 5 }] },
  };
  return i;
}

describe('the improvement lists', () => {
  it('each has a spec an improvement and a change to a game improvement can write', () => {
    for (const t of NEW_TABLES) {
      const spec = childTableSpec(t);
      expect(spec, t).toBeDefined();
      expect(spec!.kinds, t).toEqual(expect.arrayContaining(['improvement', 'tweak']));
      expect(spec!.parent, t).toBe('ImprovementType');
      expect(TWEAK_TABLE_NAMES, t).toContain(t);
    }
    // The fresh-water table the game never adds to a tile is not offered.
    expect(childTableSpec('Improvement_FreshWaterYields')).toBeUndefined();
  });

  it('a new improvement using all of them validates clean, explains itself, and the real database holds each row', () => {
    const i = sawpit();
    const p = projectOf(i);
    expect(issuesOf(p, i.id).filter((x) => x.severity === 'error')).toEqual([]);
    const explain = generateMod(p).explain.find((e) => e.title.includes('Sawpit'))!;
    const words = explain.details.join('\n');
    for (const line of [
      'Next to a river: +1 Gold.',
      'On hills: +1 Production.',
      'On land by the sea: +1 Food.',
      '+1 Science for each of your cities next to it',
      '+1 Gold with a road',
      '+2 Gold with a railroad',
      'At least 1 Production from the tile itself',
    ]) {
      expect(words).toContain(line);
    }
    const db = runOnRealDb(p, /^(Improvements|Improvement_.*|Builds|BuildFeatures|Unit_Builds|Routes)$/);
    const at = (table: string, cols: string) => rows(db, `SELECT ${cols} FROM ${table} WHERE ImprovementType = 'IMPROVEMENT_SAWPIT' ORDER BY 1, 2`);
    expect(at('Improvement_RiverSideYields', 'YieldType, Yield')).toEqual([{ YieldType: 'YIELD_GOLD', Yield: 1 }]);
    expect(at('Improvement_HillsYields', 'YieldType, Yield')).toEqual([{ YieldType: 'YIELD_PRODUCTION', Yield: 1 }]);
    expect(at('Improvement_CoastalLandYields', 'YieldType, Yield')).toEqual([{ YieldType: 'YIELD_FOOD', Yield: 1 }]);
    expect(at('Improvement_AdjacentCityYields', 'YieldType, Yield')).toEqual([{ YieldType: 'YIELD_SCIENCE', Yield: 1 }]);
    expect(at('Improvement_RouteYieldChanges', 'RouteType, YieldType, Yield')).toEqual([
      { RouteType: 'ROUTE_RAILROAD', YieldType: 'YIELD_GOLD', Yield: 2 },
      { RouteType: 'ROUTE_ROAD', YieldType: 'YIELD_GOLD', Yield: 1 },
    ]);
    expect(at('Improvement_PrereqNatureYields', 'YieldType, Yield')).toEqual([{ YieldType: 'YIELD_PRODUCTION', Yield: 1 }]);
    expect(at('Improvement_Flavors', 'FlavorType, Flavor')).toEqual([{ FlavorType: 'FLAVOR_PRODUCTION', Flavor: 5 }]);
    db.close();
  });

  it('refuses what the game ignores: a negative "next to your city", a blank amount, a route that is not a road or railroad', () => {
    const i = sawpit();
    i.lists = {
      Improvement_AdjacentCityYields: { added: [{ YieldType: 'YIELD_FOOD', Yield: -1 }] },
      Improvement_HillsYields: { added: [{ YieldType: 'YIELD_FOOD' }] },
      Improvement_RouteYieldChanges: { added: [{ RouteType: 'ROUTE_CANAL', YieldType: 'YIELD_GOLD', Yield: 1 }] },
    };
    const errors = issuesOf(projectOf(i), i.id).filter((x) => x.severity === 'error').map((x) => x.message);
    expect(errors).toContain('“Sawpit”: Next to your own city (Food): “Amount” must be at least 1.');
    expect(errors).toContain('“Sawpit”: On hills (Food): “Amount” is empty. Fill it in, or remove the entry.');
    expect(errors.some((m) => /“Road or railroad” is set to “ROUTE_CANAL”, which neither the game nor this mod has/.test(m))).toBe(true);
  });

  it('a change to the Farm adds a river yield and changes its fresh-water bonus on the real database', () => {
    const farm = newTweak('Richer farms');
    farm.area = 'improvement';
    farm.row = { existing: 'IMPROVEMENT_FARM' };
    farm.lists = {
      Improvement_RiverSideYields: { added: [{ YieldType: 'YIELD_FOOD', Yield: 1 }] },
      Improvement_TechFreshWaterYieldChanges: { added: [{ TechType: 'TECH_CIVIL_SERVICE', YieldType: 'YIELD_FOOD', Yield: 2 }] },
    };
    const p = projectOf(farm);
    expect(issuesOf(p, farm.id).filter((x) => x.severity === 'error')).toEqual([]);
    const db = runOnRealDb(p, /^(Improvements|Improvement_.*)$/);
    expect(rows(db, "SELECT YieldType, Yield FROM Improvement_RiverSideYields WHERE ImprovementType = 'IMPROVEMENT_FARM'")).toEqual([{ YieldType: 'YIELD_FOOD', Yield: 1 }]);
    // The game's +1 Food with Civil Service is replaced, not doubled.
    expect(rows(db, "SELECT TechType, YieldType, Yield FROM Improvement_TechFreshWaterYieldChanges WHERE ImprovementType = 'IMPROVEMENT_FARM'")).toEqual([
      { TechType: 'TECH_CIVIL_SERVICE', YieldType: 'YIELD_FOOD', Yield: 2 },
    ]);
    db.close();
  });
});

describe('an improvement built over another, and a change’s own rows', () => {
  it('an improvement built over another, naming none, warns; naming one is quiet; a change removing the Landmark\'s warns', () => {
    const landmark = newImprovement('Monument Hill');
    landmark.row = { ...landmark.row, new: 'IMPROVEMENT_LANDMARK' };
    landmark.lists = { ...landmark.lists, Improvement_ValidTerrains: pickEdit('TerrainType', ['TERRAIN_GRASS']) };
    landmark.ext.builderUnits = ['UNIT_ARCHAEOLOGIST'];
    const warned = (c: ModComponent) => issuesOf(projectOf(c), c.id).filter((x) => x.field === 'Improvement_ValidImprovements' && x.severity === 'warning');
    // A copy of the Landmark keeps "Built over an existing improvement" (the copy writes no lists, so it names none);
    // its own terrain lets it go over whatever improvement stands there.
    expect(warned(landmark).map((x) => x.message).join(' ')).toMatch(/replaces whatever improvement stands on a tile its other rules allow/);
    landmark.lists = { ...landmark.lists, Improvement_ValidImprovements: { added: [{ PrereqImprovement: 'IMPROVEMENT_ARCHAEOLOGICAL_DIG' }] } };
    expect(warned(landmark)).toEqual([]);
    // Turning the rule off quiets it too.
    landmark.lists = { Improvement_ValidTerrains: landmark.lists!.Improvement_ValidTerrains! };
    landmark.columns = { ...landmark.columns, RequiresImprovement: 0 };
    expect(warned(landmark)).toEqual([]);

    const change = newTweak('Free landmarks');
    change.area = 'improvement';
    change.row = { existing: 'IMPROVEMENT_LANDMARK' };
    expect(warned(change)).toEqual([]);
    change.lists = { Improvement_ValidImprovements: { removed: [{ PrereqImprovement: 'IMPROVEMENT_ARCHAEOLOGICAL_DIG' }] } };
    // The game's Landmark has no terrains or features, so without the Dig it can never be built (CvPlot::canHaveImprovement).
    expect(warned(change).map((x) => x.message).join(' ')).toMatch(/can never be built/);
    // A copy with no terrain either, and no other rule, can never be built too; "Also on hills" (its HillsMakesValid column) allows a tile.
    landmark.lists = { ...landmark.lists, Improvement_ValidTerrains: pickEdit('TerrainType', []) };
    landmark.columns = {};
    expect(warned(landmark).map((x) => x.message).join(' ')).toMatch(/can never be built/);
    landmark.columns = { ...landmark.columns, HillsMakesValid: 1 };
    expect(warned(landmark).map((x) => x.message).join(' ')).toMatch(/replaces whatever improvement/);
  });

  it('a change removes and replaces a game improvement\'s rows on the real database', () => {
    const terrace = newTweak('Plain terraces');
    terrace.area = 'improvement';
    terrace.row = { existing: 'IMPROVEMENT_TERRACE_FARM' };
    terrace.lists = {
      Improvement_AdjacentMountainYieldChanges: { removed: [{ YieldType: 'YIELD_FOOD' }] },
      Improvement_YieldPerEra: { added: [{ YieldType: 'YIELD_GOLD', Yield: 1 }] },
    };
    const p = projectOf(terrace);
    expect(issuesOf(p, terrace.id).filter((x) => x.severity === 'error')).toEqual([]);
    const db = runOnRealDb(p, /^(Improvements|Improvement_.*)$/);
    expect(rows(db, "SELECT * FROM Improvement_AdjacentMountainYieldChanges WHERE ImprovementType = 'IMPROVEMENT_TERRACE_FARM'")).toEqual([]);
    expect(rows(db, "SELECT YieldType, Yield FROM Improvement_YieldPerEra WHERE ImprovementType = 'IMPROVEMENT_TERRACE_FARM'")).toEqual([{ YieldType: 'YIELD_GOLD', Yield: 1 }]);
    db.close();
  });

  it('the route sentence reads for a blank or unknown route', () => {
    const spec = childTableSpec('Improvement_RouteYieldChanges')!;
    expect(spec.describe!({ YieldType: 'YIELD_GOLD', Yield: 1 }, () => 'Gold')).toBe('+1 Gold with a route on the tile');
    expect(spec.describe!({ RouteType: 'ROUTE_ROAD', YieldType: 'YIELD_GOLD', Yield: 1 }, (col) => (col === 'RouteType' ? 'Road' : 'Gold'))).toBe('+1 Gold with a road on the tile');
    // A mod's own route keeps its name as written.
    expect(spec.describe!({ RouteType: 'ROUTE_MAGLEV', YieldType: 'YIELD_GOLD', Yield: 1 }, (col) => (col === 'RouteType' ? 'Maglev' : 'Gold'))).toBe('+1 Gold with a Maglev on the tile');
  });
});
