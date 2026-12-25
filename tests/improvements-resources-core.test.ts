/**
 * Improvements and resources, core half: the facts in
 * src/core/schema/improvementData.ts and the "no base improvement uses it"
 * hints are the CSVs'; how an improvement is built, its extra yields, its
 * fresh-water and rarely used rows, whose land, and a resource's placement,
 * amount and connecting improvement are written the way the base rows are,
 * proved on the real all-DLC export (tests/support/civ5dbReal.ts).
 */

import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { newImprovement, newProject, newResource, newUnit } from '../src/core/factory';
import { generateMod } from '../src/core/generate';
import { validateProject } from '../src/core/validate';
import { improvementBuildStyle, improvementPrefill, isGreatPersonBuilder, isInstantBuilder, whoseLandOf, WHOSE_LAND_COLUMNS } from '../src/core/schema/improvementData';
import { UNUSED_COLUMNS } from '../src/core/schema/tableFields/improvements';
import { RESOURCE_CLASS_OPTIONS } from '../src/core/schema/catalog';
import { parseCsv } from '../src/core/vendor/modules/csv';
import { rows, runOnRealDb } from './support/civ5dbReal';
import { pickEdit, yieldEdit } from './support/lists';

const DIR = join(__dirname, '../docs/reference/civ5db');
function csv(table: string): Record<string, string>[] {
  const [head = [], ...body] = parseCsv(readFileSync(join(DIR, `${table}.csv`), 'utf8'));
  return body.filter((r) => r.length > 1).map((r) => Object.fromEntries(head.map((h, i) => [h, r[i] ?? ''])));
}

const IMP_TABLES = /^(Improvements|Improvement_.*|Builds|BuildFeatures|Unit_Builds)$/;
const RES_TABLES = /^(Resources|Resource_.*|Improvement_ResourceType.*)$/;

describe('improvement facts are the CSVs’', () => {
  it('the prefill gives exactly the base terrains, features and yields (read from the generated base data)', () => {
    const want: Record<string, { terrains: string[]; features: string[]; yields: Record<string, number> }> = {};
    const of = (t: string) => (want[t] ??= { terrains: [], features: [], yields: {} });
    for (const r of csv('Improvement_ValidTerrains')) of(r.ImprovementType!).terrains.push(r.TerrainType!);
    for (const r of csv('Improvement_ValidFeatures')) of(r.ImprovementType!).features.push(r.FeatureType!);
    for (const r of csv('Improvement_Yields')) of(r.ImprovementType!).yields[r.YieldType!] = Number(r.Yield);
    expect(Object.keys(want).length).toBeGreaterThan(15);
    for (const imp of csv('Improvements').map((r) => r.Type!)) {
      const p = improvementPrefill(imp)!;
      const w = want[imp] ?? { terrains: [], features: [], yields: {} };
      // "Also on hills" stands for the hills row.
      expect({ terrains: [...p.terrains, ...(p.onHills ? ['TERRAIN_HILL'] : [])].sort(), features: p.features, yields: p.yields }, imp).toEqual({
        terrains: [...w.terrains].sort(),
        features: w.features,
        yields: w.yields,
      });
    }
  });

  it('the columns a hint calls unused are 0, -1 or blank on every base improvement', () => {
    const bad = csv('Improvements').flatMap((r) => UNUSED_COLUMNS.filter((c) => !['', '0', '-1'].includes(r[c] ?? '')).map((c) => `${r.Type}.${c} = ${r[c]}`));
    expect(bad).toEqual([]);
  });

  it('a base build is written the instant way (Time empty, Kill 1) exactly when its builders build that way', () => {
    const builders = new Map<string, string[]>();
    for (const r of csv('Unit_Builds')) builders.set(r.BuildType!, [...(builders.get(r.BuildType!) ?? []), r.UnitType!]);
    for (const b of csv('Builds').filter((x) => x.ImprovementType)) {
      const units = builders.get(b.Type!) ?? [];
      if (b.Kill === '1') {
        expect(b.Time, b.Type).toBe('');
        // The Archaeologist also builds the Archaeological Dig over 6 turns, so it never decides alone.
        for (const u of units) expect(isInstantBuilder(u), `${b.Type} ${u}`).toBe(u !== 'UNIT_ARCHAEOLOGIST');
      } else if (b.Time !== '') {
        for (const u of units) expect(isInstantBuilder(u), `${b.Type} ${u}`).toBe(false);
      }
    }
  });

  it('CreatedByGreatPerson is set on exactly the base improvements a Great Person builds', () => {
    const builds = csv('Builds');
    const byImp = new Map<string, string[]>();
    for (const r of csv('Unit_Builds')) {
      const imp = builds.find((b) => b.Type === r.BuildType)?.ImprovementType;
      if (imp) byImp.set(imp, [...(byImp.get(imp) ?? []), r.UnitType!]);
    }
    for (const r of csv('Improvements')) {
      const gp = (byImp.get(r.Type!) ?? []).some((u) => isGreatPersonBuilder(u));
      expect(r.CreatedByGreatPerson === '1', r.Type).toBe(gp);
    }
  });

  it('no base improvement has two ownership rules', () => {
    for (const r of csv('Improvements')) expect(whoseLandOf((c) => r[c]), r.Type).toBeDefined();
  });

  it('pre-fills from the Farm and the Mine as the base rows are', () => {
    const farm = improvementPrefill('IMPROVEMENT_FARM')!;
    expect(farm.terrains).toEqual(['TERRAIN_GRASS', 'TERRAIN_PLAINS', 'TERRAIN_DESERT']);
    expect(farm.yields).toEqual({ YIELD_FOOD: 1 });
    expect(farm.resources).toEqual(['RESOURCE_WHEAT']);
    const mine = improvementPrefill('IMPROVEMENT_MINE')!;
    expect(mine.terrains).toEqual([]);
    expect(mine.onHills).toBe(true);
    expect(mine.resources).toContain('RESOURCE_IRON');
    expect(improvementPrefill('IMPROVEMENT_NOPE')?.terrains).toEqual([]);
    expect(improvementPrefill(null)).toBeUndefined();
  });

  it('a new improvement starts on the Farm’s terrains', () => {
    expect(newImprovement().lists?.Improvement_ValidTerrains).toEqual({ added: ['TERRAIN_GRASS', 'TERRAIN_PLAINS', 'TERRAIN_DESERT'].map((t) => ({ TerrainType: t })) });
  });

  it('names each kind of resource with what it does', () => {
    expect(RESOURCE_CLASS_OPTIONS.map((o) => o.label)).toEqual([
      'Bonus: extra yields only (Wheat)',
      'Luxury: makes your empire happy (Silk)',
      'Strategic, early: needed for some units (Iron, Horses)',
      'Strategic, late: needed for later units and buildings (Coal, Oil)',
    ]);
  });
});

