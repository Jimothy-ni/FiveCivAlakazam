/**
 * What the generators write, proved
 * against the real all-DLC database export: each project's SQL runs on
 * the CSV tables loaded into SQLite, and the result is compared with the rows
 * the game has.
 */

import { describe, expect, it } from 'vitest';
import {
  newBuilding,
  newCivilization,
  newEra,
  newImprovement,
  newPolicy,
  newProject,
  newResource,
  newTweak,
  newUnit,
  newWonder,
} from '../src/core/factory';
import { generateMod } from '../src/core/generate';
import { validateProject } from '../src/core/validate';
import { childRowDifferences, countWhere, exportTables, generatedSql, realDb, rows, runOnRealDb } from './support/civ5dbReal';
import { flavourEdit, freeUnitsEdit, keyedYieldEdit, neededEdit, pickEdit, yieldEdit } from './support/lists';
import { withAsset, withText } from '../src/core/types';
import { withChangeName } from './support/changeTexts';

const BUILDING_TABLES = /^(Buildings|BuildingClasses|Building_.*|Civilization_BuildingClassOverrides)$/;
const UNIT_TABLES = /^(Units|UnitClasses|Unit_.*|UnitGameplay2DScripts)$/;

describe('building clone', () => {
  it('copies every Building_* child table, for sources whose effect lives there', () => {
    const sources = ['BUILDING_BARRACKS', 'BUILDING_FACTORY', 'BUILDING_LIBRARY', 'BUILDING_MUSEUM', 'BUILDING_FORGE', 'BUILDING_STABLE', 'BUILDING_LIGHTHOUSE', 'BUILDING_UNIVERSITY', 'BUILDING_HEROIC_EPIC', 'BUILDING_PYRAMID'];
    const project = newProject('T', 'A');
    for (const s of sources) {
      const b = newBuilding(`X ${s.slice(9)}`);
      b.row = { ...b.row, new: s };
      project.components.push(b);
    }
    const db = runOnRealDb(project, BUILDING_TABLES);
    const tables = exportTables(/^Building_/);
    for (const s of sources) {
      expect(childRowDifferences(db, tables, 'BuildingType', s, `BUILDING_X_${s.slice(9)}`), s).toEqual([]);
    }
    // The Barracks' whole effect: 15 XP for land units.
    expect(rows(db, "SELECT DomainType, Experience FROM Building_DomainFreeExperiences WHERE BuildingType = 'BUILDING_X_BARRACKS'")).toEqual(
      rows(db, "SELECT DomainType, Experience FROM Building_DomainFreeExperiences WHERE BuildingType = 'BUILDING_BARRACKS'")
    );
    db.close();
  });

  it("a Pyramids copy keeps its 2 Workers; the free-units field replaces a unit's row, the keeps list removes one", () => {
    const project = newProject('T', 'A');
    // A new wonder starts with no copied effects; these copies keep the Pyramids'.
    const copy = (name: string) => { const w = newWonder(name); return { ...w, columns: {}, row: { ...w.row, noCopiedEffects: false } }; };
    const kept = copy('Pyramids Two');
    kept.row = { ...kept.row, new: 'BUILDING_PYRAMID' };
    const more = copy('Pyramids Three');
    more.row = { ...more.row, new: 'BUILDING_PYRAMID' };
    more.lists = { ...more.lists, Building_FreeUnits: freeUnitsEdit([{ unitType: 'UNIT_WORKER', count: 3 }, { unitType: 'UNIT_SETTLER', count: 1 }]) };
    const none = copy('Pyramids Four');
    none.row = { ...none.row, new: 'BUILDING_PYRAMID' };
    none.lists = { Building_FreeUnits: { removed: [{ UnitType: 'UNIT_WORKER' }] } };
    project.components.push(kept, more, none);
    const db = runOnRealDb(project, BUILDING_TABLES);
    const units = (type: string) => rows(db, `SELECT UnitType, NumUnits FROM Building_FreeUnits WHERE BuildingType = '${type}' ORDER BY UnitType`);
    expect(units('BUILDING_PYRAMIDS_TWO')).toEqual([{ UnitType: 'UNIT_WORKER', NumUnits: 2 }]);
    expect(units('BUILDING_PYRAMIDS_THREE')).toEqual([
      { UnitType: 'UNIT_SETTLER', NumUnits: 1 },
      { UnitType: 'UNIT_WORKER', NumUnits: 3 },
    ]);
    expect(units('BUILDING_PYRAMIDS_FOUR')).toEqual([]);
    db.close();
  });

  it("gives a new class copied from the source’s, with no limit when every civilization may build it", () => {
    const project = newProject('T', 'A');
    const epic = newBuilding('Epic Two');
    epic.row = { ...epic.row, new: 'BUILDING_HEROIC_EPIC' };
    project.components.push(epic);
    const db = runOnRealDb(project, BUILDING_TABLES);
    const [cls] = rows(db, "SELECT MaxGlobalInstances, MaxPlayerInstances, DefaultBuilding FROM BuildingClasses WHERE Type = 'BUILDINGCLASS_EPIC_TWO'");
    expect(cls).toEqual({ MaxGlobalInstances: -1, MaxPlayerInstances: -1, DefaultBuilding: 'BUILDING_EPIC_TWO' });
    // As a National Wonder it keeps the one-per-player limit.
    db.close();
    epic.ext.availability = { mode: 'national' };
    const db2 = runOnRealDb(project, BUILDING_TABLES);
    expect(rows(db2, "SELECT MaxGlobalInstances, MaxPlayerInstances FROM BuildingClasses WHERE Type = 'BUILDINGCLASS_EPIC_TWO'")[0]).toEqual({ MaxGlobalInstances: -1, MaxPlayerInstances: 1 });
    db2.close();
  });

  it('world wonder mode caps the class at one, cannot be bought and survives conquest; the default wonder clones a real wonder', () => {
    const project = newProject('T', 'A');
    const w = newWonder('Big One');
    const fromLibrary = newBuilding('Reading Room');
    fromLibrary.ext.availability = { mode: 'wonder' };
    project.components.push(w, fromLibrary);
    expect(w.row.new).toBe('BUILDING_STONEHENGE');
    const db = runOnRealDb(project, BUILDING_TABLES);
    for (const type of ['BUILDING_BIG_ONE', 'BUILDING_READING_ROOM']) {
      const [r] = rows(db, `SELECT b.HurryCostModifier, b.ConquestProb, c.MaxGlobalInstances, c.MaxPlayerInstances FROM Buildings b JOIN BuildingClasses c ON c.Type = b.BuildingClass WHERE b.Type = '${type}'`);
      expect(r, type).toEqual({ HurryCostModifier: -1, ConquestProb: 100, MaxGlobalInstances: 1, MaxPlayerInstances: -1 });
    }
    db.close();
  });

  it('a yield set to 0 removes the cloned row (flat, keyed and sea-plot)', () => {
    const project = newProject('T', 'A');
    const b = newBuilding('Quiet Library');
    b.row = { ...b.row, new: 'BUILDING_MONUMENT' };
    b.lists = { ...b.lists, Building_YieldChanges: yieldEdit({ YIELD_CULTURE: 0 }) };
    const h = newBuilding('Dry Harbor');
    h.row = { ...h.row, new: 'BUILDING_LIGHTHOUSE' };
    h.lists = { ...h.lists, Building_SeaPlotYieldChanges: yieldEdit({ YIELD_FOOD: 0 }) };
    const m = newBuilding('Cheap Mint');
    m.row = { ...m.row, new: 'BUILDING_MINT' };
    m.lists = { ...m.lists, Building_ResourceYieldChanges: keyedYieldEdit('ResourceType', 'resourceType', [{ resourceType: 'RESOURCE_GOLD', yieldType: 'YIELD_GOLD', amount: 0 }]) };
    project.components.push(b, h, m);
    expect(rows(realDb(/^Building_YieldChanges$/), "SELECT 1 FROM Building_YieldChanges WHERE BuildingType = 'BUILDING_MONUMENT' AND YieldType = 'YIELD_CULTURE'")).toHaveLength(1);
    const db = runOnRealDb(project, BUILDING_TABLES);
    expect(rows(db, "SELECT 1 FROM Building_YieldChanges WHERE BuildingType = 'BUILDING_QUIET_LIBRARY' AND YieldType = 'YIELD_CULTURE'")).toHaveLength(0);
    expect(rows(db, "SELECT 1 FROM Building_SeaPlotYieldChanges WHERE BuildingType = 'BUILDING_DRY_HARBOR' AND YieldType = 'YIELD_FOOD'")).toHaveLength(0);
    expect(countWhere(db, 'Building_SeaPlotYieldChanges', 'BuildingType', 'BUILDING_LIGHTHOUSE')).toBe(1);
    expect(rows(db, "SELECT 1 FROM Building_ResourceYieldChanges WHERE BuildingType = 'BUILDING_CHEAP_MINT' AND ResourceType = 'RESOURCE_GOLD'")).toHaveLength(0);
    db.close();
  });

  it('placement is tri-state: a requirement the source had can be cleared, another required, the rest kept', () => {
    const project = newProject('T', 'A');
    const b = newBuilding('Inland Port');
    b.row = { ...b.row, new: 'BUILDING_HARBOR' };
    b.columns = { ...b.columns, Water: 0, River: 1 };
    project.components.push(b);
    const db = runOnRealDb(project, BUILDING_TABLES);
    const [r] = rows(db, "SELECT Water, River, FreshWater FROM Buildings WHERE Type = 'BUILDING_INLAND_PORT'");
    const [src] = rows(db, "SELECT FreshWater FROM Buildings WHERE Type = 'BUILDING_HARBOR'");
    expect(r).toEqual({ Water: 0, River: 1, FreshWater: src!.FreshWater });
    expect(validateProject(project).filter((i) => i.severity === 'error')).toEqual([]);
    db.close();
  });

  it("a prerequisite or free building that is the project’s own resolves its class whatever the file order", () => {
    const project = newProject('T', 'A');
    const later = newBuilding('Drill Hall'); // generated after the one that needs it
    later.row = { ...later.row, new: 'BUILDING_BARRACKS' };
    const needs = newBuilding('War College');
    needs.row = { ...needs.row, new: 'BUILDING_ARMORY' };
    needs.lists = { Building_ClassesNeededInCity: neededEdit(['BUILDINGCLASS_DRILL_HALL']) };
    needs.columns = { ...needs.columns, FreeBuilding: 'BUILDINGCLASS_DRILL_HALL' };
    project.components.push(needs, later);
    const db = runOnRealDb(project, BUILDING_TABLES);
    expect(rows(db, "SELECT BuildingClassType FROM Building_ClassesNeededInCity WHERE BuildingType = 'BUILDING_WAR_COLLEGE'")).toContainEqual({
      BuildingClassType: 'BUILDINGCLASS_DRILL_HALL',
    });
    expect(rows(db, "SELECT FreeBuilding FROM Buildings WHERE Type = 'BUILDING_WAR_COLLEGE'")).toEqual([{ FreeBuilding: 'BUILDINGCLASS_DRILL_HALL' }]);
    db.close();
  });
});

