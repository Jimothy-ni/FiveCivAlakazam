/**
 * Loops between technologies and policies, building classes, free
 * units, instant builds and partly edited calendars, as the game
 * will hold them.
 */
import { civilizationStarter } from './support/starter';
import { describe, it, expect } from 'vitest';
import {
  newBuilding,
  newEra,
  newGameSpeed,
  newImprovement,
  newPolicy,
  newProject,
  newTechnology,
  newTweak,
  newUnit,
  techEraChange,
} from '../src/core/factory';
import { generateMod } from '../src/core/generate';
import { validateProject } from '../src/core/validate';
import { loadProject } from '../src/core/migrate';
import { componentTypeName } from '../src/core/ids';
import { UNIT_BY_TYPE } from '../src/core/schema/catalog';
import { defaultUnitForBase } from '../src/core/uniqueReplacement';
import { calendar } from '../src/core/schema/gameSpeedCalendar';
import { speedSteps } from './support/speedSteps';
import { CURRENT_FORMAT_VERSION, type ModComponent, type ModProject, type ValidationIssue, helpTextColumn, isTweak, withText } from '../src/core/types';
import { rows, runOnRealDb, generatedSql } from './support/civ5dbReal';
import { freeUnitsEdit, pickEdit, yieldEdit } from './support/lists';
import { asFormat9 } from './support/format9';

const projectOf = (...cs: ModComponent[]): ModProject => {
  const p = newProject('Scratch', 'T');
  p.components.push(...cs);
  return p;
};
const T = (c: ModComponent) => componentTypeName(isTweak(c) ? 'unit' : c.area, c, '');
const issues = (p: ModProject, id?: string): ValidationIssue[] => validateProject(p).filter((i) => !id || i.componentId === id);
const errors = (p: ModProject, id?: string) => issues(p, id).filter((i) => i.severity === 'error');
const warnings = (p: ModProject, id?: string) => issues(p, id).filter((i) => i.severity === 'warning');
const ALL = /^(Buildings|BuildingClasses|Building_.*|Units|UnitClasses|Unit_.*|UnitGameplay2DScripts|Technologies|Technology_.*|Improvements|Improvement_.*|Builds|BuildFeatures|Resources|Resource_.*|Policies|Policy_.*|GameSpeeds|GameSpeed_.*|Language_en_US)$/;

/** A change to the game that makes Agriculture require Pottery (which needs Agriculture). */
function agricultureNeedsPottery() {
  const tw = newTweak('Agri');
  tw.area = 'technology';
  tw.row = { existing: 'TECH_AGRICULTURE' };
  tw.lists = { Technology_PrereqTechs: { added: [{ PrereqTech: 'TECH_POTTERY' }] } };
  return tw;
}

