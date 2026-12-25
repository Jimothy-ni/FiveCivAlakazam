/**
 * Every saved shape the app has written, through today's loader
 * (a change's typed add-ons became lists in project format
 * 7, a new item's typed lists in format 8).
 *
 * tests/fixtures/format-history/v<N>.5cam.json is a project as format N saved
 * it (v1 with no frozen names, v2-v3 with them, v4 on with the frozen prefix),
 * each with changes using every add-on a change had before format 7: values,
 * zeros (which removed the game's row), the same key twice, blank keys, a
 * count of 0, fields an older app never saved, a list edit of an add-on table
 * the generator ignored, and a chain of two changes to one unit.
 *
 * - v7 is a project as format 7 saved it, with new units, buildings,
 *   resources, technologies and improvements using every typed list they had
 *   (zeros, blank flavours, repeats of a key, their own edits of the same lists,
 *   names of this mod's items, missing fields the format-7 factory filled).
 * - v8 is a project as format 8 saved it, with new units, buildings, resources,
 *   eras, improvements, technologies and civilizations using every typed box
 * that became a column (zeros, blanks, nulls by hand, missing fields, a box and an
 *   extra setting of one column, this mod's items and a DLC building named, a
 *   building only given free, a leader's personality, an ability's free unit).
 * - v9 is a project as format 9 saved it, with every kind and every change
 *   area using every field that moved into the one item edit (texts by column,
 *   images by place, a change's new name, description and other texts, a
 *   civilization's leader, ability and city look, "no copied effects",
 *   who can build it, an improvement's build action, "Leads to").
 * - The database state its mod leaves on the real database is the state the
 *   app wrote before the migration (tests/baselines/format-history, written by
 *   the format-6 app for v1-v6, the format-7 app for v7, the format-8 app for
 *   v8 and the format-9 app for v9; UPDATE_BASELINES=1 rewrites, refused on CI).
 *   Changed on purpose since: a new civilization's two Colors rows are named _BACKGROUND and _ICON, once _PRIMARY and
 *   _SECONDARY (the colours and what uses them are the same). A blank full name is "Atlantis Empire", without
 *   "The"; a leader's article is written once; a change's atlas, sound and model names, music tags and every picture and
 *   sound file carry the mod's mark. A new civilization has the music tag of the one it looks like, once
 *   none, which was silence. A new civilization with no spy names has the stand-in “Agent”.
 *   v1 to v6 give a Scout with every civilization's Mint. City-states have none, and the game would probably crash
 *   (CvCity.cpp 5747-5752), so the app opens such a project and refuses to export it until the unit is another: the
 *   test below asks for that error, and compares the database with a Warrior in its place.
 * - Load → save → load gives the same project, in today's format, with no
 *   add-on left.
 * - A file from a newer app is refused, as before.
 */