describe('unit clone', () => {
  it('copies sounds and every Unit_* table but Unit_UniqueNames', () => {
    const project = newProject('T', 'A');
    const u = newUnit('Blade');
    u.row = { ...u.row, new: 'UNIT_SWORDSMAN' };
    const gp = newUnit('Thinker');
    gp.row = { ...gp.row, new: 'UNIT_SCIENTIST' };
    project.components.push(u, gp);
    const db = runOnRealDb(project, UNIT_TABLES);
    expect(rows(db, "SELECT SelectionSound FROM UnitGameplay2DScripts WHERE UnitType = 'UNIT_BLADE'")).toEqual(
      rows(db, "SELECT SelectionSound FROM UnitGameplay2DScripts WHERE UnitType = 'UNIT_SWORDSMAN'")
    );
    const tables = [...exportTables(/^Unit_/).filter((t) => t !== 'Unit_UniqueNames'), 'UnitGameplay2DScripts'];
    expect(childRowDifferences(db, tables, 'UnitType', 'UNIT_SWORDSMAN', 'UNIT_BLADE')).toEqual([]);
    expect(childRowDifferences(db, tables, 'UnitType', 'UNIT_SCIENTIST', 'UNIT_THINKER')).toEqual([]);
    expect(countWhere(db, 'Unit_UniqueNames', 'UnitType', 'UNIT_THINKER')).toBe(0);
    db.close();
  });

  it("a new class copies the source class's instance limits (a spaceship part stays one per player)", () => {
    const project = newProject('T', 'A');
    const u = newUnit('Pod');
    u.row = { ...u.row, new: 'UNIT_SS_COCKPIT' };
    project.components.push(u);
    const db = runOnRealDb(project, UNIT_TABLES);
    expect(rows(db, "SELECT MaxPlayerInstances, DefaultUnit FROM UnitClasses WHERE Type = 'UNITCLASS_POD'")).toEqual([{ MaxPlayerInstances: 1, DefaultUnit: 'UNIT_POD' }]);
    db.close();
  });

  it('a free promotion the source already has is written once; a kill yield of 0 removes the cloned one', () => {
    const project = newProject('T', 'A');
    const u = newUnit('Ranger');
    u.row = { ...u.row, new: 'UNIT_SCOUT' };
    const [first] = rows(realDb(/^Unit_FreePromotions$/), "SELECT PromotionType FROM Unit_FreePromotions WHERE UnitType = 'UNIT_SCOUT'");
    u.lists = { ...u.lists, Unit_FreePromotions: pickEdit('PromotionType', [first!.PromotionType as string]) };
    const k = newUnit('Calm Warrior');
    const [killer] = rows(realDb(/^Unit_YieldFromKills$/), 'SELECT UnitType, YieldType FROM Unit_YieldFromKills');
    k.row = { ...k.row, new: killer!.UnitType as string };
    k.lists = { ...k.lists, Unit_YieldFromKills: yieldEdit({ [killer!.YieldType as string]: 0 }) };
    project.components.push(u, k);
    const db = runOnRealDb(project, UNIT_TABLES);
    expect(rows(db, `SELECT COUNT(*) AS n FROM Unit_FreePromotions WHERE UnitType = 'UNIT_RANGER' AND PromotionType = '${first!.PromotionType}'`)).toEqual([{ n: 1 }]);
    expect(countWhere(db, 'Unit_YieldFromKills', 'UnitType', 'UNIT_CALM_WARRIOR')).toBe(0);
    db.close();
  });
});