describe('how an improvement is built (by a Great Person, a Work Boat or a Worker)', () => {
  it('picks the style from the builders, a choice, or the sea', () => {
    const imp = newImprovement('Lab');
    expect(improvementBuildStyle(imp)).toBe('worker');
    imp.ext.builderUnits = ['UNIT_SCIENTIST'];
    expect(improvementBuildStyle(imp)).toBe('instant');
    imp.ext.builderUnits = ['UNIT_SCIENTIST', 'UNIT_WORKER'];
    expect(improvementBuildStyle(imp)).toBe('worker');
    imp.ext.buildStyle = 'instant';
    expect(improvementBuildStyle(imp)).toBe('instant');
    imp.ext.builderUnits = ['UNIT_SCIENTIST'];
    imp.ext.buildStyle = 'worker';
    expect(improvementBuildStyle(imp)).toBe('worker');
    imp.lists = { ...imp.lists, Improvement_ValidTerrains: pickEdit('TerrainType', ['TERRAIN_COAST']) };
    expect(improvementBuildStyle(imp)).toBe('instant');
  });

  it('a Great Scientist’s improvement is written as the Academy: no Time, Kill 1, CreatedByGreatPerson 1', () => {
    const project = newProject('T', 'A');
    const lab = newImprovement('Field Lab');
    lab.ext.builderUnits = ['UNIT_SCIENTIST'];
    lab.lists = { ...lab.lists, Improvement_Yields: yieldEdit({ YIELD_SCIENCE: 3 }) };
    // A Worker improvement based on the Academy loses the Great Person mark.
    const yard = newImprovement('Yard');
    yard.row = { ...yard.row, new: 'IMPROVEMENT_ACADEMY' };
    // A mod unit based on the Great Engineer builds the instant way too.
    const maker = newUnit('Master Builder');
    maker.row = { ...maker.row, new: 'UNIT_ENGINEER' };
    const forge = newImprovement('Forge Site');
    forge.ext.builderUnits = ['UNIT_MASTER_BUILDER'];
    // Chosen against the builders: a Great Merchant that takes turns.
    const slow = newImprovement('Slow Stall');
    slow.ext.builderUnits = ['UNIT_MERCHANT'];
    slow.ext.buildStyle = 'worker';
    project.components.push(lab, yard, maker, forge, slow);
    expect(validateProject(project).filter((i) => i.severity === 'error')).toEqual([]);
    const db = runOnRealDb(project, /^(Improvements|Improvement_.*|Builds|BuildFeatures|Unit_Builds|Units|UnitClasses|Unit_.*|UnitGameplay2DScripts)$/);
    // Water is left out of a land build, so it takes the column's default (0 in the game; NULL in this test database).
    const build = (t: string) => rows(db, `SELECT Time, Kill FROM Builds WHERE Type = '${t}'`)[0];
    const gp = (t: string) => rows(db, `SELECT CreatedByGreatPerson AS gp FROM Improvements WHERE Type = '${t}'`)[0]!.gp;
    // The same row as BUILD_ACADEMY.
    expect(build('BUILD_FIELD_LAB')).toEqual(rows(db, "SELECT Time, Kill FROM Builds WHERE Type = 'BUILD_ACADEMY'")[0]);
    expect(build('BUILD_FIELD_LAB')).toEqual({ Time: null, Kill: 1 });
    expect(gp('IMPROVEMENT_FIELD_LAB')).toBe(1);
    expect(build('BUILD_YARD')).toEqual({ Time: 700, Kill: null });
    expect(gp('IMPROVEMENT_YARD')).toBe(0);
    expect(build('BUILD_FORGE_SITE')).toEqual({ Time: null, Kill: 1 });
    expect(gp('IMPROVEMENT_FORGE_SITE')).toBe(1);
    expect(build('BUILD_SLOW_STALL')).toEqual({ Time: 700, Kill: null });
    db.close();
  });

  it('says how it is built in the preview, and warns about a build time it will not use', () => {
    const project = newProject('T', 'A');
    const lab = newImprovement('Field Lab');
    lab.ext.builderUnits = ['UNIT_SCIENTIST'];
    lab.ext.buildTime = 500;
    project.components.push(lab);
    const mod = generateMod(project);
    const sql = mod.files.find((f) => f.path.includes('Improvement_'))!.content as string;
    expect(sql).toContain("INSERT INTO Builds (Type, Description, ImprovementType, EntityEvent, ShowInPedia, ShowInTechTree, Kill)");
    const lines = mod.explain.find((e) => e.title === 'Improvement: Field Lab')!.details;
    expect(lines.some((l) => /Made at once, the way an Academy is: the unit that makes it is used up, as with a Great Person/.test(l))).toBe(true);
    expect(validateProject(project).filter((i) => i.field === 'ext.buildTime').map((i) => i.severity)).toEqual(['warning']);
  });
});

