import { describe, expect, it } from 'vitest';
import { generateMod } from '../src/core/generate';
import { newProject, newBuilding, newCivilization, newUnit, newImprovement, newResource, newPromotion } from '../src/core/factory';
import { runSqlDryRun, countRows, type SeedRows } from './support/sqlFixture';
import { freeUnitsEdit, keyedYieldEdit, namesEdit, neededEdit, pickEdit, yieldEdit } from './support/lists';

/**
 * A project's SQL files for the dry-run: all `.sql` except the civilization art
 * script, which borrows from base `Civilizations` rows the seeds don't model
 * (see sqlFixture). Components that reference a civ do so by literal Type, so
 * their own SQL still runs without it.
 */
function sqlOf(project: Parameters<typeof generateMod>[0]) {
  return generateMod(project).files.filter((f) => f.path.endsWith('.sql') && !/Civ_.*_Art\.sql$/.test(f.path));
}

describe('SQL dry-run against a fixture database', () => {
  it('a building with every keyed effect clones, overrides and inserts cleanly', () => {
    const project = newProject('Aqua', 'T');
    const b = newBuilding('Grand Aquarium');
    b.row = { ...b.row, new: 'BUILDING_LIBRARY' };
    b.ext.availability = { mode: 'wonder' };
    b.lists = { ...b.lists, Building_YieldChanges: yieldEdit({ YIELD_CULTURE: 3 }) };
    b.lists = { ...b.lists, Building_ResourceYieldChanges: keyedYieldEdit('ResourceType', 'resourceType', [{ resourceType: 'RESOURCE_WHEAT', yieldType: 'YIELD_CULTURE', amount: 2 }]) };
    b.lists = { ...b.lists, Building_TerrainYieldChanges: keyedYieldEdit('TerrainType', 'terrainType', [{ terrainType: 'TERRAIN_DESERT', yieldType: 'YIELD_FOOD', amount: 1 }]) };
    b.lists = { ...b.lists, Building_SpecialistYieldChanges: keyedYieldEdit('SpecialistType', 'specialistType', [{ specialistType: 'SPECIALIST_SCIENTIST', yieldType: 'YIELD_SCIENCE', amount: 1 }]) };
    b.lists = { ...b.lists, Building_SeaPlotYieldChanges: yieldEdit({ YIELD_FOOD: 1 }) };
    b.lists = { ...b.lists, Building_FreeUnits: freeUnitsEdit([{ unitType: 'UNIT_WORKER', count: 2 }]) };
    b.lists = { ...b.lists, Building_LocalResourceOrs: pickEdit('ResourceType', ['RESOURCE_WHEAT']) };
    b.lists = { ...b.lists, Building_ClassesNeededInCity: neededEdit(['BUILDINGCLASS_MARKET']) };
    b.columns = { ...b.columns, FreeBuilding: 'BUILDINGCLASS_LIGHTHOUSE' };
    b.columns = { ...b.columns, EnhancedYieldTech: 'TECH_BIOLOGY' };
    b.lists = { ...b.lists, Building_TechEnhancedYieldChanges: yieldEdit({ YIELD_SCIENCE: 2 }) };
    project.components.push(b);

    // Base rows the clone + class-resolving subselects read from.
    const seed: SeedRows = {
      Buildings: [
        { ID: 1, Type: 'BUILDING_LIBRARY', BuildingClass: 'BUILDINGCLASS_LIBRARY' },
        { ID: 2, Type: 'BUILDING_MARKET', BuildingClass: 'BUILDINGCLASS_MARKET' },
        { ID: 3, Type: 'BUILDING_LIGHTHOUSE', BuildingClass: 'BUILDINGCLASS_LIGHTHOUSE' },
      ],
      BuildingClasses: [{ ID: 1, Type: 'BUILDINGCLASS_LIBRARY', DefaultBuilding: 'BUILDING_LIBRARY' }],
    };

    const db = runSqlDryRun(sqlOf(project), seed);

    // The cloned building row now exists with a fresh ID.
    expect(countRows(db, 'Buildings', { Type: 'BUILDING_GRAND_AQUARIUM' })).toBe(1);
    // Its own world-wonder class was registered and pointed back at it.
    expect(countRows(db, 'BuildingClasses', { Type: 'BUILDINGCLASS_GRAND_AQUARIUM' })).toBe(1);
    // Authored child rows landed.
    expect(countRows(db, 'Building_ResourceYieldChanges', { BuildingType: 'BUILDING_GRAND_AQUARIUM', ResourceType: 'RESOURCE_WHEAT', YieldType: 'YIELD_CULTURE' })).toBe(1);
    expect(countRows(db, 'Building_TerrainYieldChanges', { BuildingType: 'BUILDING_GRAND_AQUARIUM' })).toBe(1);
    expect(countRows(db, 'Building_SpecialistYieldChanges', { BuildingType: 'BUILDING_GRAND_AQUARIUM' })).toBe(1);
    expect(countRows(db, 'Building_FreeUnits', { BuildingType: 'BUILDING_GRAND_AQUARIUM', UnitType: 'UNIT_WORKER' })).toBe(1);
    expect(countRows(db, 'Building_ClassesNeededInCity', { BuildingType: 'BUILDING_GRAND_AQUARIUM' })).toBe(1);
    db.close();
  });

  it('a unique building registers a civilization class override (insert…select reads the cloned class)', () => {
    const project = newProject('M', 'A');
    const civ = newCivilization('Atlantis');
    civ.lists = { ...civ.lists, Civilization_CityNames: namesEdit('CityName', ['Atlantis']) };
    const b = newBuilding('Pyramid of Light');
    b.row = { ...b.row, new: 'BUILDING_LIBRARY' };
    b.ext.availability = { mode: 'unique', civilizationComponentId: civ.id };
    project.components.push(civ, b);

    const db = runSqlDryRun(sqlOf(project), { Buildings: [{ ID: 1, Type: 'BUILDING_LIBRARY', BuildingClass: 'BUILDINGCLASS_LIBRARY' }] });
    expect(countRows(db, 'Civilization_BuildingClassOverrides', { CivilizationType: 'CIVILIZATION_ATLANTIS', BuildingType: 'BUILDING_PYRAMID_OF_LIGHT' })).toBe(1);
    db.close();
  });

  it('a unit clones its behaviour child tables and gains its own class', () => {
    const project = newProject('M', 'A');
    const u = newUnit('Wave Rider');
    u.row = { ...u.row, new: 'UNIT_TRIREME' };
    u.columns = { ...u.columns, Combat: 12 };
    u.lists = { ...u.lists, Unit_YieldFromKills: yieldEdit({ YIELD_SCIENCE: 5 }) };
    project.components.push(u);

    const db = runSqlDryRun(sqlOf(project), {
      Units: [{ ID: 1, Type: 'UNIT_TRIREME', Class: 'UNITCLASS_TRIREME' }],
      UnitClasses: [{ ID: 1, Type: 'UNITCLASS_TRIREME', DefaultUnit: 'UNIT_TRIREME' }],
    });
    expect(countRows(db, 'Units', { Type: 'UNIT_WAVE_RIDER' })).toBe(1);
    expect(countRows(db, 'UnitClasses', { Type: 'UNITCLASS_WAVE_RIDER' })).toBe(1);
    expect(countRows(db, 'Unit_YieldFromKills', { UnitType: 'UNIT_WAVE_RIDER', YieldType: 'YIELD_SCIENCE' })).toBe(1);
    db.close();
  });

  it('an improvement, a resource and a cloned promotion all execute', () => {
    const project = newProject('M', 'A');
    const imp = newImprovement('Kelp Farm');
    imp.row = { ...imp.row, new: 'IMPROVEMENT_FARM' };
    imp.lists = { ...imp.lists, Improvement_ValidTerrains: pickEdit('TerrainType', ['TERRAIN_COAST']) };
    imp.lists = { ...imp.lists, Improvement_Yields: yieldEdit({ YIELD_FOOD: 1 }) };
    const res = newResource('Hazel Nuts');
    res.row = { ...res.row, new: 'RESOURCE_BANANA' };
    res.lists = { Resource_YieldChanges: yieldEdit({ YIELD_CULTURE: 1 }) };
    const promo = newPromotion('Sky Strike');
    promo.columns = { CombatPercent: 15 };
    project.components.push(imp, res, promo);

    const db = runSqlDryRun(sqlOf(project), {
      Improvements: [{ ID: 1, Type: 'IMPROVEMENT_FARM' }],
      Resources: [{ ID: 1, Type: 'RESOURCE_BANANA' }],
      UnitPromotions: [{ ID: 1, Type: promo.row.new }],
    });
    expect(countRows(db, 'Improvements', { Type: 'IMPROVEMENT_KELP_FARM' })).toBe(1);
    expect(countRows(db, 'Resources', { Type: 'RESOURCE_HAZEL_NUTS' })).toBe(1);
    expect(countRows(db, 'UnitPromotions', { Type: 'PROMOTION_SKY_STRIKE' })).toBe(1);
    db.close();
  });
});

describe('the dry-run fixture itself', () => {
  const seed: SeedRows = { Buildings: [{ ID: 1, Type: 'BUILDING_LIBRARY', BuildingClass: 'BUILDINGCLASS_LIBRARY' }] };

  it('refuses a row that reuses an existing Type, as the game does', () => {
    const sql = "INSERT INTO Buildings (Type, BuildingClass) VALUES ('BUILDING_LIBRARY', 'BUILDINGCLASS_LIBRARY');";
    expect(() => runSqlDryRun([{ content: sql }], seed)).toThrow(/UNIQUE/);
  });

  it('refuses a column the game table does not have, on a child table too', () => {
    const sql = "INSERT INTO Building_YieldChanges (BuildingType, YieldType, Amount) VALUES ('BUILDING_LIBRARY', 'YIELD_FOOD', 1);";
    expect(() => runSqlDryRun([{ content: sql }], seed)).toThrow(/Amount/);
  });

  it('refuses a table the game database does not have', () => {
    const sql = "INSERT INTO Building_MadeUpChanges (BuildingType) VALUES ('BUILDING_LIBRARY');";
    expect(() => runSqlDryRun([{ content: sql }], seed)).toThrow(/not in docs\/reference\/civ5db/);
  });
});