describe('resource, improvement and era', () => {
  it('a class change sets ResourceUsage and happiness; the clone keeps its improvement yields', () => {
    const project = newProject('T', 'A');
    const lux = newResource('Gemfruit');
    lux.row = { ...lux.row, new: 'RESOURCE_BANANA' }; // a bonus resource
    lux.columns = { ...lux.columns, ResourceClassType: 'RESOURCECLASS_LUXURY' };
    const bonus = newResource('Plain Silk');
    bonus.row = { ...bonus.row, new: 'RESOURCE_SILK' };
    bonus.columns = { ...bonus.columns, ResourceClassType: 'RESOURCECLASS_BONUS' };
    bonus.lists = { Resource_YieldChanges: yieldEdit({ YIELD_GOLD: 0 }) };
    project.components.push(lux, bonus);
    const db = runOnRealDb(project, /^(Resources|Resource_.*|Improvement_ResourceType.*)$/);
    expect(rows(db, "SELECT ResourceUsage, Happiness FROM Resources WHERE Type = 'RESOURCE_GEMFRUIT'")).toEqual([{ ResourceUsage: 2, Happiness: 4 }]);
    expect(rows(db, "SELECT ResourceUsage, Happiness FROM Resources WHERE Type = 'RESOURCE_PLAIN_SILK'")).toEqual([{ ResourceUsage: 0, Happiness: 0 }]);
    expect(childRowDifferences(db, ['Improvement_ResourceType_Yields'], 'ResourceType', 'RESOURCE_BANANA', 'RESOURCE_GEMFRUIT')).toEqual([]);
    expect(countWhere(db, 'Improvement_ResourceType_Yields', 'ResourceType', 'RESOURCE_GEMFRUIT')).toBe(2);
    expect(rows(db, "SELECT 1 FROM Resource_YieldChanges WHERE ResourceType = 'RESOURCE_PLAIN_SILK' AND YieldType = 'YIELD_GOLD'")).toHaveLength(0);
    db.close();
  });

  it('an improvement writes features, worked resources, hills and the cleared-feature rows; a water build is instant and spends the boat', () => {
    const project = newProject('T', 'A');
    const land = newImprovement('Sawpit');
    land.row = { ...land.row, new: 'IMPROVEMENT_FARM' };
    land.lists = { ...land.lists, Improvement_ValidTerrains: pickEdit('TerrainType', ['TERRAIN_GRASS']) };
    land.ext.builderUnits = ['UNIT_WORKER'];
    land.lists = { ...land.lists, Improvement_ValidFeatures: pickEdit('FeatureType', ['FEATURE_FOREST']) };
    land.ext.resourceTypes = ['RESOURCE_DEER'];
    land.columns = { ...land.columns, HillsMakesValid: 1 };
    const sea = newImprovement('Kelp');
    sea.row = { ...sea.row, new: 'IMPROVEMENT_FISHING_BOATS' };
    sea.lists = { ...sea.lists, Improvement_ValidTerrains: pickEdit('TerrainType', ['TERRAIN_COAST']) };
    sea.ext.builderUnits = ['UNIT_WORKBOAT'];
    project.components.push(land, sea);
    expect(validateProject(project).filter((i) => i.severity === 'error')).toEqual([]);
    const db = runOnRealDb(project, /^(Improvements|Improvement_.*|Builds|BuildFeatures|Unit_Builds)$/);
    expect(rows(db, "SELECT FeatureType FROM Improvement_ValidFeatures WHERE ImprovementType = 'IMPROVEMENT_SAWPIT'")).toEqual([{ FeatureType: 'FEATURE_FOREST' }]);
    expect(rows(db, "SELECT ResourceType, ResourceMakesValid, ResourceTrade FROM Improvement_ResourceTypes WHERE ImprovementType = 'IMPROVEMENT_SAWPIT'")).toEqual([
      { ResourceType: 'RESOURCE_DEER', ResourceMakesValid: 1, ResourceTrade: 1 },
    ]);
    expect(rows(db, "SELECT HillsMakesValid FROM Improvements WHERE Type = 'IMPROVEMENT_SAWPIT'")).toEqual([{ HillsMakesValid: 1 }]);
    // Jungle and marsh are cleared as a farm clears them; the forest it sits in is not.
    expect(rows(db, "SELECT FeatureType, Remove FROM BuildFeatures WHERE BuildType = 'BUILD_SAWPIT' ORDER BY FeatureType")).toEqual([
      { FeatureType: 'FEATURE_JUNGLE', Remove: 1 },
      { FeatureType: 'FEATURE_MARSH', Remove: 1 },
    ]);
    // Written as BUILD_FISHING_BOATS is: Time empty (NULL), Kill 1, Water 1.
    expect(rows(db, "SELECT Time, Kill, Water FROM Builds WHERE Type = 'BUILD_KELP'")).toEqual([{ Time: null, Kill: 1, Water: 1 }]);
    db.close();
  });

  it('an era writes a research percent of 100, copies its music and voice-over, and gets its own text', () => {
    const project = newProject('T', 'A');
    const e = newEra('Dawn');
    e.row = { ...e.row, new: 'ERA_CLASSICAL' };
    e.columns = { ...e.columns, ResearchPercent: 100 };
    project.components.push(e);
    const db = runOnRealDb(project, /^(Eras|Era_.*)$/);
    const [era] = rows(db, "SELECT ResearchPercent, ShortDescription, Strategy FROM Eras WHERE Type = 'ERA_DAWN'");
    expect(era).toEqual({ ResearchPercent: 100, ShortDescription: 'TXT_KEY_ERA_DAWN_SHORT', Strategy: 'TXT_KEY_ERA_DAWN_STRATEGY' });
    expect(childRowDifferences(db, ['Era_Soundtracks', 'Era_NewEraVOs', 'Era_CitySoundscapes'], 'EraType', 'ERA_CLASSICAL', 'ERA_DAWN')).toEqual([]);
    expect(countWhere(db, 'Era_Soundtracks', 'EraType', 'ERA_DAWN')).toBeGreaterThan(0);
    db.close();
  });
});