describe('improvement rows and whose land', () => {
  it('writes extra yields on a resource, fresh-water, mountain, era and built-over rows, and the ownership columns', () => {
    const project = newProject('T', 'A');
    const imp = newImprovement('Terrace');
    imp.ext.resourceYields = [{ resourceType: 'RESOURCE_WHEAT', yieldType: 'YIELD_GOLD', amount: 2 }];
    imp.lists = {
      ...imp.lists,
      Improvement_TechFreshWaterYieldChanges: { added: [{ TechType: 'TECH_CIVIL_SERVICE', YieldType: 'YIELD_FOOD', Yield: 1 }] },
      Improvement_TechNoFreshWaterYieldChanges: { added: [{ TechType: 'TECH_FERTILIZER', YieldType: 'YIELD_FOOD', Yield: 1 }] },
      Improvement_AdjacentMountainYieldChanges: { added: [{ YieldType: 'YIELD_FOOD', Yield: 1 }] },
      Improvement_YieldPerEra: { added: [{ YieldType: 'YIELD_CULTURE', Yield: 1 }] },
      Improvement_ValidImprovements: { added: [{ PrereqImprovement: 'IMPROVEMENT_ARCHAEOLOGICAL_DIG' }] },
    };
    imp.columns = { ...imp.columns, InAdjacentFriendly: 1, OutsideBorders: 0, OnlyCityStateTerritory: 0, IgnoreOwnership: 0 };
    project.components.push(imp);
    // It copies the Terrace Farm's rows on purpose (the rows to write), so the look-alike warning names it; its build-over list has no switch on, which is said too.
    const issues = validateProject(project).filter((i) => i.componentId === imp.id);
    expect(issues.map((i) => i.message)).toEqual([expect.stringMatching(/Archaeological Dig.*is not Yes/), expect.stringMatching(/^“Terrace”: Next to mountains: the improvement is close to Inca’s Terrace Farm/)]);
    const db = runOnRealDb(project, IMP_TABLES);
    const t = 'IMPROVEMENT_TERRACE';
    expect(rows(db, `SELECT ResourceType, YieldType, Yield FROM Improvement_ResourceType_Yields WHERE ImprovementType = '${t}'`)).toEqual([
      { ResourceType: 'RESOURCE_WHEAT', YieldType: 'YIELD_GOLD', Yield: 2 },
    ]);
    expect(rows(db, `SELECT TechType, Yield FROM Improvement_TechFreshWaterYieldChanges WHERE ImprovementType = '${t}'`)).toEqual([{ TechType: 'TECH_CIVIL_SERVICE', Yield: 1 }]);
    expect(rows(db, `SELECT TechType FROM Improvement_TechNoFreshWaterYieldChanges WHERE ImprovementType = '${t}'`)).toEqual([{ TechType: 'TECH_FERTILIZER' }]);
    expect(rows(db, `SELECT Yield FROM Improvement_AdjacentMountainYieldChanges WHERE ImprovementType = '${t}'`)).toEqual([{ Yield: 1 }]);
    expect(rows(db, `SELECT YieldType FROM Improvement_YieldPerEra WHERE ImprovementType = '${t}'`)).toEqual([{ YieldType: 'YIELD_CULTURE' }]);
    expect(rows(db, `SELECT PrereqImprovement FROM Improvement_ValidImprovements WHERE ImprovementType = '${t}'`)).toEqual([{ PrereqImprovement: 'IMPROVEMENT_ARCHAEOLOGICAL_DIG' }]);
    const own = rows(db, `SELECT ${WHOSE_LAND_COLUMNS.join(', ')} FROM Improvements WHERE Type = '${t}'`)[0];
    expect(own).toEqual(rows(db, `SELECT ${WHOSE_LAND_COLUMNS.join(', ')} FROM Improvements WHERE Type = 'IMPROVEMENT_CITADEL'`)[0]);
    db.close();
  });

  it('"Also on hills" alone places a Mine copy as the Mine is placed, with no warning; features or resources alone place it too', () => {
    const project = newProject('T', 'A');
    const mine = newImprovement('Deep Mine');
    mine.row = { ...mine.row, new: 'IMPROVEMENT_MINE' };
    mine.lists = { ...mine.lists, Improvement_ValidTerrains: pickEdit('TerrainType', []) };
    mine.columns = { ...mine.columns, HillsMakesValid: 1 };
    const mill = newImprovement('Saw Mill');
    mill.row = { ...mill.row, new: 'IMPROVEMENT_LUMBERMILL' };
    mill.lists = { ...mill.lists, Improvement_ValidTerrains: pickEdit('TerrainType', []) };
    mill.lists = { ...mill.lists, Improvement_ValidFeatures: pickEdit('FeatureType', ['FEATURE_FOREST']) };
    const bare = newImprovement('Nowhere');
    bare.lists = { ...bare.lists, Improvement_ValidTerrains: pickEdit('TerrainType', []) };
    project.components.push(mine, mill, bare);
    const issues = validateProject(project).filter((i) => /nowhere to build it/.test(i.message));
    expect(issues.map((i) => i.componentId)).toEqual([bare.id]);
    const db = runOnRealDb(project, IMP_TABLES);
    // The data the Mine has: the hills row and HillsMakesValid.
    const placement = (t: string) => ({
      terrains: rows(db, `SELECT TerrainType FROM Improvement_ValidTerrains WHERE ImprovementType = '${t}'`),
      hills: rows(db, `SELECT HillsMakesValid FROM Improvements WHERE Type = '${t}'`),
    });
    expect(placement('IMPROVEMENT_DEEP_MINE')).toEqual(placement('IMPROVEMENT_MINE'));
    db.close();
  });

  it('warns about two ownership rules, an unknown resource yield and a sea build chosen as a worker build', () => {
    const project = newProject('T', 'A');
    const imp = newImprovement('Odd');
    imp.row = { ...imp.row, new: 'IMPROVEMENT_FORT' };
    imp.columns = { ...imp.columns, IgnoreOwnership: 1 };
    imp.ext.resourceYields = [{ resourceType: 'RESOURCE_NOPE', yieldType: 'YIELD_GOLD', amount: 1 }];
    const sea = newImprovement('Reef');
    sea.lists = { ...sea.lists, Improvement_ValidTerrains: pickEdit('TerrainType', ['TERRAIN_COAST']) };
    sea.ext.builderUnits = ['UNIT_WORKBOAT'];
    sea.ext.buildStyle = 'worker';
    project.components.push(imp, sea);
    const issues = validateProject(project);
    const of = (id: string, field: string) => issues.filter((i) => i.componentId === id && i.field === field).map((i) => i.severity);
    expect(of(imp.id, 'whoseLand')).toEqual(['warning']);
    expect(of(imp.id, 'ext.resourceYields')).toEqual(['error']);
    // The choice is not shown for a sea improvement: the warning goes to where it can be built.
    expect(of(sea.id, 'Improvement_ValidTerrains')).toEqual(['warning']);
  });
});