describe('technology loops on the tree as the game will hold it', () => {
  it('finds a loop a change to the game closes, with no technology in the mod', () => {
    const tw = agricultureNeedsPottery();
    const e = errors(projectOf(tw), tw.id).filter((i) => i.field === 'Technology_PrereqTechs');
    expect(e).toHaveLength(1);
    // The stray prerequisite comes first.
    expect(e[0]!.message).toMatch(/^“Agri”: Pottery, added to what Agriculture requires, closes a loop: Pottery already needs Agriculture first \(Pottery needs Agriculture\)/);
  });

  it('finds a loop through a mod technology, its Leads to and a change to the game, once', () => {
    const t = newTechnology('Gizmo', 'ERA_ANCIENT');
    t.lists = { ...t.lists, Technology_PrereqTechs: pickEdit('PrereqTech', ['TECH_AGRICULTURE']) };
    t.columns = { ...t.columns, GridX: 1 };
    t.ext.leadsTo = ['TECH_POTTERY'];
    const tw = agricultureNeedsPottery();
    const p = projectOf(t, tw);
    const loops = errors(p).filter((i) => /closes a loop/.test(i.message));
    // Pottery → Agriculture (the change) and Pottery → Gizmo → Agriculture (Leads to): two loops, each once.
    expect(loops.map((i) => i.field).sort()).toEqual(['Technology_PrereqTechs', 'ext.leadsTo']);
  });

  it('a removed game prerequisite breaks a loop it would otherwise close', () => {
    const tw = agricultureNeedsPottery();
    const other = newTweak('Pottery');
    other.area = 'technology';
    other.row = { existing: 'TECH_POTTERY' };
    other.lists = { Technology_PrereqTechs: { removed: [{ PrereqTech: 'TECH_AGRICULTURE' }] } };
    expect(errors(projectOf(tw, other)).filter((i) => /loop/.test(i.message))).toEqual([]);
  });

  it('names the stray prerequisite first when Requires closes the loop', () => {
    const t = newTechnology('Late Farming', 'ERA_ANCIENT');
    const tw = newTweak('Pottery');
    tw.area = 'technology';
    tw.row = { existing: 'TECH_POTTERY' };
    const p = projectOf(t, tw);
    tw.lists = { Technology_PrereqTechs: { added: [{ PrereqTech: componentTypeName('technology', t, '') }] } };
    t.lists = { ...t.lists, Technology_PrereqTechs: pickEdit('PrereqTech', ['TECH_POTTERY']) };
    const e = errors(p).filter((i) => /closes a loop/.test(i.message));
    expect(e).toHaveLength(1);
    expect(e[0]!.message).toMatch(/“Late Farming” already needs Pottery first|Pottery in Requires closes a loop/);
  });
});

describe('policy Requires loops between this mod’s policies', () => {
  it('finds a two-policy loop and a three-policy loop, each once', () => {
    const a = newPolicy('PA');
    const b = newPolicy('PB');
    a.lists = { Policy_PrereqPolicies: { added: [{ PrereqPolicy: T(b) }] } };
    b.lists = { Policy_PrereqPolicies: { added: [{ PrereqPolicy: T(a) }] } };
    const two = errors(projectOf(a, b)).filter((i) => /closes a loop/.test(i.message));
    expect(two).toHaveLength(1);
    expect(two[0]!.field).toBe('Policy_PrereqPolicies');
    expect(two[0]!.message).toMatch(/^“PA”: “PB” in Requires closes a loop/);

    const c = newPolicy('PC');
    b.lists = { Policy_PrereqPolicies: { added: [{ PrereqPolicy: T(c) }] } };
    c.lists = { Policy_PrereqPolicies: { added: [{ PrereqPolicy: T(a) }] } };
    expect(errors(projectOf(a, b, c)).filter((i) => /closes a loop/.test(i.message))).toHaveLength(1);
    // A chain is not a loop.
    c.lists = {};
    expect(errors(projectOf(a, b, c)).filter((i) => /closes a loop/.test(i.message))).toEqual([]);
  });
});

it('names the class default for every unit base and writes the Great War Infantry override for Foreign Legion', () => {
  const [civ, unit] = civilizationStarter('Otter Shore');
  unit.row.new = 'UNIT_FRENCH_FOREIGNLEGION';
  const p = projectOf(civ, unit);
  const db = runOnRealDb(p, /^(Units|UnitClasses|Unit_.*|UnitGameplay2DScripts|Civilization_UnitClassOverrides)$/);
  const defaults = new Map(rows(db, 'SELECT u.Type, c.DefaultUnit FROM Units u JOIN UnitClasses c ON c.Type = u.Class').map((r) => [r.Type, r.DefaultUnit]));
  for (const type of UNIT_BY_TYPE.keys()) expect(defaultUnitForBase(type), type).toBe(defaults.get(type));
  expect(rows(db, 'SELECT UnitClassType FROM Civilization_UnitClassOverrides WHERE UnitType = ?', T(unit))).toEqual([{ UnitClassType: 'UNITCLASS_GREAT_WAR_INFANTRY' }]);
  expect(generateMod(p).explain.find((e) => e.title === 'Unit: ' + unit.name)!.details).toContain('Unique to Otter Shore: replaces the Great War Infantry.');
  db.close();
});