import { describe, expect, it } from 'vitest';
import { existsSync, mkdirSync, readFileSync, readdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { DEV_FORMATS, FORMAT_7_TYPED_LISTS, FORMAT_8_TYPED_COLUMNS, loadProject } from '../src/core/migrate';
import { CURRENT_FORMAT_VERSION, isNew, isTweak, kindOf, type ModProject } from '../src/core/types';
import { projectDatabaseState } from './support/civ5dbState';
import { packageNeeds, validateProject } from '../src/core/validate';
import { renderModinfo } from '../src/core/modinfo';
import { requiredPackages } from '../src/core/schema/packages';
import { newCivilization, newImprovement, newPromotion, newUnit } from '../src/core/factory';
import { generateMod } from '../src/core/generate';
import { componentTypeName } from '../src/core/ids';
import { DB_UNIT_COMBATS } from '../src/core/schema/civ5db.generated';
import { freeTechSpot } from '../src/core/schema/tableFields/technologies';
import { itemView, viewContext, writtenTraitColumns } from '../src/core/itemView';
import { upgradedNotice } from '../src/renderer/src/state';
import type { CivilizationComponent } from '../src/core/types';
import { asFormat9 } from './support/format9';
import { everyChangeAreaProject, everyKindProject, greatWorksProject } from './support/coverageProjects';

const FIXTURES = join(__dirname, 'fixtures/format-history');
const BASELINES = join(__dirname, 'baselines/format-history');
const UPDATE = process.env.UPDATE_BASELINES === '1';
if (UPDATE && process.env.CI) throw new Error('UPDATE_BASELINES is refused under CI.');

const formatOf = (f: string) => Number(/^v(\d+)\./.exec(f)?.[1]);
const files = readdirSync(FIXTURES).filter((f) => f.endsWith('.5cam.json')).sort((a, b) => formatOf(a) - formatOf(b));
const read = (file: string): unknown => JSON.parse(readFileSync(join(FIXTURES, file), 'utf8'));

/** The add-on fields a change had up to format 6. */
const ADD_ONS = [
  'addFreePromotions',
  'addYieldFromKills',
  'yieldChanges',
  'addFreeUnits',
  'addResourceYieldChanges',
  'addTerrainYieldChanges',
  'addSeaPlotYieldChanges',
  'addSpecialistYieldChanges',
  'addLocalResourceOrs',
  'addRequiresBuildingsInCity',
];

/** The project with a Warrior where an old one gives a Scout with a building of every civilization. */
function withNoScoutForAll(project: ModProject): ModProject {
  for (const c of project.components) for (const row of c.lists?.Building_FreeUnits?.added ?? []) if (row.UnitType === 'UNIT_SCOUT') row.UnitType = 'UNIT_WARRIOR';
  return project;
}

describe('format history', () => {
  it('has a saved file for every format up to today’s (a development format, never released, has its own under dev/)', () => {
    expect(files.map((f) => Number(/^v(\d+)\./.exec(f)?.[1]))).toEqual(Array.from({ length: CURRENT_FORMAT_VERSION }, (_, i) => i + 1).filter((n) => !DEV_FORMATS.includes(n)));
  });

  for (const file of files) {
    describe(file, () => {
      it('leaves the database as the app that saved it did', () => {
        const state = `${JSON.stringify(projectDatabaseState(withNoScoutForAll(loadProject(read(file)))), null, 1)}\n`;
        const baseline = join(BASELINES, file.replace(/\.5cam\.json$/, '.json'));
        if (UPDATE) {
          mkdirSync(BASELINES, { recursive: true });
          writeFileSync(baseline, state);
          return;
        }
        expect(existsSync(baseline), `no baseline ${baseline}`).toBe(true);
        expect(JSON.parse(state).errors).toEqual([]);
        expect(state).toBe(readFileSync(baseline, 'utf8'));
      });

      it('loads, saves and loads again to the same project, in today’s format, with no add-on or typed list left', () => {
        const once = loadProject(read(file));
        const twice = loadProject(JSON.parse(JSON.stringify(once)) as unknown);
        expect(twice).toEqual(once);
        expect(once.formatVersion).toBe(CURRENT_FORMAT_VERSION);
        for (const c of once.components) for (const key of ADD_ONS) if (kindOf(c) === 'tweak') expect(Object.keys(c), `${c.name}.${key}`).not.toContain(key);
        for (const c of once.components) {
          for (const f of FORMAT_7_TYPED_LISTS.filter((x) => x.kind === kindOf(c))) expect(Object.keys(c), `${c.name}.${f.field}`).not.toContain(f.field);
          // Format 9: no typed box and no `extraColumns` left; every column is in `changes`.
          for (const f of FORMAT_8_TYPED_COLUMNS.filter((x) => x.kind === kindOf(c))) expect(Object.keys(c), `${c.name}.${f.field}`).not.toContain(f.field);
          for (const key of ['extraColumns', 'placement', 'placementRules', 'grantsFreeBuilding', 'personality']) expect(Object.keys(c), `${c.name}.${key}`).not.toContain(key);
          if (isNew(c, 'civilization')) for (const key of ['freeBuilding', 'freeUnit', 'freeUnitPrereqTech']) expect(Object.keys(c.ext.ability), `${c.name}.trait.${key}`).not.toContain(key);
          if (kindOf(c) !== 'tweak') expect(c.columns, `${c.name}.changes`).toBeTypeOf('object');
        }
      });
    });
  }

  it.each(files.filter((f) => formatOf(f) <= 6))('%s opens, and its Scout with every Mint is refused at that list', (file) => {
    const project = loadProject(read(file));
    const refused = validateProject(project).filter((i) => i.severity === 'error');
    expect(refused.map((i) => [i.field, /city-states have no [^.]*Scout/.test(i.message)])).toEqual([['Building_FreeUnits', true]]);
    expect(validateProject(withNoScoutForAll(project)).filter((i) => i.severity === 'error')).toEqual([]);
  });

  it('refuses a file from a newer app', () => {
    // (Format 14 was a development format, read as 13: the first newer one is the one after it.)
    const after = Math.max(CURRENT_FORMAT_VERSION, ...DEV_FORMATS) + 1;
    const newer = { ...(read(files[files.length - 1]!) as ModProject), formatVersion: after };
    expect(() => loadProject(newer)).toThrow(`This project was created by a newer version of 5CAM (project format ${after}). This version opens project formats up to ${CURRENT_FORMAT_VERSION}`);
  });
});

/**
 * The development formats 13 and 14 (never released; package.json 0.3.0): format 13 now holds what both held, and a
 * file of either loads as it. tests/fixtures/format-history/dev/v13.5cam.json is River Assembly as the development
 * format 13 saved it; v14 is the same as format 14 saved it, with the Great Person effect and a conquest reward by its
 * English words. Their database state is the development app's (baselines/format-history/dev), with the stand-in spy name since: River Assembly's
 * Culture by number of citizens has no table form (Culture per citizen is never added to a city's Culture: CvCity.cpp 7525),
 * so it stays a script and the database is as it was.
 */
describe('development formats 13 and 14, read as 13', () => {
  const DEV = join(FIXTURES, 'dev');
  const dev = (n: number) => JSON.parse(readFileSync(join(DEV, `v${n}.5cam.json`), 'utf8')) as unknown;

  it('leaves the database as the development app did', () => {
    for (const n of [13, 14]) {
      const state = `${JSON.stringify(projectDatabaseState(loadProject(dev(n))), null, 1)}\n`;
      expect(JSON.parse(state).errors).toEqual([]);
      if (UPDATE && n === 13) writeFileSync(join(BASELINES, 'dev/v13.json'), state);
      expect(state, `v${n}`).toBe(readFileSync(join(BASELINES, 'dev/v13.json'), 'utf8'));
    }
  });

  it('format 14 loads as 13: the Great Person effect goes, said with its settings; a conquest reward is stored by its id', () => {
    const changed: string[] = [];
    const p = loadProject(dev(14), [], changed);
    expect(p.formatVersion).toBe(CURRENT_FORMAT_VERSION);
    const rules = (p.components[0] as CivilizationComponent).ext.gameplayRules!;
    expect(rules.map((r) => r.kind)).toEqual(['population', 'policy', 'capture']);
    expect(rules[2]).toMatchObject({ captureReward: 'greatGeneral' });
    expect(changed).toEqual([expect.stringContaining('Great Person effect (faith and culture by era: 50, 100, 150, 200, 300, 400, 800, 1200) was removed')]);
    expect(loadProject(JSON.parse(JSON.stringify(p)))).toEqual(p);
  });

  it('format 13 of the development app loads unchanged: River Assembly’s effects have no table form', () => {
    const changed: string[] = [];
    const p = loadProject(dev(13), [], changed);
    expect(changed).toEqual([]);
    expect((p.components[0] as CivilizationComponent).ext.gameplayRules!.map((r) => r.kind)).toEqual(['population', 'policy']);
  });
});

/** A format-6 file with one change, its add-ons as given. */
function v6(change: Record<string, unknown>, more: Record<string, unknown>[] = []): unknown {
  return {
    formatVersion: 6,
    properties: { name: 'M', typePrefix: 'FH', frozenTypePrefix: 'FH' },
    components: [{ id: 't', kind: 'tweak', name: 'C', target: 'building', targetType: 'BUILDING_MINT', changes: {}, rename: '', dbName: 'C', ...change }, ...more],
    assets: [],
  };
}
const migrated = (raw: unknown) => loadProject(raw).components[0]!;

describe('format 6 → 7: a change’s add-ons become lists', () => {
  it('writes each add-on as the edit of its list, in the order the format-6 generator wrote it', () => {
    const c = migrated(
      v6({
        yieldChanges: { YIELD_GOLD: 3, YIELD_SCIENCE: 0 },
        addSeaPlotYieldChanges: { YIELD_FOOD: 0 },
        addFreeUnits: [{ unitType: 'UNIT_WORKER', count: 2 }, { unitType: 'UNIT_WORKER', count: 1 }],
        addResourceYieldChanges: [
          { resourceType: 'RESOURCE_GOLD', yieldType: 'YIELD_GOLD', amount: 0 },
          { resourceType: 'RESOURCE_GOLD', yieldType: 'YIELD_GOLD', amount: 4 },
          { resourceType: 'RESOURCE_GEMS', yieldType: 'YIELD_GOLD', amount: -1 },
        ],
        addLocalResourceOrs: ['RESOURCE_HORSE', 'RESOURCE_HORSE'],
        addRequiresBuildingsInCity: ['BUILDING_MARKET'],
      })
    );
    expect(c.lists).toEqual({
      Building_YieldChanges: { added: [{ YieldType: 'YIELD_GOLD', Yield: 3 }], removed: [{ YieldType: 'YIELD_SCIENCE' }] },
      Building_SeaPlotYieldChanges: { removed: [{ YieldType: 'YIELD_FOOD' }] },
      Building_FreeUnits: { added: [{ UnitType: 'UNIT_WORKER', NumUnits: 1 }] },
      // Its rows were written first, then its 0s removed theirs: a key set and set to 0 ends removed.
      Building_ResourceYieldChanges: { added: [{ ResourceType: 'RESOURCE_GEMS', YieldType: 'YIELD_GOLD', Yield: -1 }], removed: [{ ResourceType: 'RESOURCE_GOLD', YieldType: 'YIELD_GOLD' }] },
      Building_LocalResourceOrs: { added: [{ ResourceType: 'RESOURCE_HORSE' }] },
      Building_ClassesNeededInCity: { added: [{ BuildingClassType: 'BUILDINGCLASS_MARKET' }] },
    });
  });

  it('carries what format 6 refused to export (blank names, a count below 1, a building with no class) into rows validation refuses', () => {
    const p = loadProject(
      v6({
        yieldChanges: {},
        addFreeUnits: [{ unitType: 'UNIT_SETTLER', count: 0 }, { unitType: '', count: 1 }],
        addResourceYieldChanges: [{ resourceType: '', yieldType: 'YIELD_GOLD', amount: 1 }],
        addLocalResourceOrs: [''],
        addRequiresBuildingsInCity: ['BUILDING_GONE'],
      })
    );
    expect(p.components[0]!.lists).toEqual({
      Building_FreeUnits: { added: [{ UnitType: 'UNIT_SETTLER', NumUnits: 0 }, { UnitType: '', NumUnits: 1 }] },
      Building_ResourceYieldChanges: { added: [{ ResourceType: '', YieldType: 'YIELD_GOLD', Yield: 1 }] },
      Building_LocalResourceOrs: { added: [{ ResourceType: '' }] },
      Building_ClassesNeededInCity: { added: [{ BuildingClassType: 'BUILDING_GONE' }] },
    });
    const errors = validateProject(p).filter((i) => i.severity === 'error').map((i) => i.message);
    expect(errors.some((m) => /BUILDING_GONE/.test(m))).toBe(true);
    expect(errors.some((m) => /“How many” must be at least 1/.test(m))).toBe(true);
    expect(errors.filter((m) => /an entry has no .* chosen/.test(m)).length).toBeGreaterThanOrEqual(3);
  });

  it('keeps a required building of this mod that is gone as its name, for validation to name', () => {
    const c = migrated(v6({ addRequiresBuildingsInCity: ['BUILDING_FH_DELETED'] }));
    expect(c.lists).toEqual({ Building_ClassesNeededInCity: { added: [{ BuildingClassType: 'BUILDING_FH_DELETED' }] } });
  });

  it('writes a required building of this mod as its class: its own, or the one a unique building replaces', () => {
    const own = { id: 'b', kind: 'building', name: 'Bath House', dbName: 'BATH_HOUSE', cloneFromBuilding: 'BUILDING_MARKET', availability: { mode: 'everyone' } };
    const unique = { id: 'u', kind: 'building', name: 'Souk', dbName: 'SOUK', cloneFromBuilding: 'BUILDING_MARKET', availability: { mode: 'unique', civilizationComponentId: 'x' } };
    const c = migrated(v6({ addRequiresBuildingsInCity: ['BUILDING_FH_BATH_HOUSE', 'BUILDING_FH_SOUK'] }, [own, unique]));
    expect(c.lists).toEqual({ Building_ClassesNeededInCity: { added: [{ BuildingClassType: 'BUILDINGCLASS_FH_BATH_HOUSE' }, { BuildingClassType: 'BUILDINGCLASS_MARKET' }] } });
  });

  it('drops add-ons of another area, which were never written, and the change’s own edit of an add-on’s list, which was not either', () => {
    const c = migrated(
      v6({
        addFreePromotions: ['PROMOTION_DRILL_1'],
        childRows: { Building_YieldChanges: { added: [{ YieldType: 'YIELD_FOOD', Yield: 9 }] }, Building_YieldModifiers: { added: [{ YieldType: 'YIELD_GOLD', Yield: 10 }] } },
      })
    );
    expect(c.lists).toEqual({ Building_YieldModifiers: { added: [{ YieldType: 'YIELD_GOLD', Yield: 10 }] } });
    for (const key of ADD_ONS) expect(Object.keys(c)).not.toContain(key);
  });

  it('refuses a wrongly shaped add-on, as the format-6 loader did', () => {
    expect(() => loadProject(v6({ addFreePromotions: 'PROMOTION_DRILL_1' }))).toThrow(/part 1 of your mod, a change to the game named “C”, cannot be opened.*addFreePromotions/);
    expect(() => loadProject(v6({ yieldChanges: [1] }))).toThrow(/In the file: part 1, yieldChanges/);
  });

  it('refuses a value that is not a number where one belongs (a hand edit), as format 6 refused to export it', () => {
    expect(() => loadProject(v6({ yieldChanges: { YIELD_CULTURE: null } }))).toThrow('yieldChanges: the YIELD_CULTURE amount null is not a number.');
    expect(() => loadProject(v6({ yieldChanges: { YIELD_CULTURE: '3' } }))).toThrow(/In the file: part 1, yieldChanges/);
    expect(() => loadProject(v6({ addFreeUnits: [{ unitType: 'UNIT_WORKER', count: '2' }] }))).toThrow('addFreeUnits: the count "2" is not a number.');
    expect(() => loadProject(v6({ addTerrainYieldChanges: [{ terrainType: 'TERRAIN_DESERT', yieldType: 'YIELD_FOOD', amount: 'NaN' }] }))).toThrow(/In the file: part 1, addTerrainYieldChanges/);
    expect(() => loadProject(v6({ addLocalResourceOrs: [3] }))).toThrow(/In the file: part 1, addLocalResourceOrs/);
    // Of another area: never written, so not refused either.
    expect(() => loadProject(v6({ addYieldFromKills: { YIELD_GOLD: 'x' } }))).not.toThrow();
  });
});

/** A format-7 file with the components given. */
function v7(...components: Record<string, unknown>[]): unknown {
  return { formatVersion: 7, properties: { name: 'M', typePrefix: 'FH', frozenTypePrefix: 'FH' }, components, assets: [], };
}
const item = (kind: string, fields: Record<string, unknown>) => ({ id: `${kind}-1`, kind, name: `A ${kind}`, dbName: `A_${kind.toUpperCase()}`, ...fields });

describe('format 7 → 8: a new item\'s typed lists become lists', () => {
  it('writes each field as the edit of its list, in the order the format-7 generator wrote it, then the item\'s own edit', () => {
    const u = migrated(
      v7(
        item('unit', {
          cloneFromUnit: 'UNIT_AZTEC_JAGUAR',
          availability: { mode: 'everyone' },
          freePromotions: ['PROMOTION_WOODSMAN', 'PROMOTION_DRILL_1', 'PROMOTION_DRILL_1'],
          yieldFromKills: { YIELD_FAITH: 0, YIELD_GOLD: 5 },
          flavors: { FLAVOR_OFFENSE: 0, FLAVOR_DEFENSE: null, FLAVOR_RANGED: 9 },
          // Its own removals of keys a field held were not written (the field's rows came first); the rest were.
          childRows: {
            Unit_FreePromotions: { removed: [{ PromotionType: 'PROMOTION_WOODSMAN' }, { PromotionType: 'PROMOTION_SHOCK_1' }] },
            Unit_YieldFromKills: { added: [{ YieldType: 'YIELD_FAITH', Yield: 10 }] },
            Unit_Flavors: { removed: [{ FlavorType: 'FLAVOR_DEFENSE' }, { FlavorType: 'FLAVOR_MOBILE' }] },
          },
        })
      )
    );
    expect(u.lists).toEqual({
      Unit_FreePromotions: { added: [{ PromotionType: 'PROMOTION_WOODSMAN' }, { PromotionType: 'PROMOTION_DRILL_1' }], removed: [{ PromotionType: 'PROMOTION_SHOCK_1' }] },
      // The item's own row written after the field's 0: it ends with that row.
      Unit_YieldFromKills: { added: [{ YieldType: 'YIELD_GOLD', Yield: 5 }, { YieldType: 'YIELD_FAITH', Yield: 10 }] },
      // A flavour of 0 is a weight; a blank one writes nothing, but its key was still the field's.
      Unit_Flavors: { added: [{ FlavorType: 'FLAVOR_OFFENSE', Flavor: 0 }, { FlavorType: 'FLAVOR_RANGED', Flavor: 9 }], removed: [{ FlavorType: 'FLAVOR_MOBILE' }] },
    });
    for (const key of ['freePromotions', 'yieldFromKills', 'flavors']) expect(Object.keys(u)).not.toContain(key);
  });

  it('writes a required building as its class (this mod\'s own too), and the item\'s removal of it after, as format 7 did', () => {
    const own = { id: 'b2', kind: 'building', name: 'Bath', dbName: 'BATH', cloneFromBuilding: 'BUILDING_MARKET', availability: { mode: 'everyone' } };
    const b = migrated(
      v7(
        item('building', {
          cloneFromBuilding: 'BUILDING_ARMORY',
          availability: { mode: 'everyone' },
          requiresBuildingsInCity: ['BUILDING_BARRACKS', 'BUILDING_FH_BATH', 'BUILDING_LIBRARY'],
          childRows: { Building_ClassesNeededInCity: { removed: [{ BuildingClassType: 'BUILDINGCLASS_LIBRARY' }] } },
        }),
        own
      )
    );
    expect(b.lists).toEqual({
      Building_ClassesNeededInCity: { added: [{ BuildingClassType: 'BUILDINGCLASS_BARRACKS' }, { BuildingClassType: 'BUILDINGCLASS_FH_BATH' }], removed: [{ BuildingClassType: 'BUILDINGCLASS_LIBRARY' }] },
    });
  });

  it('carries what format 7 refused to export (a blank name, a count below 1) after the item\'s own edit, for validation to refuse again', () => {
    const p = loadProject(
      v7(
        item('building', {
          cloneFromBuilding: 'BUILDING_PYRAMID',
          availability: { mode: 'everyone' },
          freeUnits: [{ unitType: 'UNIT_SETTLER', count: 0 }, { unitType: 'UNIT_WORKER', count: 2 }],
          localResourceOrs: [''],
          childRows: { Building_FreeUnits: { removed: [{ UnitType: 'UNIT_SETTLER' }] } },
        })
      )
    );
    expect(p.components[0]!.lists).toEqual({
      Building_FreeUnits: { added: [{ UnitType: 'UNIT_WORKER', NumUnits: 2 }, { UnitType: 'UNIT_SETTLER', NumUnits: 0 }] },
      Building_LocalResourceOrs: { added: [{ ResourceType: '' }] },
    });
    const errors = validateProject(p).filter((i) => i.severity === 'error').map((i) => i.message);
    expect(errors.some((m) => /“How many” must be at least 1/.test(m))).toBe(true);
    expect(errors.some((m) => /an entry has no resource chosen/.test(m))).toBe(true);
  });

  it('replaces a technology\'s and an improvement\'s own edits of these lists, which format 7 never wrote, and fills a missing field as the format-7 factory did', () => {
    const t = migrated(v7(item('technology', { cost: 40, era: 'ERA_ANCIENT', gridX: 2, gridY: 3, prereqTechs: ['TECH_POTTERY'], childRows: { Technology_PrereqTechs: { added: [{ PrereqTech: 'TECH_MINING' }] } } })));
    expect(t.lists).toEqual({ Technology_PrereqTechs: { added: [{ PrereqTech: 'TECH_POTTERY' }] } });
    const none = migrated(v7(item('technology', { cost: 40, era: 'ERA_ANCIENT', gridX: 0, gridY: 1, prereqTechs: [] })));
    expect(none.lists).toBeUndefined();
    const i = migrated(v7(item('improvement', { cloneFromImprovement: 'IMPROVEMENT_FARM', availability: { mode: 'everyone' }, builderUnits: ['UNIT_WORKER'], hillsMakesValid: true, yields: { YIELD_FOOD: 1, YIELD_GOLD: 0 } })));
    expect(i.lists).toEqual({
      Improvement_ValidTerrains: { added: ['TERRAIN_GRASS', 'TERRAIN_PLAINS', 'TERRAIN_DESERT'].map((x) => ({ TerrainType: x })) },
      // A 0 removed nothing (an improvement keeps no list of its base): left out.
      Improvement_Yields: { added: [{ YieldType: 'YIELD_FOOD', Yield: 1 }] },
    });
    // "Also on hills" stays its own setting (the hills row is still written from it); the resources it works stay its own field.
    expect(i).toMatchObject({ columns: { HillsMakesValid: 1 } });
  });

  it('refuses a wrongly shaped field, and a value that is not a number or a name where one belongs, as no editor writes one', () => {
    const res = (yields: unknown) => v7(item('resource', { cloneFromResource: 'RESOURCE_WHEAT', yields }));
    expect(() => loadProject(res([1]))).toThrow(/In the file: part 1, yields/);
    expect(() => loadProject(res({ YIELD_GOLD: null }))).toThrow('yields: the YIELD_GOLD amount null is not a number.');
    expect(() => loadProject(res({ YIELD_GOLD: '3' }))).toThrow(/In the file: part 1, yields/);
    expect(() => loadProject(v7(item('unit', { cloneFromUnit: 'UNIT_WARRIOR', availability: { mode: 'everyone' }, freePromotions: [3] })))).toThrow('freePromotions: the promotion 3 is not a name.');
    expect(() => loadProject(v7(item('building', { cloneFromBuilding: 'BUILDING_PYRAMID', availability: { mode: 'everyone' }, freeUnits: { x: 1 } })))).toThrow(/In the file: part 1, freeUnits/);
  });

  it('carries a fraction or an unknown yield into rows validation refuses, as format 7 refused to export them', () => {
    const p = loadProject(v7(item('resource', { cloneFromResource: 'RESOURCE_WHEAT', yields: { YIELD_GOLD: 1.5, YIELD_BANANAS: 2 } })));
    const errors = validateProject(p).filter((i) => i.severity === 'error').map((i) => i.message);
    expect(errors.some((m) => /must be a whole number, but it is 1.5/.test(m))).toBe(true);
    expect(errors.some((m) => /is set to “YIELD_BANANAS”, which neither the game nor this mod has/.test(m))).toBe(true);
  });
});

/** A new civilization as the format-7 app saved it: its lists as typed fields. */
function civ7(fields: Record<string, unknown>): Record<string, unknown> {
  const c = JSON.parse(JSON.stringify({ ...asFormat9({ ...newCivilization('Rome'), id: 'civ-1', dbName: 'ROME' }), leaderName: 'Caesar' })) as Record<string, unknown>;
  delete c.childRows;
  return { ...c, cityNames: ['Rome'], spyNames: [], ...fields, trait: { ...(c.trait as object), ...((fields.trait as object) ?? {}) } };
}
const xmlOf = (p: ModProject) =>
  generateMod(p)
    .files.filter((f) => f.path.endsWith('.xml'))
    .map((f) => f.content)
    .join('\n');
/** The rows of one table in the generated XML, as tag → text. */
const rowsOf = (xml: string, table: string) =>
  [...(xml.match(new RegExp(`<${table}>([\\s\\S]*?)</${table}>`))?.[1] ?? '').matchAll(/<Row>([\s\S]*?)<\/Row>/g)].map((m) =>
    Object.fromEntries([...m[1]!.matchAll(/<(\w+)>([^<]*)<\/\1>/g)].map((x) => [x[1]!, x[2]!]))
  );

describe('format 7 → 8: a new civilization\'s typed lists become lists', () => {
  it('a name held twice is written once, every kept name keeping its text key (a gap where the repeat was); blank lines are left out', () => {
    const p = loadProject(v7(civ7({ cityNames: ['Rome', ' ', 'Milan', 'Rome', '  Turin '], spyNames: ['Brutus', 'Brutus', 'Cassius'] })));
    const c = p.components[0]!;
    expect(c.lists?.Civilization_CityNames).toEqual({ added: [{ CityName: 'Rome' }, { CityName: 'Milan' }, { CityName: 'Turin' }], keyNumbers: { Rome: 0, Milan: 1, Turin: 3 }, keyNext: 4 });
    expect(c.lists?.Civilization_SpyNames).toEqual({ added: [{ SpyName: 'Brutus' }, { SpyName: 'Cassius' }], keyNumbers: { Brutus: 0, Cassius: 2 }, keyNext: 3 });
    const xml = xmlOf(p);
    // Format 7 numbered the non-blank names 0, 1, 2, 3: Rome, Milan, (Rome again), Turin.
    expect(rowsOf(xml, 'Civilization_CityNames').map((r) => r.CityName)).toEqual(['TXT_KEY_CITY_NAME_FH_ROME_0', 'TXT_KEY_CITY_NAME_FH_ROME_1', 'TXT_KEY_CITY_NAME_FH_ROME_3']);
    expect(rowsOf(xml, 'Civilization_SpyNames').map((r) => r.SpyName)).toEqual(['TXT_KEY_SPY_NAME_FH_ROME_0', 'TXT_KEY_SPY_NAME_FH_ROME_2']);
  });

  it('every goal and attitude of its leader is still written, 5 where none was set; a set one replaces it', () => {
    const p = loadProject(v7(civ7({ leaderFlavors: { FLAVOR_SCIENCE: 8, FLAVOR_GOLD: null }, majorCivApproachBiases: { MAJOR_CIV_APPROACH_WAR: 7 } })));
    const c = p.components[0]!;
    expect(c.lists?.Leader_Flavors).toEqual({ added: [{ FlavorType: 'FLAVOR_SCIENCE', Flavor: 8 }] });
    expect(c.lists?.Leader_MinorCivApproachBiases).toBeUndefined();
    const xml = xmlOf(p);
    const flavours = rowsOf(xml, 'Leader_Flavors');
    expect(flavours.length).toBeGreaterThan(30);
    expect(flavours.filter((r) => r.Flavor !== '5')).toEqual([{ LeaderType: 'LEADER_FH_CAESAR', FlavorType: 'FLAVOR_SCIENCE', Flavor: '8' }]);
    // (The set one is written after the starting rows; the rows are the same.)
    expect(rowsOf(xml, 'Leader_MajorCivApproachBiases').map((r) => `${r.MajorCivApproachType}=${r.Bias}`).sort()).toEqual([
      'MAJOR_CIV_APPROACH_WAR=7',
      'MAJOR_CIV_APPROACH_HOSTILE=5',
      'MAJOR_CIV_APPROACH_DECEPTIVE=5',
      'MAJOR_CIV_APPROACH_GUARDED=5',
      'MAJOR_CIV_APPROACH_AFRAID=5',
      'MAJOR_CIV_APPROACH_FRIENDLY=5',
      'MAJOR_CIV_APPROACH_NEUTRAL=5',
    ].sort());
    expect(rowsOf(xml, 'Leader_MinorCivApproachBiases').map((r) => r.Bias)).toEqual(['5', '5', '5', '5', '5']);
  });

  it('keeps an empty format 7 preference empty and warns on the current picker', () => {
    const p = loadProject(v7(civ7({ religionPreference: '' })));
    expect(rowsOf(xmlOf(p), 'Civilization_Religions')).toEqual([]);
    expect(validateProject(p).filter(i => i.field === 'Civilization_Religions')).toMatchObject([{ severity: 'warning' }]);
  });

  it('its start bias, religion and ability lists become rows; a 0 wrote nothing; a blank was refused, so it is carried; a promotion of this mod stays in SQL', () => {
    const promo = { ...JSON.parse(JSON.stringify(asFormat9(newPromotion('Legion')))), id: 'promo-1' };
    const own = componentTypeName('promotion', promo, 'FH');
    const p = loadProject(
      v7(
        civ7({
          startAlongOcean: true,
          startAlongRiver: false,
          startRegionPriority: ['REGION_HILLS'],
          religionPreference: 'RELIGION_CHRISTIANITY',
          trait: {
            improvementYieldChanges: [
              { improvementType: 'IMPROVEMENT_FARM', yieldType: 'YIELD_GOLD', amount: 1 },
              { improvementType: 'IMPROVEMENT_MINE', yieldType: 'YIELD_GOLD', amount: 0 },
            ],
            terrainStrategicModifiers: [{ terrainType: 'TERRAIN_HILL', quantityModifier: 50 }],
            freePromotions: [own, 'PROMOTION_DRILL_1'],
          },
        }),
        promo
      )
    );
    const c = p.components.find((x) => kindOf(x) === 'civilization')!;
    expect(c.lists?.Civilization_Start_Along_Ocean).toEqual({ added: [{ StartAlongOcean: 1 }] });
    expect(c.lists?.Civilization_Start_Along_River).toBeUndefined();
    expect(c.lists?.Civilization_Start_Region_Priority).toEqual({ added: [{ RegionType: 'REGION_HILLS' }] });
    expect(c.lists?.Civilization_Religions).toEqual({ added: [{ ReligionType: 'RELIGION_CHRISTIANITY' }] });
    expect(c.lists?.Trait_ImprovementYieldChanges).toEqual({ added: [{ ImprovementType: 'IMPROVEMENT_FARM', YieldType: 'YIELD_GOLD', Yield: 1 }] });
    expect(c.lists?.Trait_Terrains).toEqual({ added: [{ TerrainType: 'TERRAIN_HILL', StrategicResourceQuantityModifier: 50 }] });
    const files = generateMod(p).files;
    const sql = files.filter((f) => f.path.endsWith('.sql')).map((f) => f.content).join('\n');
    // Its free promotions (Trait_FreePromotions, which the game never reads) are the same promotions by combat type since
    // migrateFormat13.ts step 5: a promotion of this mod still in SQL, after its file, the game's in XML.
    expect(c.lists?.Trait_FreePromotions).toBeUndefined();
    expect(sql).not.toMatch(/Trait_FreePromotions\b/);
    expect(sql).toMatch(new RegExp(`INSERT INTO Trait_FreePromotionUnitCombats[^;]*'${own}'`));
    expect(rowsOf(xmlOf(p), 'Trait_FreePromotions')).toEqual([]);
    const byType = rowsOf(xmlOf(p), 'Trait_FreePromotionUnitCombats');
    expect(new Set(byType.map((r) => r.PromotionType))).toEqual(new Set(['PROMOTION_DRILL_1']));
    expect(byType.map((r) => r.UnitCombatType).sort()).toEqual(DB_UNIT_COMBATS.map((u) => u.type).sort());

    const blankChanged: string[] = [];
    const blank = loadProject(v7(civ7({ startRegionAvoid: [''], trait: { specialistYieldChanges: [{ specialistType: '', yieldType: 'YIELD_GOLD', amount: 2 }], freePromotions: [''] } })), [], blankChanged);
    const errors = validateProject(blank).filter((i) => i.severity === 'error').map((i) => i.field);
    expect(errors).toEqual(expect.arrayContaining(['Civilization_Start_Region_Avoid', 'Trait_SpecialistYieldChanges']));
    // A blank free promotion named nothing; it goes with the list the game never reads, said.
    expect(blankChanged).toContainEqual(expect.stringContaining('an empty entry of “Every unit starts with a promotion”'));
  });

  it('refuses a wrongly shaped civilization field, and a value that is not a number or a name where one belongs', () => {
    expect(() => loadProject(v7(civ7({ cityNames: 'Rome' })))).toThrow(/In the file: part 1, cityNames/);
    expect(() => loadProject(v7(civ7({ cityNames: ['Rome', 3] })))).toThrow(/In the file: part 1, cityNames/);
    expect(() => loadProject(v7(civ7({ leaderFlavors: { FLAVOR_GOLD: '7' } })))).toThrow(/In the file: part 1, leaderFlavors/);
    expect(() => loadProject(v7(civ7({ majorCivApproachBiases: [5] })))).toThrow(/In the file: part 1, majorCivApproachBiases/);
    expect(() => loadProject(v7(civ7({ religionPreference: 4 })))).toThrow(/In the file: part 1, religionPreference/);
    expect(() => loadProject(v7(civ7({ trait: { freePromotions: [7] } })))).toThrow(/In the file: part 1, trait\.freePromotions/);
  });
});

describe('format 7 → 8: file order, null lists and rows of zero', () => {
  const files = (p: ModProject) => generateMod(p).files.map((f) => f.path).filter((f) => /^SQL\/(Unit|Building|Resource|Promotion)_/.test(f));

  it('keeps the file order (and so the IDs) format 7 gave: an own edit naming this mod\'s items asked for it, a typed field did not', () => {
    const unit = (id: string) => item('unit', { id, name: `U ${id}`, dbName: `U_${id.toUpperCase()}`, cloneFromUnit: 'UNIT_WARRIOR', availability: { mode: 'everyone' } });
    const building = (fields: Record<string, unknown>) => item('building', { cloneFromBuilding: 'BUILDING_LIBRARY', availability: { mode: 'everyone' }, ...fields });
    const own = loadProject(v7(building({ childRows: { Building_FreeUnits: { added: [{ UnitType: 'UNIT_FH_U_V', NumUnits: 1 }] } } }), unit('w'), unit('v')));
    expect(files(own)).toEqual(['SQL/Unit_U_V.sql', 'SQL/Building_A_Building.sql', 'SQL/Unit_U_W.sql']);
    const typed = loadProject(v7(building({ freeUnits: [{ unitType: 'UNIT_FH_U_V', count: 1 }] }), unit('w'), unit('v')));
    expect(typed.components[0]!.lists?.Building_FreeUnits?.noOrder).toEqual([{ UnitType: 'UNIT_FH_U_V' }]);
    expect(files(typed)).toEqual(['SQL/Building_A_Building.sql', 'SQL/Unit_U_W.sql', 'SQL/Unit_U_V.sql']);
    // A unit's typed free promotions asked for their files first, before any other list of its own.
    const promotion = (id: string) => item('promotion', { id, name: `P ${id}`, dbName: `P_${id.toUpperCase()}`, cloneFrom: 'PROMOTION_DRILL_1', changes: {} });
    const first = loadProject(
      v7(
        unit('a'),
        item('unit', {
          id: 'b',
          name: 'U b',
          dbName: 'U_B',
          cloneFromUnit: 'UNIT_WARRIOR',
          availability: { mode: 'everyone' },
          freePromotions: ['PROMOTION_FH_P_Q'],
          childRows: { Unit_ResourceQuantityRequirements: { added: [{ ResourceType: 'RESOURCE_FH_R_C', Cost: 1 }] } },
        }),
        item('resource', { id: 'c', name: 'R c', dbName: 'R_C', cloneFromResource: 'RESOURCE_IRON' }),
        promotion('q')
      )
    );
    expect(first.components[1]!.lists?.Unit_FreePromotions?.orderFirst).toEqual([{ PromotionType: 'PROMOTION_FH_P_Q' }]);
    expect(files(first)).toEqual(['SQL/Unit_U_A.sql', 'SQL/Promotion_P_Q.sql', 'SQL/Resource_R_C.sql', 'SQL/Unit_U_B.sql']);
  });

  it('a list written as null (a hand edit) is empty, never the factory\'s value; a technology\'s null prerequisites, which stopped the format-7 app, too', () => {
    const imp = loadProject(v7(item('improvement', { cloneFromImprovement: 'IMPROVEMENT_FARM', availability: { mode: 'everyone' }, builderUnits: ['UNIT_WORKER'], validTerrains: null })));
    expect(imp.components[0]!.lists?.Improvement_ValidTerrains).toBeUndefined();
    const tech = loadProject(v7(item('technology', { cost: 40, era: 'ERA_ANCIENT', gridX: 2, gridY: 3, prereqTechs: null })));
    expect(tech.components[0]!.lists).toBeUndefined();
  });

  it('a typed 0 where the item keeps no such row removes nothing, so no removal is kept (an improvement keeps none)', () => {
    const b = loadProject(
      v7(
        item('building', {
          cloneFromBuilding: 'BUILDING_LIBRARY',
          availability: { mode: 'everyone' },
          enhancedYieldTech: 'TECH_PHILOSOPHY',
          enhancedYieldChanges: { YIELD_CULTURE: 2, YIELD_GOLD: 0 },
        })
      )
    );
    expect(b.components[0]!.lists?.Building_TechEnhancedYieldChanges).toEqual({ added: [{ YieldType: 'YIELD_CULTURE', Yield: 2 }] });
    const i = loadProject(
      v7(
        item('improvement', {
          cloneFromImprovement: 'IMPROVEMENT_FARM',
          availability: { mode: 'everyone' },
          builderUnits: ['UNIT_WORKER'],
          techYieldChanges: [
            { techType: 'TECH_POTTERY', yieldType: 'YIELD_FOOD', amount: 1 },
            { techType: 'TECH_POTTERY', yieldType: 'YIELD_FOOD', amount: 2 },
            { techType: 'TECH_MINING', yieldType: 'YIELD_GOLD', amount: 0 },
          ],
        })
      )
    );
    // Twice with two amounts: once, the last (the game assigns, CvImprovementClasses.cpp 363-378).
    expect(i.components[0]!.lists?.Improvement_TechYieldChanges).toEqual({ added: [{ TechType: 'TECH_POTTERY', YieldType: 'YIELD_FOOD', Yield: 2 }] });
  });

  it('says on opening which lists held the same entry twice and now hold it once', () => {
    const notes: string[] = [];
    loadProject(v7(civ7({ cityNames: ['Rome', 'Rome', 'Ostia'], trait: { specialistYieldChanges: [{ specialistType: 'SPECIALIST_ENGINEER', yieldType: 'YIELD_GOLD', amount: 1 }, { specialistType: 'SPECIALIST_ENGINEER', yieldType: 'YIELD_GOLD', amount: 2 }] } })), notes);
    expect(notes).toEqual(['“Rome”: City names, Specialists give more']);
    const none: string[] = [];
    loadProject(v7(civ7({ cityNames: ['Rome', 'Ostia'] })), none);
    expect(none).toEqual([]);
  });
});

/** A format-8 file with these components (an item's typed boxes as given). */
function v8(...components: Record<string, unknown>[]): unknown {
  return { formatVersion: 8, properties: { name: 'M', typePrefix: 'FH', frozenTypePrefix: 'FH' }, components, assets: [] };
}
const item8 = (kind: string, fields: Record<string, unknown>, id = kind) => ({ id, kind, name: id, dbName: id.toUpperCase(), ...fields });

describe('format 8 → 9: a new item\'s typed boxes become columns of its own row', () => {
  it('writes each box as its column: a number (0 too), a name; null and a blank keep the base\'s and set nothing', () => {
    const u = migrated(v8(item8('unit', { cloneFromUnit: 'UNIT_WARRIOR', availability: { mode: 'everyone' }, combat: 0, rangedCombat: null, moves: 3, cost: -1, prereqTech: 'TECH_MINING', obsoleteTech: '' })));
    expect(u.columns).toEqual({ Combat: 0, Moves: 3, Cost: -1, PrereqTech: 'TECH_MINING' });
    const r = migrated(v8(item8('resource', { cloneFromResource: 'RESOURCE_WHEAT', resourceClass: 'RESOURCECLASS_LUXURY', happiness: null })));
    expect(r.columns).toEqual({ ResourceClassType: 'RESOURCECLASS_LUXURY' });
    const e = migrated(v8(item8('era', { cloneFromEra: 'ERA_FUTURE', researchPercent: 50 })));
    expect(e.columns).toEqual({ ResearchPercent: 50 });
    const i = migrated(v8(item8('improvement', { cloneFromImprovement: 'IMPROVEMENT_FARM', availability: { mode: 'everyone' }, builderUnits: ['UNIT_WORKER'], pillageGold: 0, hillsMakesValid: false })));
    expect(i.columns).toEqual({ PillageGold: 0, HillsMakesValid: 0 });
  });

  it('fills a technology\'s missing box as the format-8 factory did, and leaves out a cost written as null by hand (its row is fresh: both omit it)', () => {
    const t = migrated(v8(item8('technology', { cost: null, era: 'ERA_MEDIEVAL' })));
    const spot = freeTechSpot('ERA_ANCIENT');
    expect(t.columns).toEqual({ Era: 'ERA_MEDIEVAL', GridX: spot.gridX, GridY: spot.gridY });
  });

  it('keeps an extra setting of a box\'s column (format 8 wrote it after the box, and it won), and says so on opening', () => {
    const changed: string[] = [];
    const p = loadProject(v8(item8('unit', { cloneFromUnit: 'UNIT_WARRIOR', availability: { mode: 'everyone' }, combat: 9, extraColumns: { Combat: 12, Range: 1 } })), [], changed);
    expect(p.components[0]!.columns).toEqual({ Combat: 12, Range: 1 });
    expect(changed).toEqual(['“unit”: “Combat strength” (Combat) is 12, the value the game got (its box also held 9)']);
    // The same value in both says nothing.
    const quiet: string[] = [];
    loadProject(v8(item8('unit', { cloneFromUnit: 'UNIT_WARRIOR', availability: { mode: 'everyone' }, combat: 9, extraColumns: { Combat: 9 } })), [], quiet);
    expect(quiet).toEqual([]);
  });

  it('drops a technology\'s extra Cost, Era or square, which format 8 refused (its box set them), keeping the box\'s, and says so', () => {
    const changed: string[] = [];
    const p = loadProject(v8(item8('technology', { cost: 40, era: 'ERA_ANCIENT', gridX: 1, gridY: 2, extraColumns: { Cost: 99, Help: 'x' } })), [], changed);
    expect(p.components[0]!.columns).toEqual({ Cost: 40, Era: 'ERA_ANCIENT', GridX: 1, GridY: 2, Help: 'x' });
    expect(changed).toHaveLength(1);
    expect(changed[0]).toMatch(/Science cost \(99\).*The box keeps 40/);
  });

  it('writes a building\'s placement list and rules as their columns (a rule wins over the list) and its free building as its class', () => {
    const own = item8('building', { cloneFromBuilding: 'BUILDING_MARKET', availability: { mode: 'everyone' } }, 'bath');
    const uniq = item8('building', { cloneFromBuilding: 'BUILDING_MARKET', availability: { mode: 'unique', civilizationComponentId: null } }, 'bazaar2');
    const p = loadProject(
      v8(
        item8('building', { cloneFromBuilding: 'BUILDING_LIBRARY', availability: { mode: 'everyone' }, placement: ['coastal', 'river'], placementRules: { river: false, nearMountain: true }, grantsFreeBuilding: 'BUILDING_MONUMENT' }),
        item8('building', { cloneFromBuilding: 'BUILDING_LIBRARY', availability: { mode: 'everyone' }, grantsFreeBuilding: 'BUILDING_FH_BATH' }, 'b2'),
        item8('building', { cloneFromBuilding: 'BUILDING_LIBRARY', availability: { mode: 'everyone' }, grantsFreeBuilding: 'BUILDING_FH_BAZAAR2' }, 'b3'),
        item8('building', { cloneFromBuilding: 'BUILDING_LIBRARY', availability: { mode: 'everyone' }, grantsFreeBuilding: 'BUILDING_NOT_REAL' }, 'b4'),
        own,
        uniq
      )
    );
    expect(p.components[0]!.columns).toEqual({ Water: 1, River: 0, NearbyMountainRequired: 1, FreeBuilding: 'BUILDINGCLASS_MONUMENT' });
    expect(p.components[1]!.columns).toEqual({ FreeBuilding: 'BUILDINGCLASS_FH_BATH' });
    // This mod's unique building keeps its own class name, which gives the class of the building it replaces while it is
    // unique, as format 8 wrote (core/itemView.ts classAsWritten), and follows it back when it is everyone's again.
    expect(p.components[2]!.columns).toEqual({ FreeBuilding: 'BUILDINGCLASS_FH_BAZAAR2' });
    expect(itemView(p.components[2]!, viewContext(p, 'FH')).get('FreeBuilding')).toBe('BUILDINGCLASS_MARKET');
    // A building with no class is carried as it was, for validation to refuse as format 8 did.
    expect(p.components[3]!.columns).toEqual({ FreeBuilding: 'BUILDING_NOT_REAL' });
    expect(validateProject(p).some((i) => i.severity === 'error' && i.componentId === 'b4' && /BUILDING_NOT_REAL/.test(i.message))).toBe(true);
  });

  it('keeps a leader’s personality away from its starting values (null too, which validation refuses as format 8 did), and drops a key no leader has', () => {
    const changed: string[] = [];
    const p = loadProject(v8(item8('civilization', { leaderName: 'L', personality: { boldness: 9, loyalty: 6, chattiness: null, sparkle: 3 } })), [], changed);
    const c = p.components[0] as CivilizationComponent;
    expect(c.ext.leader.columns).toEqual({ Boldness: 9, Chattiness: null });
    expect(changed).toEqual(['“civilization”: a leader setting typed into the file by hand as “sparkle” (3) was never written, and was removed']);
    expect(validateProject(p).some((i) => i.severity === 'error' && /“Chattiness” must be a whole number from 1 to 12/.test(i.message))).toBe(true);
    const missing = loadProject(v8(item8('civilization', { leaderName: 'L' }))).components[0] as CivilizationComponent;
    expect(missing.ext.leader.columns).toEqual({});
  });

  it('moves an ability\'s free building, free unit (as its class) and technology into its settings; a technology with no free unit is kept and still not written', () => {
    const unit = item8('unit', { cloneFromUnit: 'UNIT_ARCHER', availability: { mode: 'everyone' } }, 'bow');
    const p = loadProject(
      v8(
        item8('civilization', { leaderName: 'L', trait: { name: 'T', modifiers: { FreeBuilding: 'BUILDING_HARBOR', CityCultureBonus: 1 }, freeBuilding: 'BUILDING_GRANARY', freeUnit: 'UNIT_SCIENTIST', freeUnitPrereqTech: 'TECH_WRITING' } }),
        item8('civilization', { leaderName: 'M', trait: { name: 'U', modifiers: {}, freeUnit: 'UNIT_FH_BOW', freeUnitPrereqTech: null } }, 'c2'),
        item8('civilization', { leaderName: 'N', trait: { name: 'V', modifiers: {}, freeUnit: null, freeUnitPrereqTech: 'TECH_POTTERY' } }, 'c3'),
        unit
      )
    );
    const [a, b, c] = p.components as CivilizationComponent[];
    expect(a!.ext.ability.columns).toEqual({ FreeBuilding: 'BUILDING_GRANARY', CityCultureBonus: 1, FreeUnit: 'UNITCLASS_SCIENTIST', FreeUnitPrereqTech: 'TECH_WRITING' });
    expect(b!.ext.ability.columns).toEqual({ FreeUnit: 'UNITCLASS_FH_BOW' });
    expect(c!.ext.ability.columns).toEqual({ FreeUnitPrereqTech: 'TECH_POTTERY' });
    expect(writtenTraitColumns(c!.ext.ability.columns)).toEqual({});
  });

  it('refuses a box holding a value of the wrong type, as a wrongly shaped field is refused (only a hand edit makes one)', () => {
    const unit = (fields: Record<string, unknown>) => v8(item8('unit', { cloneFromUnit: 'UNIT_WARRIOR', availability: { mode: 'everyone' }, ...fields }));
    expect(() => loadProject(unit({ combat: '5' }))).toThrow('combat: "5" is not a number');
    expect(() => loadProject(unit({ prereqTech: 5 }))).toThrow('prereqTech: 5 is not a name');
    expect(() => loadProject(unit({ extraColumns: [1] }))).toThrow(/In the file: part 1, extraColumns/);
    expect(() => loadProject(v8(item8('improvement', { hillsMakesValid: 1 })))).toThrow('hillsMakesValid: 1 is not yes or no');
    expect(() => loadProject(v8(item8('building', { placement: ['onTheMoon'] })))).toThrow('placement: "onTheMoon" is not a placement rule');
    expect(() => loadProject(v8(item8('building', { placementRules: { river: 'yes' } })))).toThrow(/In the file: part 1, placementRules/);
    expect(() => loadProject(v8(item8('civilization', { personality: 'calm' })))).toThrow(/In the file: part 1, personality/);
    expect(() => loadProject(v8(item8('civilization', { personality: { boldness: '9' } })))).toThrow(/In the file: part 1, personality/);
    expect(() => loadProject(v8(item8('civilization', { trait: { name: 'T', modifiers: {}, freeUnit: 3 } })))).toThrow(/In the file: part 1, trait\.freeUnit/);
  });

  it('keeps the hills row "Also on hills" wrote when an extra setting turned the column off (both as format 8 wrote them)', () => {
    const i = migrated(v8(item8('improvement', { cloneFromImprovement: 'IMPROVEMENT_FARM', availability: { mode: 'everyone' }, builderUnits: ['UNIT_WORKER'], hillsMakesValid: true, extraColumns: { HillsMakesValid: 0 }, childRows: { Improvement_ValidTerrains: { added: [{ TerrainType: 'TERRAIN_GRASS' }] } } })));
    expect(i.columns).toEqual({ HillsMakesValid: 0 });
    expect(i.lists?.Improvement_ValidTerrains).toEqual({ added: [{ TerrainType: 'TERRAIN_GRASS' }, { TerrainType: 'TERRAIN_HILL' }] });
  });

  it('refuses a placement rule of null, which format 8 refused; a personality of null (format 8 could not export it) is not set, and said', () => {
    expect(() => loadProject(v8(item8('building', { placementRules: { coastal: null } })))).toThrow('placementRules: null is not yes or no');
    const changed: string[] = [];
    const c = loadProject(v8(item8('civilization', { leaderName: 'L', personality: null })), [], changed).components[0] as CivilizationComponent;
    expect(c.ext.leader.columns).toEqual({});
    expect(changed).toEqual([expect.stringMatching(/its leader’s personality was empty in the file\. The leader now starts at the usual values/)]);
  });

  it('drops a `changes` record a format-8 new item held by hand (format 8 never read it), and says so', () => {
    const changed: string[] = [];
    const p = loadProject(v8(item8('unit', { cloneFromUnit: 'UNIT_WARRIOR', availability: { mode: 'everyone' }, combat: 5, changes: { Moves: 9 } })), [], changed);
    expect(p.components[0]!.columns).toEqual({ Combat: 5 });
    expect(changed[0]).toMatch(/settings typed into the file by hand \(“Moves” \(Moves\)|settings typed into the file by hand \(“Moves”\)/);
  });

  it('says on opening what the upgrade changed', () => {
    expect(upgradedNotice({ from: 8, copy: 'project.5cam.json.format8', changed: ['“W”: “Combat strength” (Combat) is 12, the value the game got (its box also held 9)'] })).toMatch(
      /These are different now:\n• “W”: “Combat strength” \(Combat\) is 12/
    );
  });
});

/**
 * The format 8 → 9 upgrade: what format 8 wrote beside an extra setting
 * is kept as the game got it, or the notice says in plain words what the game gets now; what is refused is refused.
 */
describe('format 8 → 9: the game keeps what it got, or the notice says what changed', () => {
  const loaded = (raw: unknown) => {
    const changed: string[] = [];
    const p = loadProject(raw, [], changed);
    return { p, changed, view: (i = 0) => itemView(p.components[i]!, viewContext(p, 'FH')) };
  };
  const res8 = (fields: Record<string, unknown>) => v8(item8('resource', { cloneFromResource: 'RESOURCE_SILK', resourceClass: null, happiness: null, ...fields }));
  const errors = (p: ModProject) => validateProject(p).filter((i) => i.severity === 'error').map((i) => i.message);
  const warnings = (p: ModProject) => validateProject(p).filter((i) => i.severity === 'warning').map((i) => i.message);

  it('r_lux_extra_bonus: a luxury box with a hand-set bonus kind keeps the use and happiness the luxury box wrote', () => {
    const { p, changed, view } = loaded(res8({ resourceClass: 'RESOURCECLASS_LUXURY', extraColumns: { ResourceClassType: 'RESOURCECLASS_BONUS' } }));
    expect(p.components[0]!.columns).toEqual({ ResourceClassType: 'RESOURCECLASS_BONUS', ResourceUsage: 2, Happiness: 4 });
    expect(view().get('ResourceUsage')).toBe(2);
    expect(view().get('Happiness')).toBe(4);
    expect(changed).toEqual([
      expect.stringMatching(/“Kind of resource” \(ResourceClassType\) is “Bonus”, the value the game got/),
      expect.stringMatching(/kind of resource was changed by hand to “Bonus”.*keeps what it had in the game until now: “How the game uses it \(0 bonus, 1 strategic, 2 luxury\)” \(ResourceUsage\) 2, “Happiness it gives” \(Happiness\) 4/),
    ]);
    // The box's kind and the hand-set kind alike say nothing more.
    expect(loaded(res8({ resourceClass: 'RESOURCECLASS_LUXURY', extraColumns: { ResourceClassType: 'RESOURCECLASS_LUXURY' } })).changed).toEqual([]);
  });

  it('r_extra_class_only: a hand-set kind with no kind box now writes what the kind does, said in plain words', () => {
    const { p, changed } = loaded(res8({ extraColumns: { ResourceClassType: 'RESOURCECLASS_LUXURY' } }));
    expect(p.components[0]!.columns).toEqual({ ResourceClassType: 'RESOURCECLASS_LUXURY' });
    expect(changed).toEqual([expect.stringMatching(/kind of resource was changed by hand to .*now also sets what goes with that kind: /)]);
  });

  it('b_free_extra_cost and b_free_extra_gwc0: a building only given free says it now gets no cost and -1 slots', () => {
    const cost = loaded(v8(item8('building', { cloneFromBuilding: 'BUILDING_LIBRARY', availability: { mode: 'freeOnly' }, extraColumns: { Cost: 70 } })));
    expect(cost.view().get('Cost')).toBe(-1);
    expect(cost.changed).toEqual([expect.stringMatching(/production cost was set by hand to 70.*the game now gets no cost \(-1\).*The box keeps 70/)]);
    const slots = loaded(v8(item8('building', { cloneFromBuilding: 'BUILDING_MUSEUM', availability: { mode: 'freeOnly' }, extraColumns: { GreatWorkCount: 0 } })));
    expect(slots.view().get('GreatWorkCount')).toBe(-1);
    expect(slots.changed).toEqual([expect.stringMatching(/Great Work slots were set by hand to 0.*the game now gets -1/)]);
  });

  it('i_extra_hills_only: a hand-set "Also on hills" says the box now lists hills too; the same value in both says nothing', () => {
    const imp = (fields: Record<string, unknown>) =>
      v8(item8('improvement', { cloneFromImprovement: 'IMPROVEMENT_FARM', availability: { mode: 'everyone' }, builderUnits: ['UNIT_WORKER'], childRows: { Improvement_ValidTerrains: { added: [{ TerrainType: 'TERRAIN_GRASS' }] } }, ...fields }));
    for (const v of [1, true, '1']) {
      expect(loaded(imp({ extraColumns: { HillsMakesValid: v } })).changed).toEqual([expect.stringMatching(/“Also on hills” was set by hand.*now also lists hills/)]);
    }
    // Yes/No, true/false and 1/0 are one value: no note.
    expect(loaded(imp({ hillsMakesValid: true, extraColumns: { HillsMakesValid: true } })).changed).toEqual([]);
    expect(loaded(imp({ hillsMakesValid: true, extraColumns: { HillsMakesValid: '1' } })).changed).toEqual([]);
    expect(loaded(v8(item8('unit', { cloneFromUnit: 'UNIT_WARRIOR', availability: { mode: 'everyone' }, combat: 9, extraColumns: { Combat: '9' } }))).changed).toEqual([]);
  });

  it('c_fu_game_unique, c_fu_ship_dlc: an ability\'s free unit that was another civilization\'s unique unit is its base kind, said', () => {
    for (const [unit, base] of [['UNIT_AMERICAN_MINUTEMAN', 'Musketman'], ['UNIT_KOREAN_TURTLE_SHIP', 'Caravel']]) {
      const { p, changed } = loaded(v8(item8('civilization', { leaderName: 'L', trait: { name: 'T', modifiers: {}, freeUnit: unit, freeUnitPrereqTech: 'TECH_GUNPOWDER' } })));
      expect((p.components[0] as CivilizationComponent).ext.ability.columns.FreeUnit).toMatch(/^UNITCLASS_/);
      expect(changed).toEqual([expect.stringMatching(new RegExp(`another civilization’s unique unit.*the ordinary ${base}`))]);
    }
  });

  it('c_two_civs_same_free: a free unit naming this mod\'s unique unit keeps it by its class (the game gets its base’s)', () => {
    const civ = item8('civilization', { leaderName: 'L', trait: { name: 'T', modifiers: {}, freeUnit: 'UNIT_FH_A' } }, 'c');
    const other = item8('civilization', { leaderName: 'M', trait: { name: 'U', modifiers: {}, freeUnit: 'UNIT_FH_A' } }, 'd');
    const unit = item8('unit', { cloneFromUnit: 'UNIT_WARRIOR', availability: { mode: 'unique', civilizationComponentId: 'd' } }, 'a');
    const { p, changed } = loaded(v8(civ, other, unit));
    expect((p.components[0] as CivilizationComponent).ext.ability.columns.FreeUnit).toBe('UNITCLASS_FH_A');
    expect(changed).toEqual([]);
    const sql = generateMod(p).files.map((f) => String(f.content)).join('\n');
    expect(sql).toContain("FreeUnit = 'UNITCLASS_WARRIOR'");
  });

  it('a fraction in a whole-number column is refused, on a change and on a new item alike, every format', () => {
    const { p } = loaded(v8(item8('unit', { cloneFromUnit: 'UNIT_WARRIOR', availability: { mode: 'everyone' }, extraColumns: { Moves: 2.5, Combat: 7.5 } })));
    expect(errors(p)).toEqual(expect.arrayContaining([expect.stringMatching(/“Moves” \(Modders: Moves\) must be a whole number, but it is set to 2.5/), expect.stringMatching(/must be a whole number, but it is set to 7.5/)]));
    const tweak = { formatVersion: 9, properties: { name: 'M', typePrefix: 'FH', frozenTypePrefix: 'FH' }, assets: [], components: [{ id: 't', kind: 'tweak', name: 'Tw', target: 'unit', targetType: 'UNIT_WARRIOR', changes: { Combat: 0.5 } }] };
    expect(errors(loadProject(tweak)).filter((m) => m.startsWith('“Tw”'))).toEqual([expect.stringMatching(/“Combat strength” \(Modders: Combat\) must be a whole number, but it is set to 0.5/)]);
  });

  it('refuses at load a format-9 "changes" or "leaderChanges" that is not a set of settings', () => {
    const civ = { id: 'c', kind: 'civilization', name: 'C' };
    const file = (c: Record<string, unknown>) => ({ formatVersion: 9, properties: { name: 'M' }, assets: [], components: [c] });
    expect(() => loadProject(file({ ...civ, changes: null }))).toThrow(/In the file: part 1, changes/);
    expect(() => loadProject(file({ ...civ, leaderChanges: [3] }))).toThrow(/In the file: part 1, leaderChanges/);
    expect(() => loadProject(file({ id: 'u', kind: 'unit', name: 'U', changes: [1] }))).toThrow(/In the file: part 1, changes/);
  });

  it('c_hand_tech_only: a technology for a free unit set by hand with no free unit is not written, and that is said', () => {
    const { p, changed } = loaded(v8(item8('civilization', { leaderName: 'L', trait: { name: 'T', modifiers: { FreeUnitPrereqTech: 'TECH_POTTERY' }, freeUnit: null, freeUnitPrereqTech: null } })));
    expect((p.components[0] as CivilizationComponent).ext.ability.columns).toEqual({ FreeUnitPrereqTech: 'TECH_POTTERY' });
    expect(changed).toEqual([expect.stringMatching(/“Given when you research” \(“Pottery”\) was set by hand with no free unit; it does nothing without one, and is no longer written/)]);
  });

  it('a technology for a free unit with no free unit is a warning that it does nothing, not an error', () => {
    const { p } = loaded(v8(item8('civilization', { leaderName: 'L', trait: { name: 'T', modifiers: {}, freeUnit: null, freeUnitPrereqTech: 'TECH_POTTERY' } })));
    expect(errors(p).filter((m) => /Given when you research/.test(m))).toEqual([]);
    expect(warnings(p)).toEqual(expect.arrayContaining([expect.stringMatching(/“Given when you research” is set but no free unit is chosen, so it does nothing/)]));
  });

  it('refuses a placement rule or "Also on hills" other than Yes or No, as format 8 did', () => {
    const b = loaded(v8(item8('building', { cloneFromBuilding: 'BUILDING_LIBRARY', availability: { mode: 'everyone' }, extraColumns: { Water: 5 } }))).p;
    expect(errors(b)).toEqual(expect.arrayContaining([expect.stringMatching(/\(Modders: Water\) is Yes or No \(1 or 0\), but it is set to 5/)]));
    const i = loaded(v8(item8('improvement', { cloneFromImprovement: 'IMPROVEMENT_MINE', availability: { mode: 'everyone' }, builderUnits: ['UNIT_WORKER'], extraColumns: { HillsMakesValid: 7 } }))).p;
    expect(errors(i)).toEqual(expect.arrayContaining([expect.stringMatching(/\(Modders: HillsMakesValid\) is Yes or No \(1 or 0\), but it is set to 7/)]));
  });

  it('words the notice with the boxes\' words, the modders\' name in brackets at most', () => {
    const { changed } = loaded(
      v8(
        item8('unit', { cloneFromUnit: 'UNIT_WARRIOR', availability: { mode: 'everyone' }, changes: { Combat: 3 } }),
        item8('civilization', { leaderName: 'L', leaderChanges: { DiploBalance: 3 }, personality: { Boldness: 9 } }, 'c')
      )
    );
    expect(changed.join(' ')).not.toMatch(/"changes"|"leaderChanges"/);
    expect(changed[0]).toMatch(/“Combat strength” \(Combat\)/);
    expect(changed.join(' ')).toMatch(/\(DiploBalance\)/);
    expect(changed.join(' ')).toMatch(/typed into the file by hand as “Boldness” \(9\) was never written \(5CAM kept “Boldness” under another name\)/);
  });
});


/** A format-9 file with these components, each as the format-9 app saved it (its fields as given). */
function v9(components: Record<string, unknown>[], assets: Record<string, unknown>[] = []): unknown {
  // Gods and Kings ticked: its beliefs ship with it, and format 11 would otherwise say the mod now requires it.
  return { formatVersion: 9, properties: { name: 'M', typePrefix: 'FH', frozenTypePrefix: 'FH', requiresGodsAndKings: true }, components, assets };
}
const load9 = (components: Record<string, unknown>[], changed: string[] = []) => loadProject(v9(components), [], changed).components;

describe('format 9 → 10: one item edit for everything', () => {
  it('a new item: kind → area, what it is based on → row, changes → columns, childRows → lists, its texts and icon by place', () => {
    const changed: string[] = [];
    const [u, b, t, belief] = load9(
      [
        { id: 'u', kind: 'unit', name: 'U', cloneFromUnit: 'UNIT_ARCHER', noCopiedEffects: true, availability: { mode: 'everyone' }, changes: { Combat: 7 }, childRows: { Unit_Flavors: { added: [{ FlavorType: 'FLAVOR_RANGED', Flavor: 3 }] } }, helpText: 'Help.', strategyText: '  ', civilopediaText: '', iconAssetId: null },
        { id: 'b', kind: 'building', name: 'B', cloneFromBuilding: 'BUILDING_LIBRARY', availability: { mode: 'national' }, changes: {}, helpText: '', strategyText: '', civilopediaText: 'Pedia.', quote: 'Quote.', iconAssetId: 'img' },
        { id: 't', kind: 'technology', name: 'T', changes: { Cost: 40, Era: 'ERA_ANCIENT', GridX: 2, GridY: 5 }, leadsTo: ['TECH_PHILOSOPHY'], helpText: '', quote: 'Q', civilopediaText: '', iconAssetId: null },
        { id: 'be', kind: 'belief', name: 'Be', cloneFrom: 'BELIEF_GOD_SEA', changes: {}, helpText: 'Its effect.', civilopediaText: '', iconAssetId: null },
      ],
      changed
    );
    expect(u).toMatchObject({ area: 'unit', row: { new: 'UNIT_ARCHER', noCopiedEffects: true }, columns: { Combat: 7 }, lists: { Unit_Flavors: { added: [{ FlavorType: 'FLAVOR_RANGED', Flavor: 3 }] } }, ext: { availability: { mode: 'everyone' } } });
    // A blank text is left out (format 9 wrote nothing for it); words of spaces only are kept, as format 9 wrote them.
    expect(u!.texts).toEqual({ Help: 'Help.', Strategy: '  ' });
    expect(u!.assets).toEqual({});
    expect(b).toMatchObject({ texts: { Civilopedia: 'Pedia.', Quote: 'Quote.' }, assets: { icon: 'img' }, ext: { availability: { mode: 'national' } } });
    expect(t).toMatchObject({ area: 'technology', row: { new: null }, texts: { Quote: 'Q' }, ext: { leadsTo: ['TECH_PHILOSOPHY'] } });
    // A belief's help text is its Description (its name is its ShortDescription), as the game's beliefs hold it.
    expect(belief!.texts).toEqual({ Description: 'Its effect.' });
    for (const c of [u, b, t, belief]) expect(Object.keys(c!).filter((k) => ['kind', 'changes', 'childRows', 'helpText', 'cloneFromUnit', 'iconAssetId', 'availability'].includes(k))).toEqual([]);
    expect(changed).toEqual([]);
  });

  it('a change: target → area, targetType → row, its new name and description by its area\'s columns, its other texts as they were', () => {
    const changed: string[] = [];
    const [w, be, cs, rules, promo] = load9(
      [
        { id: 'w', kind: 'tweak', name: 'W', target: 'unit', targetType: 'UNIT_WARRIOR', changes: { Combat: 9 }, rename: 'Brave', description: 'Stronger.', texts: { Strategy: 'Early.' } },
        { id: 'be', kind: 'tweak', name: 'Be', target: 'belief', targetType: 'BELIEF_GOD_SEA', changes: {}, rename: 'Sea Lord', description: 'More.' },
        { id: 'cs', kind: 'tweak', name: 'Cs', target: 'cityState', targetType: 'MINOR_CIV_GENEVA', changes: {}, rename: '', texts: { Adjective: 'Genfer', Civilopedia: '' } },
        { id: 'r', kind: 'tweak', name: 'R', target: 'defines', targetType: '', changes: { CITY_STRENGTH_DEFAULT: 900 }, rename: '', ruleFilter: 'city' },
        { id: 'p', kind: 'tweak', name: 'P', target: 'promotion', targetType: 'PROMOTION_SIEGE', changes: {}, rename: '', noPrereqOr: true },
      ],
      changed
    );
    expect(w).toMatchObject({ area: 'unit', row: { existing: 'UNIT_WARRIOR' }, columns: { Combat: 9 }, texts: { Description: 'Brave', Help: 'Stronger.', Strategy: 'Early.' }, ext: {} });
    expect(be!.texts).toEqual({ ShortDescription: 'Sea Lord', Description: 'More.' });
    expect(cs!.texts).toEqual({ Adjective: 'Genfer' });
    expect(rules).toMatchObject({ area: 'defines', row: { existing: '' }, ext: { ruleFilter: 'city' } });
    expect(promo).toMatchObject({ area: 'promotion', ext: { noPrereqOr: true } });
    expect(changed).toEqual([]);
  });

  it('a civilization: three linked item edits; its city look its three ArtStyle columns', () => {
    const changed: string[] = [];
    const [civ] = load9(
      [
        {
          ...asFormat9(newCivilization('Rome')),
          id: 'civ',
          adjective: 'Roman',
          shortDescription: 'The Roman Republic',
          dawnOfManQuote: 'Hail.',
          civilopediaText: 'Old.',
          leaderName: 'Caesar',
          leaderDbName: 'CAESAR',
          leaderChanges: { Boldness: 9 },
          trait: { name: 'Roads', dbName: 'ROADS', description: 'All roads.', modifiers: { WonderProductionModifier: 10 } },
          cityLook: 'greco-roman',
          iconAssetId: 'i1',
          alphaIconAssetId: 'i2',
          leaderIconAssetId: 'i3',
          dawnOfManImageAssetId: 'i4',
        },
      ],
      changed
    ) as CivilizationComponent[];
    expect(civ).toMatchObject({
      area: 'civilization',
      row: { new: null },
      columns: { ArtStyleType: 'ARTSTYLE_GRECO_ROMAN', ArtStyleSuffix: '_MED', ArtStylePrefix: 'MEDITERRANEAN' },
      texts: { Description: 'The Roman Republic', Adjective: 'Roman', Civilopedia: 'Old.', DawnOfManQuote: 'Hail.' },
      assets: { icon: 'i1', alphaIcon: 'i2', dawnOfMan: 'i4' },
      ext: {
        leader: { name: 'Caesar', dbName: 'CAESAR', columns: { Boldness: 9 }, texts: {}, assets: { icon: 'i3' } },
        ability: { name: 'Roads', dbName: 'ROADS', columns: { WonderProductionModifier: 10 }, texts: { Description: 'All roads.' }, assets: {} },
      },
    });
    expect(changed).toEqual([]);
  });

  it('says what format 9 kept but never wrote, and removes it: a new name or description a part of the game has none of, words for another text, a hand city look, an unknown city look, fields it never read', () => {
    const changed: string[] = [];
    const comps = load9(
      [
        { id: 'r', kind: 'tweak', name: 'Rules', target: 'defines', targetType: '', changes: {}, rename: 'Odd', description: 'Odd too.' },
        { id: 'l', kind: 'tweak', name: 'Leader', target: 'leader', targetType: 'LEADER_WASHINGTON', changes: {}, rename: 'George', description: 'None.' },
        { id: 'w', kind: 'tweak', name: 'Warrior', target: 'unit', targetType: 'UNIT_WARRIOR', changes: {}, rename: '', texts: { Quote: 'No quote here.' } },
        { ...asFormat9(newCivilization('Hand')), id: 'c1', changes: { ArtStyleType: 'ARTSTYLE_ASIAN' } },
        { ...asFormat9(newCivilization('Odd')), id: 'c2', cityLook: 'martian' },
        { ...asFormat9(newImprovement('Field')), id: 'i', noCopiedEffects: true },
        { ...asFormat9(newUnit('Stray')), id: 'u', personality: { Boldness: 3 } },
      ],
      changed
    );
    expect(comps.find((c) => c.id === 'r')!.texts).toEqual({});
    expect(comps.find((c) => c.id === 'l')!.texts).toEqual({ Description: 'George' });
    expect(comps.find((c) => c.id === 'w')!.texts).toEqual({});
    expect(comps.find((c) => c.id === 'c1')!.columns).toEqual({});
    expect(comps.find((c) => c.id === 'c2')!.columns).toEqual({});
    expect(comps.find((c) => c.id === 'i')!.row).toEqual({ new: 'IMPROVEMENT_FARM' });
    expect(changed).toEqual([
      '“Rules”: its new name (“Odd”) was never written, as a change cannot rename the game rule, and was removed',
      '“Rules”: its new description was never written, as the game rule has no description a change can give, and was removed',
      '“Leader”: its new description was never written, as the leader has no description a change can give, and was removed',
      '“Warrior”: its words for “Quote” were never written, as that is not a text a change of it can give, and were removed',
      '“Hand”: its settings typed into the file by hand for the city look (ArtStyleType) were never written (5CAM sets them from the city look) and were removed',
      '“Odd”: its city look “martian” is not one 5CAM knows; it was removed, so its cities look like those of the civilization it looks like',
      '“Field”: its switch “Start with no copied effects” was never read by the export (it copies its base whole) and was removed',
      '“Stray”: settings 5CAM never read (personality) were kept in the file by hand and were removed',
    ]);
  });

  it('refuses a value of the wrong type: a text, an image or a base that is not text, a city look that is not one', () => {
    const bad = (c: Record<string, unknown>) => () => load9([c]);
    expect(bad({ ...asFormat9(newUnit('U')), helpText: 5 })).toThrow(/its help text cannot be read.*helpText: 5 is not text/);
    expect(bad({ ...asFormat9(newUnit('U')), iconAssetId: 3 })).toThrow(/its icon cannot be read.*3 is not an image/);
    expect(bad({ ...asFormat9(newUnit('U')), cloneFromUnit: 7 })).toThrow(/its “Based on” choice cannot be read/);
    expect(bad({ ...asFormat9(newUnit('U')), noCopiedEffects: 'yes' })).toThrow(/its “Start with no copied effects” switch cannot be read/);
    expect(bad({ ...asFormat9(newCivilization('C')), cityLook: 4 })).toThrow(/its city look cannot be read/);
    expect(bad({ ...asFormat9(newCivilization('C')), trait: { name: 'T', description: '', modifiers: { X: [1] } } })).toThrow(/its unique ability’s settings cannot be read.*trait\.modifiers\.X/);
    expect(bad({ id: 't', kind: 'tweak', name: 'T', target: 'galaxy', targetType: 'X', changes: {}, rename: '' })).toThrow(/its choice of what kind of thing it changes cannot be read/);
    // A null text or image is nothing, as format 9 read it.
    expect(load9([{ ...asFormat9(newUnit('U')), helpText: null, iconAssetId: null }])[0]).toMatchObject({ texts: {}, assets: {} });
  });

  it('a format-10 file of the wrong shape is refused at load, not crashed on later', () => {
    const file = (c: Record<string, unknown>) => () => loadProject({ formatVersion: 10, properties: { name: 'M' }, components: [c], assets: [] });
    const unit = JSON.parse(JSON.stringify(newUnit('U'))) as Record<string, unknown>;
    expect(file({ ...unit, area: 'trait', row: { new: 'TRAIT_X' } })).toThrow(/its kind cannot be read.*row\.new/);
    expect(file({ ...unit, row: { new: 'UNIT_WARRIOR', existing: 'X' } })).toThrow(/its choice of what it changes or is based on/);
    expect(file({ ...unit, row: { new: null } })).toThrow(/its “Based on” choice/);
    expect(file({ ...unit, area: 'galaxy' })).toThrow(/does not know its kind.*galaxy/);
    expect(file({ ...unit, columns: [1] })).toThrow(/its settings cannot be read/);
    expect(file({ ...unit, texts: { Help: 5 } })).toThrow(/its texts cannot be read.*texts\.Help/);
    expect(file({ ...unit, assets: { icon: null } })).toThrow(/its pictures or sounds cannot be read.*assets\.icon/);
    expect(file({ ...unit, ext: { availability: 'everyone' } })).toThrow(/its “Who can build it\?” choice cannot be read/);
    const civ = JSON.parse(JSON.stringify(newCivilization('C'))) as CivilizationComponent;
    expect(file({ ...civ, ext: { ...civ.ext, leader: { columns: {} } } } as unknown as Record<string, unknown>)).toThrow(/its leader/);
    expect(file({ ...civ, row: { new: 'CIVILIZATION_ROME' } } as unknown as Record<string, unknown>)).toThrow(/its “Based on” choice/);
    // A missing record is filled empty; a missing ext from the factory.
    const sparse = loadProject({ formatVersion: 10, properties: { name: 'M' }, components: [{ id: 'u', area: 'unit', row: { new: 'UNIT_ARCHER' }, name: 'U' }], assets: [] }).components[0]!;
    expect(sparse).toMatchObject({ columns: {}, texts: {}, assets: {}, ext: { availability: { mode: 'everyone' } } });
  });
});

describe('format 10 → 11: a choice per expansion or pack', () => {
  const v10 = () => read('v10.5cam.json') as { properties: Record<string, unknown> } & Record<string, unknown>;
  /** The .modinfo's Dependencies section of a project, as the export writes it. */
  const dependencies = (p: ModProject) => {
    const modinfo = renderModinfo({ properties: p.properties, files: [], updateDatabase: [], packages: requiredPackages(p.properties, packageNeeds(p)).map((x) => x.guid) });
    return /<Dependencies>([\s\S]*?)<\/Dependencies>/.exec(modinfo)?.[1]?.trim().split('\n').map((l) => l.trim()) ?? [];
  };

  it('the v10 fixture: ticks and a typed rule become choices, said; the export requires what its parts need', () => {
    const changed: string[] = [];
    const p = loadProject(v10(), [], changed);
    expect(p.properties.packages).toEqual({ braveNewWorld: 'require', spainInca: 'require' });
    expect(Object.keys(p.properties)).not.toContain('requiresGodsAndKings');
    expect(Object.keys(p.properties)).not.toContain('requiresBraveNewWorld');
    // The typed rule for Spain and Inca went; the rule for another mod and a reference to a pack stay.
    expect(p.properties.modRelationships).toEqual([
      { relation: 'dependency', target: 'mod', id: '5CA0FFFF-0000-4000-8000-0000000000BB', title: 'Another mod' },
      { relation: 'reference', target: 'dlc', id: '0E3751A1-F840-4E1B-9706-519BF484E59D' },
    ]);
    expect(changed).toEqual([
      'Mod properties: the rule that the mod needs Spain and Inca is now its choice “Always require” under What players need, and the rule was removed',
      'Mod properties: the mod now requires Gods and Kings, needed by “Atlantis”: its leader scene (Netherlands); the older version did not require it. To leave it out, choose “Don’t require” under What players need',
      // The Statue of Zeus is shipped by Brave New World too, which the mod required already.
      'Mod properties: the mod now requires Wonders of the Ancient World, needed by “Tomb”: its base building (Mausoleum of Halicarnassus); the older version did not require it. To leave it out, choose “Don’t require” under What players need',
    ]);
    // What the format-10 app wrote (its BNW tick, the typed rule as typed, the other mod), and what is written now.
    expect(dependencies(p)).toEqual([
      '<Dlc id="0E3751A1-F840-4e1b-9706-519BF484E59D" minversion="0" maxversion="999" />',
      '<Dlc id="6DA07636-4123-4018-B643-6575B4EC336B" minversion="0" maxversion="999" />',
      '<Dlc id="B685D5DE-7CCA-4e75-81B4-2F60754E6330" minversion="0" maxversion="999" />',
      '<Dlc id="BBB0D085-A0B1-4475-B007-3E549CF3ADC3" minversion="0" maxversion="999" />',
      '<Mod id="5CA0FFFF-0000-4000-8000-0000000000BB" minversion="0" maxversion="999" title="Another mod" />',
    ]);
    // No warning about a pack is left: each is required.
    expect(validateProject(p).filter((i) => /comes with/.test(i.message))).toEqual([]);
  });

  it('Brave New World not ticked stays not required; Gods and Kings ticked is always required', () => {
    const raw = v10();
    raw.properties = { ...raw.properties, requiresBraveNewWorld: false, requiresGodsAndKings: true, modRelationships: [] };
    const p = loadProject(raw);
    expect(p.properties.packages).toEqual({ braveNewWorld: 'dontRequire', godsAndKings: 'require' });
    expect(dependencies(p)).not.toContain('<Dlc id="6DA07636-4123-4018-B643-6575B4EC336B" minversion="0" maxversion="999" />');
  });

  it('religions, Great Works, city focuses and roads come through as they were; only the properties change', () => {
    // These items came with format 10: a format-10 file of each coverage project, with
    // each pair of ticks, opens with every item byte for byte the same.
    const seen = new Set<string>();
    for (const [name, build] of Object.entries({ everyKindProject, everyChangeAreaProject, greatWorksProject })) {
      const p = build();
      const rest: Record<string, unknown> = { ...p.properties };
      delete rest.packages;
      for (const [gk, bnw] of [[false, true], [true, true], [false, false]] as const) {
        const ten = JSON.parse(JSON.stringify({ ...p, formatVersion: 10, properties: { ...rest, requiresGodsAndKings: gk, requiresBraveNewWorld: bnw } }));
        const up = loadProject(ten);
        // Everything but the properties, in the order the file holds it.
        const apart = (x: ModProject) => JSON.stringify({ ...x, properties: null });
        expect(apart(up), `${name} ${gk} ${bnw}`).toBe(apart(loadProject(JSON.parse(JSON.stringify(p)))));
        for (const c of up.components) seen.add(isTweak(c) ? `change:${c.area}` : kindOf(c));
      }
    }
    expect([...seen]).toEqual(expect.arrayContaining(['religion', 'greatWork', 'process', 'change:route', 'change:process']));
  });

  it('a format-11 file with a choice the app does not know is refused', () => {
    const p = loadProject(v10());
    expect(() => loadProject({ ...p, properties: { ...p.properties, packages: { atlantisPack: 'require' } } })).toThrow(/an expansion or pack that 5CAM does not know.*atlantisPack/);
    expect(() => loadProject({ ...p, properties: { ...p.properties, packages: { korea: 'maybe' } } })).toThrow(/its choice for Korea, under Mod properties.*should be one of "auto", "require", "dontRequire"/);
    expect(() => loadProject({ ...p, properties: { ...p.properties, packages: ['korea'] } })).toThrow('its choices of expansions and packs');
  });
});