describe('civilization, cloned rows and tweaks', () => {
  it('names the civ the base way round, pages the leader pedia and writes every flavour', () => {
    const project = newProject('T', 'A');
    const civ = newCivilization('Atlantis');
    civ.texts = withText(civ.texts, 'Description', 'The Atlantean Empire');
    civ.lists = { ...civ.lists, Leader_Flavors: flavourEdit({ FLAVOR_NAVAL: 9 }) };
    project.components.push(civ);
    const mod = generateMod(project);
    const xml = mod.files.find((f) => f.path === 'XML/Civ_Atlantis.xml')!.content as string;
    const text = mod.files.find((f) => f.path === 'XML/GameText.xml')!.content as string;
    expect(text).toMatch(/Tag="TXT_KEY_CIVILIZATION_ATLANTIS_DESC">\s*<Text>The Atlantean Empire</);
    expect(text).toMatch(/Tag="TXT_KEY_CIVILIZATION_ATLANTIS_SHORT_DESC">\s*<Text>Atlantis</);
    const leaderTag = xml.match(/<CivilopediaTag>(TXT_KEY_CIVILOPEDIA_LEADERS_[A-Z0-9_]+)<\/CivilopediaTag>/)?.[1];
    expect(leaderTag).toBeTruthy();
    expect(text).toContain(`${leaderTag}_TEXT_1`);
    const flavours = [...xml.matchAll(/<FlavorType>(\w+)<\/FlavorType>\s*<Flavor>(\d+)<\/Flavor>/g)];
    expect(flavours).toHaveLength(38);
    expect(flavours.find((m) => m[1] === 'FLAVOR_NAVAL')![2]).toBe('9');
    expect(flavours.find((m) => m[1] === 'FLAVOR_GOLD')![2]).toBe('5');
  });

  it("a trait's free unit that is the project’s own resolves to its class", () => {
    const project = newProject('T', 'A');
    const civ = newCivilization('Atlantis');
    const u = newUnit('Myrmidon');
    civ.ext.ability.columns = { ...civ.ext.ability.columns, FreeUnit: 'UNITCLASS_MYRMIDON' };
    project.components.push(civ, u);
    const art = generateMod(project).files.find((f) => f.path === 'SQL/Civ_Atlantis_Art.sql')!.content as string;
    expect(art).toContain("FreeUnit = 'UNITCLASS_MYRMIDON'");
  });

  it('a policy with its own icon uses it once adopted too; its Strategy text is its own', () => {
    const project = newProject('T', 'A');
    project.assets.push({ id: 'a1', fileName: 'a1.png', originalName: 'a1.png', width: 256, height: 256 } as never);
    const p = newPolicy('Thalassocracy');
    p.row = { ...p.row, new: 'POLICY_LIBERTY' };
    p.assets = withAsset(p.assets, 'icon', 'a1');
    project.components.push(p);
    const sql = generateMod(project).files.find((f) => f.path.startsWith('SQL/Policy_'))!.content as string;
    expect(sql).toContain("IconAtlasAchieved = 'ATLAS_POLICY_THALASSOCRACY'");
    expect(sql).toContain("Strategy = 'TXT_KEY_POLICY_THALASSOCRACY_STRATEGY'");
  });

  it("a tweak rename's text key carries the project prefix", () => {
    const project = newProject('T', 'A');
    project.properties.typePrefix = 'ART';
    const tw = newTweak('Rename warrior');
    tw.area = 'unit';
    tw.row = { existing: 'UNIT_WARRIOR' };
    tw.texts = withChangeName(tw, 'Brave');
    project.components.push(tw);
    const sql = generatedSql(project);
    // The prefix first; the change's own name keeps two changes to one row apart.
    expect(sql).toContain("Description = 'TXT_KEY_ART_UNIT_WARRIOR_RENAME_WARRIOR_5CAM_NAME'");
  });

  it("a tweak's removed yield (a 0 in its yield boxes) deletes the base row instead of writing a 0 row", () => {
    const project = newProject('T', 'A');
    const tw = newTweak('No library culture');
    tw.area = 'building';
    tw.row = { existing: 'BUILDING_LIBRARY' };
    tw.lists = {
      Building_YieldChanges: { removed: [{ YieldType: 'YIELD_SCIENCE' }] },
      Building_ResourceYieldChanges: { removed: [{ ResourceType: 'RESOURCE_GOLD', YieldType: 'YIELD_GOLD' }] },
    };
    project.components.push(tw);
    const sql = generatedSql(project);
    expect(sql).not.toMatch(/VALUES \('BUILDING_LIBRARY', 'YIELD_SCIENCE', 0\)/);
    expect(sql).toContain("DELETE FROM Building_YieldChanges WHERE BuildingType = 'BUILDING_LIBRARY' AND YieldType = 'YIELD_SCIENCE';");
    expect(sql).toContain("DELETE FROM Building_ResourceYieldChanges WHERE BuildingType = 'BUILDING_LIBRARY' AND ResourceType = 'RESOURCE_GOLD' AND YieldType = 'YIELD_GOLD';");
  });
});