describe('building classes and wonders', () => {
  it('a National Wonder cannot be bought and is never captured, like every base one', () => {
    const b = newBuilding('Nat');
    b.row = { ...b.row, new: 'BUILDING_MARKET' };
    b.ext.availability = { mode: 'national' };
    const db = runOnRealDb(projectOf(b), ALL);
    expect(rows(db, 'SELECT ConquestProb, HurryCostModifier FROM Buildings WHERE Type = ?', T(b))).toEqual([{ ConquestProb: 0, HurryCostModifier: -1 }]);
  });

  it('"Everyone" on a wonder base makes an unlimited class', () => {
    const w = newBuilding('World');
    w.row = { ...w.row, new: 'BUILDING_HEROIC_EPIC' };
    const db = runOnRealDb(projectOf(w), ALL);
    expect(rows(db, 'SELECT MaxGlobalInstances, MaxTeamInstances, MaxPlayerInstances FROM BuildingClasses WHERE DefaultBuilding = ?', T(w))).toEqual([
      { MaxGlobalInstances: -1, MaxTeamInstances: -1, MaxPlayerInstances: -1 },
    ]);
    const tombs = newBuilding('Tombs');
    tombs.row = { ...tombs.row, new: 'BUILDING_PYRAMID' };
    const db2 = runOnRealDb(projectOf(tombs), ALL);
    expect(rows(db2, 'SELECT MaxGlobalInstances, MaxTeamInstances, MaxPlayerInstances FROM BuildingClasses WHERE DefaultBuilding = ?', T(tombs))).toEqual([
      { MaxGlobalInstances: -1, MaxTeamInstances: -1, MaxPlayerInstances: -1 },
    ]);
    db.close();
    db2.close();
  });

  it('"Nobody (only given free)" writes a building no one can build, with no technology, given free by a unique ability', () => {
    const [civ] = civilizationStarter('Carriers');
    const b = newBuilding('Carrier');
    b.ext.availability = { mode: 'freeOnly' };
    civ.ext.ability.columns = { ...civ.ext.ability.columns, FreeBuilding: T(b) };
    civ.ext.ability.texts = withText(civ.ext.ability.texts, 'Description', 'Every city makes 1 more Production.');
    const p = projectOf(civ, b);
    const db = runOnRealDb(projectOf(b), ALL);
    expect(rows(db, 'SELECT Cost, FaithCost, PrereqTech, HurryCostModifier, NeverCapture, ConquestProb FROM Buildings WHERE Type = ?', T(b))).toEqual([
      { Cost: -1, FaithCost: 0, PrereqTech: null, HurryCostModifier: -1, NeverCapture: 1, ConquestProb: 0 },
    ]);
    expect(rows(db, 'SELECT MaxGlobalInstances, MaxPlayerInstances FROM BuildingClasses WHERE DefaultBuilding = ?', T(b))).toEqual([{ MaxGlobalInstances: -1, MaxPlayerInstances: -1 }]);
    expect(warnings(p, civ.id).filter((i) => i.field === 'FreeBuilding')).toEqual([]);
    expect(errors(p)).toEqual([]);
  });

  it('warns when a unique ability’s free building can be built by everyone; not that it waits for a technology', () => {
    const [civ] = civilizationStarter('Carriers');
    const b = newBuilding('Carrier'); // a Library copy: everyone, after Writing
    civ.ext.ability.columns = { ...civ.ext.ability.columns, FreeBuilding: T(b) };
    const w = warnings(projectOf(civ, b), civ.id).filter((i) => i.field === 'FreeBuilding').map((i) => i.message);
    expect(w.some((m) => /every civilization can also build/.test(m) && /Nobody \(only given free\)/.test(m))).toBe(true);
    // From the game's code (not yet tried in a game; G101): the ability's free building is given with no technology
    // check (CvCity::init), so its technology holds nothing back.
    expect(w.some((m) => /researched first/.test(m))).toBe(false);
    // A game building given free is the game's own way: no warning.
    civ.ext.ability.columns = { ...civ.ext.ability.columns, FreeBuilding: 'BUILDING_GRANARY' };
    expect(warnings(projectOf(civ, b), civ.id).filter((i) => i.field === 'FreeBuilding')).toEqual([]);
  });
});