describe('resource placement, amount and connecting improvement', () => {
  it('removes and adds placement rows, replaces the amounts and the improvement that connects it', () => {
    const project = newProject('T', 'A');
    const res = newResource('Rye');
    res.row = { ...res.row, new: 'RESOURCE_WHEAT' };
    res.lists = {
      Resource_TerrainBooleans: { removed: [{ TerrainType: 'TERRAIN_PLAINS' }], added: [{ TerrainType: 'TERRAIN_TUNDRA' }] },
      Resource_FeatureBooleans: { removed: [{ FeatureType: 'FEATURE_FLOOD_PLAINS' }] },
      Resource_QuantityTypes: { added: [{ Quantity: 3 }] },
      Improvement_ResourceTypes: { removed: [{ ImprovementType: 'IMPROVEMENT_FARM' }], added: [{ ImprovementType: 'IMPROVEMENT_PASTURE', ResourceMakesValid: 1, ResourceTrade: 1 }] },
      Improvement_ResourceType_Yields: { added: [{ ImprovementType: 'IMPROVEMENT_PASTURE', YieldType: 'YIELD_FOOD', Yield: 1 }] },
    };
    project.components.push(res);
    expect(validateProject(project).filter((i) => i.componentId === res.id && i.severity === 'error')).toEqual([]);
    const db = runOnRealDb(project, RES_TABLES);
    const r = 'RESOURCE_RYE';
    expect(rows(db, `SELECT TerrainType FROM Resource_TerrainBooleans WHERE ResourceType = '${r}'`)).toEqual([{ TerrainType: 'TERRAIN_TUNDRA' }]);
    expect(rows(db, `SELECT FeatureType FROM Resource_FeatureBooleans WHERE ResourceType = '${r}'`)).toEqual([]);
    expect(rows(db, `SELECT Quantity FROM Resource_QuantityTypes WHERE ResourceType = '${r}'`)).toEqual([{ Quantity: 3 }]);
    expect(rows(db, `SELECT ImprovementType, ResourceMakesValid, ResourceTrade FROM Improvement_ResourceTypes WHERE ResourceType = '${r}'`)).toEqual([
      { ImprovementType: 'IMPROVEMENT_PASTURE', ResourceMakesValid: 1, ResourceTrade: 1 },
    ]);
    expect(rows(db, `SELECT ImprovementType, YieldType, Yield FROM Improvement_ResourceType_Yields WHERE ResourceType = '${r}'`)).toEqual([
      { ImprovementType: 'IMPROVEMENT_PASTURE', YieldType: 'YIELD_FOOD', Yield: 1 },
    ]);
    db.close();
  });

  it('warns about happiness on a resource that is not a luxury', () => {
    const project = newProject('T', 'A');
    const res = newResource('Rye');
    res.columns = { ...res.columns, Happiness: 2 };
    const lux = newResource('Saffron');
    lux.row = { ...lux.row, new: 'RESOURCE_SILK' };
    lux.columns = { ...lux.columns, Happiness: 5 };
    project.components.push(res, lux);
    const issues = validateProject(project);
    expect(issues.filter((i) => i.componentId === res.id && i.field === 'Happiness').map((i) => i.severity)).toEqual(['warning']);
    expect(issues.filter((i) => i.componentId === lux.id && i.field === 'Happiness')).toEqual([]);
  });
});