describe('an instant build by a Worker', () => {
  it('warns when the Academy way is chosen and a builder is not a Great Person or the Work Boat', () => {
    const i = newImprovement('Quick Farm');
    i.ext.builderUnits = ['UNIT_WORKER'];
    i.ext.buildStyle = 'instant';
    const p = projectOf(i);
    const db = runOnRealDb(p, ALL);
    expect(rows(db, 'SELECT Time, Kill FROM Builds WHERE ImprovementType = ?', T(i))).toEqual([{ Time: null, Kill: 1 }]);
    const w = warnings(p, i.id).filter((x) => x.field === 'ext.buildStyle');
    expect(w).toHaveLength(1);
    expect(w[0]!.message).toMatch(/Worker may be used up/);
    i.ext.builderUnits = ['UNIT_SCIENTIST'];
    expect(warnings(projectOf(i), i.id).filter((x) => x.field === 'ext.buildStyle')).toEqual([]);
  });

  it('the sea-improvement warning names a field the editor shows', () => {
    const i = newImprovement('Reef');
    i.ext.builderUnits = ['UNIT_WORKBOAT'];
    i.lists = { ...i.lists, Improvement_ValidTerrains: pickEdit('TerrainType', ['TERRAIN_COAST']) };
    i.ext.buildStyle = 'worker';
    const w = warnings(projectOf(i), i.id).filter((x) => /Coast or Ocean/.test(x.message));
    expect(w.map((x) => x.field)).toEqual(['Improvement_ValidTerrains']);
  });

  it('a hand-edited bad build style names the Academy wording, not "using up the unit"', () => {
    const i = newImprovement('Odd');
    (i.ext as { buildStyle: unknown }).buildStyle = 'fast';
    const e = errors(projectOf(i), i.id).find((x) => x.field === 'ext.buildStyle')!;
    expect(e.message).toMatch(/Built the way the Academy is built/);
    expect(e.message).not.toMatch(/using up/);
  });
});

describe('free units a building keeps, removes and gives', () => {
  it('Remove in "What it keeps" plus the same unit typed in Free units keeps the typed unit', () => {
    const b = newBuilding('Big Tomb');
    b.row = { ...b.row, new: 'BUILDING_PYRAMID' };
    // One list since format 8: the same unit removed and added (a hand edit) keeps the added one, as the removal is written first.
    b.lists = { Building_FreeUnits: { ...freeUnitsEdit([{ unitType: 'UNIT_WORKER', count: 3 }]), removed: [{ UnitType: 'UNIT_WORKER' }] } };
    const db = runOnRealDb(projectOf(b), ALL);
    expect(rows(db, 'SELECT UnitType, NumUnits FROM Building_FreeUnits WHERE BuildingType = ?', T(b))).toEqual([{ UnitType: 'UNIT_WORKER', NumUnits: 3 }]);
    // Removed alone, it is removed.
    b.lists = { Building_FreeUnits: { removed: [{ UnitType: 'UNIT_WORKER' }] } };
    const db2 = runOnRealDb(projectOf(b), ALL);
    expect(rows(db2, 'SELECT UnitType FROM Building_FreeUnits WHERE BuildingType = ?', T(b))).toEqual([]);
  });

  it('the "nothing to remove" warning of Building_FreeUnits lands on the Free units field', () => {
    const b = newBuilding('Plain');
    b.lists = { Building_FreeUnits: { removed: [{ UnitType: 'UNIT_WORKER' }] } };
    const w = warnings(projectOf(b), b.id).filter((i) => /nothing to remove/.test(i.message));
    expect(w.map((i) => i.field)).toEqual(['Building_FreeUnits']);
  });
});

describe('projects saved in format 5', () => {
  /** A format-5 file, with the fields it had. */
  const oldFile = (components: Record<string, unknown>[]) => ({ ...newProject('Old', 'T'), formatVersion: 5, components });

  it('an era research cost of 100 meant "the same": it is unset on load and nothing is written', () => {
    const e = { ...asFormat9(newEra('Space')), researchPercent: 100 } as Record<string, unknown>;
    const p = loadProject(JSON.parse(JSON.stringify(oldFile([e]))));
    expect(p.formatVersion).toBe(CURRENT_FORMAT_VERSION);
    // (Unset: no ResearchPercent column of its own, format 9.)
    expect(p.components[0]!.columns.ResearchPercent).toBeUndefined();
    expect(generatedSql(p)).not.toMatch(/ResearchPercent/);
    // A value chosen in a current file is written, 100 included.
    const now = newEra('Space');
    now.columns = { ...now.columns, ResearchPercent: 100 };
    expect(generatedSql(projectOf(now))).toMatch(/ResearchPercent = 100/);
  });

  it('a building’s Quote extra column becomes its quote, written as the same text key', () => {
    const b = { ...asFormat9(newBuilding('W')), cloneFromBuilding: 'BUILDING_PYRAMID', availability: { mode: 'wonder' }, extraColumns: { Quote: 'TXT_KEY_WONDER_PYRAMIDS_QUOTE' } };
    const p = loadProject(JSON.parse(JSON.stringify(oldFile([b]))));
    const loaded = p.components[0]!;
    expect(loaded.texts.Quote).toBe('TXT_KEY_WONDER_PYRAMIDS_QUOTE');
    expect(loaded.columns).toEqual({});
    expect(errors(p)).toEqual([]);
    expect(generatedSql(p)).toMatch(/Quote = 'TXT_KEY_WONDER_PYRAMIDS_QUOTE'/);
  });

  it('Eras.Abbreviation, Technologies.Quote and Units.Class extra columns warn and are not written', () => {
    const e = { ...asFormat9(newEra('Space2')), extraColumns: { Abbreviation: 'TXT_KEY_ERA_7_ABBREV' } };
    const t = { ...asFormat9(newTechnology('X')), extraColumns: { Quote: 'TXT_KEY_OLD_TECH_QUOTE' } };
    const u = { ...asFormat9(newUnit('U')), extraColumns: { Class: 'UNITCLASS_ARCHER' } };
    const p = loadProject(JSON.parse(JSON.stringify(oldFile([e, t, u]))));
    expect(errors(p)).toEqual([]);
    const w = warnings(p).filter((i) => /is not written/.test(i.message));
    expect(w.map((i) => i.field).sort()).toEqual(['Abbreviation', 'Class', 'Quote']);
    const out = generateMod(p).files.map((f) => String(f.content)).join('\n');
    expect(out).not.toMatch(/TXT_KEY_ERA_7_ABBREV|TXT_KEY_OLD_TECH_QUOTE|UNITCLASS_ARCHER/);
  });
});

describe('a game speed calendar edited only in part', () => {
  it('counts the steps the database will hold, in place order (steps have places)', () => {
    const g = newGameSpeed('Long');
    g.row = { ...g.row, new: 'GAMESPEED_STANDARD' };
    g.lists = {
      GameSpeed_Turns: {
        removed: [{ Place: 1 }, { Place: 2 }],
        added: [{ Place: 9, MonthIncrement: 12, TurnsPerIncrement: 300 }],
      },
    };
    const p = projectOf(g);
    const db = runOnRealDb(p, ALL);
    const held = rows(db, 'SELECT MonthIncrement, TurnsPerIncrement FROM GameSpeed_Turns WHERE GameSpeedType = ? ORDER BY rowid', T(g)).map((r) => ({
      months: Number(r.MonthIncrement),
      turns: Number(r.TurnsPerIncrement),
    }));
    expect(speedSteps(g.lists, g.row.new)).toEqual(held);
    expect(held.at(-1)).toEqual({ months: 12, turns: 300 });
    expect(calendar(speedSteps(g.lists, g.row.new)).turns).toBe(held.reduce((n, s) => n + s.turns, 0));
  });
});

describe('a technology between two neighbouring ones', () => {
  it('says once, plainly, that no column fits', () => {
    const t = newTechnology('Between', 'ERA_CLASSICAL');
    t.lists = { Technology_PrereqTechs: pickEdit('PrereqTech', ['TECH_MATHEMATICS']) }; // column 3
    t.ext.leadsTo = ['TECH_PHILOSOPHY']; // column 4
    const w = warnings(projectOf(t), t.id).filter((i) => /column/.test(i.message) && i.field !== 'GridY');
    expect(w).toHaveLength(1);
    expect(w[0]!.message).toMatch(/no column fits it/);
    expect(w[0]!.message).toMatch(/neighbouring columns/);
    expect(w[0]!.message).not.toMatch(/draws the line backwards/);
  });
});

describe('a new technology', () => {
  it('starts in the Ancient era, at a free spot, its cost and a prerequisite of that era', () => {
    const t = newTechnology('Beacons');
    expect(t.columns.Era).toBe('ERA_ANCIENT');
    expect(t.columns.GridX).toBe(2);
    expect(t.columns.Cost).toBeLessThanOrEqual(55);
    expect(t.lists?.Technology_PrereqTechs?.added).toHaveLength(1);
    expect(issues(projectOf(t), t.id).filter((i) => i.field !== 'assets.icon')).toEqual([]);
  });

  it('an era change moves a place the app chose, and keeps one the user chose', () => {
    const t = newTechnology('Beacons');
    const moved = { ...t, ...techEraChange(t, 'ERA_MODERN') };
    expect(moved.columns.Era).toBe('ERA_MODERN');
    expect(moved.lists?.Technology_PrereqTechs).not.toEqual(t.lists?.Technology_PrereqTechs);
    expect(issues(projectOf(moved), moved.id).filter((i) => i.field !== 'assets.icon')).toEqual([]);
    const mine = { ...t, lists: { Technology_PrereqTechs: pickEdit('PrereqTech', ['TECH_MINING']) } };
    expect(techEraChange(mine, 'ERA_MODERN')).toEqual({ columns: { ...t.columns, Era: 'ERA_MODERN' } });
  });
});

describe('what was not flagged before an export', () => {
  it('a blank unique-ability description, an untouched unique unit and building, a wonder with no help text', () => {
    const [civ, uu, ub] = civilizationStarter('Plain Folk');
    const wonder = newBuilding('Big Thing');
    wonder.ext.availability = { mode: 'wonder' };
    const p = projectOf(civ, uu, ub, wonder);
    const w = warnings(p);
    expect(w.some((i) => i.componentId === civ.id && i.field === 'ext.ability.texts.Description')).toBe(true);
    expect(w.some((i) => i.componentId === uu.id && /still exactly the same as the Swordsman/.test(i.message))).toBe(true);
    expect(w.some((i) => i.componentId === ub.id && /still exactly the same as the Library/.test(i.message))).toBe(true);
    expect(w.some((i) => i.componentId === wonder.id && i.field === 'texts.Help')).toBe(true);
    // Once each is done, they go.
    civ.ext.ability.texts = withText(civ.ext.ability.texts, 'Description', 'Strong.');
    uu.columns = { ...uu.columns, Combat: 20 };
    ub.lists = { ...ub.lists, Building_YieldChanges: yieldEdit({ YIELD_SCIENCE: 3 }) };
    wonder.texts = withText(wonder.texts, helpTextColumn(wonder.area), 'Gives a lot.');
    const after = warnings(p).filter((i) => /^(ext\.ability\.texts\.Description|texts\.Help)$/.test(i.field ?? '') || /still exactly the same/.test(i.message));
    expect(after).toEqual([]);
  });
});
