/**
 * A new kind of item, the project (like the Manhattan
 * Project; table Projects), and changes to the game's own. What the game's code
 * does with each setting is in docs/reference/game-code/projects.md.
 */
import { describe, expect, it } from 'vitest';
import { DEFAULT_PROJECT_BASE, newGameProject, newProject, newTweak, newUnit } from '../src/core/factory';
import { COMPONENT_DEFS, COMPONENT_KINDS } from '../src/core/registry';
import { validateProject } from '../src/core/validate';
import { generateMod } from '../src/core/generate';
import { componentTypeName } from '../src/core/ids';
import { cloneChildTables, cloneRelationship } from '../src/core/schema/cloneCoverage';
import { childTablesFor, childTableSpec } from '../src/core/schema/childTables';
import { tweakTargetInfo } from '../src/core/schema/tweaks';
import { TABLE_FIELDS, columnGroupColumns } from '../src/core/schema/tableFields';
import { DB_TABLE_COLUMNS } from '../src/core/schema/civ5db.generated';
import { CHILD_TABLES as CIV_TABLES } from '../src/core/schema/childTables/civilizations';
import type { ModComponent, ModProject, ProjectComponent } from '../src/core/types';
import { countWhere, rows, runOnRealDb } from './support/civ5dbReal';
import { loadProject } from '../src/core/migrate';
import { columnAllowsNone, columnSpec } from '../src/core/schema/tableFields';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { NUKES_WORDS, UNIT_CLASS_PLAYER_LIMITS, projectDoesWords, projectEndValue, whatMakesProject } from '../src/core/schema/projects';

const PATTERN = /^(Projects|Project_.*)$/;
const projectOf = (...components: ModComponent[]): ModProject => {
  const p = newProject('Projects', 'Test');
  p.components.push(...components);
  return p;
};
const issuesOf = (p: ModProject, id: string) => validateProject(p).filter((i) => i.componentId === id);
const warningsOn = (p: ModProject, c: ModComponent, field: string) => issuesOf(p, c.id).filter((i) => i.field === field);
const project = (name: string, patch: Partial<ProjectComponent> = {}): ProjectComponent => ({ ...newGameProject(name), ...patch });

describe('the project kind', () => {
  it('is a kind of item everywhere: registry, Add menu, tweak area', () => {
    expect(COMPONENT_KINDS).toContain('project');
    expect(COMPONENT_DEFS.project.label).toBe('Project');
    expect(COMPONENT_DEFS.project.addLabel).toMatch(/Manhattan Project/);
    expect(tweakTargetInfo('project').table).toBe('Projects');
    expect(tweakTargetInfo('project').types).toContain('PROJECT_MANHATTAN_PROJECT');
  });

  it('a new one is based on the Apollo Program', () => {
    expect(DEFAULT_PROJECT_BASE).toBe('PROJECT_APOLLO_PROGRAM');
    expect(newGameProject().row.new).toBe('PROJECT_APOLLO_PROGRAM');
  });

  it('keeps AI wishes, projects and resources needed, never the victory list', () => {
    expect(cloneChildTables('project').map((t) => t.table)).toEqual(['Project_Flavors', 'Project_Prereqs', 'Project_ResourceQuantityRequirements']);
    expect(cloneRelationship('project')!.omitted.map((o) => o.table)).toEqual(['Project_VictoryThresholds']);
    expect(childTablesFor('project').map((s) => s.table).sort()).toEqual(['Project_Flavors', 'Project_Prereqs', 'Project_ResourceQuantityRequirements']);
    // The victory list is a victory's (keyed by VictoryType), never a project's.
    expect(childTableSpec('Project_VictoryThresholds')?.parent).toBe('VictoryType');
    expect(childTableSpec('Project_VictoryThresholds')?.kinds).not.toContain('project');
  });

  it('every column of Projects is a box or left out with a reason, for a new one and a change to the game', () => {
    const all = DB_TABLE_COLUMNS.Projects!;
    const f = TABLE_FIELDS.Projects!;
    const placed = new Set([...f.featured, ...columnGroupColumns(f.groups), ...(f.hidden ?? []).map((h) => h.column)]);
    expect(all.filter((c) => !placed.has(c))).toEqual([]);
    const info = tweakTargetInfo('project');
    // Its encyclopedia text is a text box of the change.
    const tweakPlaced = new Set([...info.columns, ...info.hidden.map((h) => h.column), ...(info.textColumns ?? []).map((t) => t.column), 'ID', 'Type']);
    expect(all.filter((c) => !tweakPlaced.has(c))).toEqual([]);
    expect(info.columns.filter((c) => info.hidden.some((h) => h.column === c))).toEqual([]);
    // The columns that do nothing are never offered.
    // (Requirements is read after all: an extra line in its production tooltip, offered on a change.)
    for (const dead of ['Religious', 'NukeInterception', 'VictoryDelayPercent', 'MovieDefineTag', 'CreateSound']) {
      expect(columnGroupColumns(f.groups), dead).not.toContain(dead);
      expect(info.columns, dead).not.toContain(dead);
    }
    // "Lets everyone build" matters once a kind of carried unit can be switched off at the start (a
    // change to it, “Can be built from the start”: CvGame.cpp 358-368, CvPlayer.cpp 6904-6910, CvTeam.cpp 4316-4318).
    expect(columnGroupColumns(f.groups)).toContain('EveryoneSpecialUnit');
    expect(info.columns).toContain('EveryoneSpecialUnit');
  });
});

describe('a new project on the real database', () => {
  it('based on Apollo validates clean, keeps its AI wishes and costs what it is told', () => {
    const p1 = project('Internet', { columns: { Cost: 900, TechPrereq: 'TECH_COMPUTERS', TechShare: 3 } });
    const p = projectOf(p1);
    expect(issuesOf(p, p1.id)).toEqual([]);
    const db = runOnRealDb(p, PATTERN);
    const type = componentTypeName('project', p1, '');
    expect(rows(db, 'SELECT Cost, TechPrereq, TechShare, AllowsNukes, MaxTeamInstances, VictoryPrereq FROM Projects WHERE Type = ?', type)).toEqual([
      { Cost: 900, TechPrereq: 'TECH_COMPUTERS', TechShare: 3, AllowsNukes: 0, MaxTeamInstances: 1, VictoryPrereq: 'VICTORY_SPACE_RACE' },
    ]);
    // A fresh ID after the game's six.
    expect(rows(db, 'SELECT ID FROM Projects WHERE Type = ?', type)).toEqual([{ ID: 6 }]);
    // Apollo's milder AI wishes stay; its wish for the spaceship (250) is left out, so computer players do not rush it.
    expect(rows(db, 'SELECT FlavorType, Flavor FROM Project_Flavors WHERE ProjectType = ? ORDER BY FlavorType', type)).toEqual([
      { FlavorType: 'FLAVOR_SCIENCE', Flavor: 25 },
      { FlavorType: 'FLAVOR_SPACESHIP', Flavor: 0 },
      { FlavorType: 'FLAVOR_WONDER', Flavor: 10 },
    ]);
    expect(countWhere(db, 'Project_VictoryThresholds', 'ProjectType', type)).toBe(0);
    db.close();
  });

  it('based on a spaceship part keeps its need of Apollo but adds no part to the science victory', () => {
    const part = project('Booster Two', { row: { new: 'PROJECT_SS_BOOSTER' } });
    const p = projectOf(part);
    const db = runOnRealDb(p, PATTERN);
    const type = componentTypeName('project', part, '');
    expect(rows(db, 'SELECT PrereqProjectType, AmountNeeded FROM Project_Prereqs WHERE ProjectType = ?', type)).toEqual([{ PrereqProjectType: 'PROJECT_APOLLO_PROGRAM', AmountNeeded: 1 }]);
    expect(countWhere(db, 'Project_VictoryThresholds', 'ProjectType', type)).toBe(0);
    expect(rows(db, 'SELECT COUNT(*) AS n FROM Project_VictoryThresholds')).toEqual([{ n: 4 }]);
    db.close();
    // And it says what it keeps.
    expect(warningsOn(p, part, 'row').map((i) => i.message).join(' ')).toMatch(/spaceship part.*Apollo Program/);
    expect(warningsOn(p, part, 'Cost').map((i) => i.message).join(' ')).toMatch(/never be built in a city/);
  });

  it('writes its own lists: another project and resources needed', () => {
    const first = project('Space Elevator');
    const second = project('Orbital Ring', {
      lists: {
        Project_Prereqs: { added: [{ PrereqProjectType: componentTypeName('project', first, ''), AmountNeeded: 1 }] },
        Project_ResourceQuantityRequirements: { added: [{ ResourceType: 'RESOURCE_ALUMINUM', Quantity: 2 }] },
      },
    });
    const p = projectOf(first, second);
    expect(issuesOf(p, second.id).filter((i) => i.severity === 'error')).toEqual([]);
    const db = runOnRealDb(p, PATTERN);
    const type = componentTypeName('project', second, '');
    expect(rows(db, 'SELECT PrereqProjectType, AmountNeeded FROM Project_Prereqs WHERE ProjectType = ?', type)).toEqual([
      { PrereqProjectType: componentTypeName('project', first, ''), AmountNeeded: 1 },
    ]);
    expect(rows(db, 'SELECT ResourceType, Quantity FROM Project_ResourceQuantityRequirements WHERE ProjectType = ?', type)).toEqual([{ ResourceType: 'RESOURCE_ALUMINUM', Quantity: 2 }]);
    db.close();
  });

  it('"What this mod does" says honestly what finishing it does', () => {
    const plain = project('Monument to Nothing');
    const unit = newUnit('Star Marine');
    const needed = project('Marine Program');
    unit.columns = { ...unit.columns, ProjectPrereq: componentTypeName('project', needed, '') };
    const sharing = project('Open Science', { columns: { TechShare: 3 } });
    const explain = generateMod(projectOf(plain, needed, unit, sharing)).explain;
    const of = (name: string) => explain.find((e) => e.title === `Project: ${name}`)!.details.join(' ');
    expect(of('Monument to Nothing')).toMatch(/That is all it does by itself/);
    expect(of('Marine Program')).toMatch(/“Star Marine” needs it/);
    expect(of('Open Science')).toMatch(/at least 3 other teams it has met know/);
  });
});

describe('a project’s traps', () => {
  it('technology sharing: 1 is an error, 2 a catch-up warning, 3 to 64 quiet, above 64 does nothing', () => {
    const sev = (share: number) => {
      const c = project('Science', { columns: { TechShare: share } });
      return warningsOn(projectOf(c), c, 'TechShare').map((i) => `${i.severity}: ${i.message}`);
    };
    expect(sev(1)).toEqual([expect.stringMatching(/^error: .*breaks the game/)]);
    expect(sev(2)).toEqual([expect.stringMatching(/^warning: .*two teams it has met know.*catches up/)]);
    expect(sev(3)).toEqual([]);
    expect(sev(64)).toEqual([]);
    expect(sev(65)).toEqual([expect.stringMatching(/^warning: .*ignores technology sharing above 64/)]);
  });

  it('switching nukes on warns, also when it is kept from the Manhattan Project', () => {
    const on = project('Bomb', { columns: { AllowsNukes: 1 } });
    expect(warningsOn(projectOf(on), on, 'AllowsNukes').map((i) => i.message).join(' ')).toMatch(/every player for the rest of the game/);
    const kept = project('Bomb Two', { row: { new: 'PROJECT_MANHATTAN_PROJECT' } });
    expect(warningsOn(projectOf(kept), kept, 'AllowsNukes')).toHaveLength(1);
  });

  it('no technology: buildable from the first turn', () => {
    const c = project('Early', { row: { new: 'PROJECT_SS_COCKPIT' }, columns: { Cost: 300 } });
    expect(warningsOn(projectOf(c), c, 'TechPrereq').map((i) => i.message).join(' ')).toMatch(/from the first turn/);
  });

  it('a cost of -1: never built in a city', () => {
    const c = project('Never', { columns: { Cost: -1 } });
    expect(warningsOn(projectOf(c), c, 'Cost').map((i) => i.message).join(' ')).toMatch(/never be built in a city/);
  });

  it('a limit of 0: never built; no limits at all: built again and again', () => {
    const zero = project('Zero', { columns: { MaxGlobalInstances: 0, MaxTeamInstances: 0 } });
    const p = projectOf(zero);
    expect(warningsOn(p, zero, 'MaxGlobalInstances').map((i) => i.message).join(' ')).toMatch(/no one can ever build it/);
    expect(warningsOn(p, zero, 'MaxTeamInstances').map((i) => i.message).join(' ')).toMatch(/no one can ever build it/);
    const again = project('Again', { columns: { MaxTeamInstances: -1 } });
    expect(warningsOn(projectOf(again), again, 'MaxTeamInstances').map((i) => i.message).join(' ')).toMatch(/again and again/);
  });

  it('a project that needs itself can never be built', () => {
    const c = project('Loop');
    const own = componentTypeName('project', c, '');
    c.columns = { AnyonePrereqProject: own };
    c.lists = { Project_Prereqs: { added: [{ PrereqProjectType: own, AmountNeeded: 1 }] } };
    const p = projectOf(c);
    expect(warningsOn(p, c, 'AnyonePrereqProject').map((i) => i.severity)).toEqual(['error']);
    expect(warningsOn(p, c, 'Project_Prereqs').map((i) => `${i.severity}: ${i.message}`)).toEqual([expect.stringMatching(/^error: “Loop”: it needs itself first/)]);
  });

  it('a unit may need this mod’s project', () => {
    const c = project('Marine Program');
    const unit = newUnit('Star Marine');
    unit.columns = { ...unit.columns, ProjectPrereq: componentTypeName('project', c, '') };
    const p = projectOf(c, unit);
    expect(issuesOf(p, unit.id).filter((i) => i.field === 'ProjectPrereq')).toEqual([]);
  });
});

describe('a change to a game project', () => {
  it('writes its values and lists on the real database, and warns only about what it changes', () => {
    const t = newTweak('Cheaper Manhattan');
    t.area = 'project';
    t.row = { existing: 'PROJECT_MANHATTAN_PROJECT' };
    t.columns = { Cost: 500, TechShare: 4 };
    t.lists = { Project_ResourceQuantityRequirements: { added: [{ ResourceType: 'RESOURCE_URANIUM', Quantity: 1 }] } };
    const p = projectOf(t);
    // The Manhattan Project's own nukes are the game's: no warning about them.
    expect(issuesOf(p, t.id)).toEqual([]);
    const db = runOnRealDb(p, PATTERN);
    expect(rows(db, "SELECT Cost, TechShare, AllowsNukes FROM Projects WHERE Type = 'PROJECT_MANHATTAN_PROJECT'")).toEqual([{ Cost: 500, TechShare: 4, AllowsNukes: 1 }]);
    expect(rows(db, "SELECT ResourceType, Quantity FROM Project_ResourceQuantityRequirements WHERE ProjectType = 'PROJECT_MANHATTAN_PROJECT'")).toEqual([
      { ResourceType: 'RESOURCE_URANIUM', Quantity: 1 },
    ]);
    db.close();
    t.columns = { TechShare: 2, AllowsNukes: 1 };
    expect(issuesOf(projectOf(t), t.id).map((i) => `${i.severity}:${i.field}`).sort()).toEqual(['warning:AllowsNukes', 'warning:TechShare']);
    t.columns = { TechShare: 1 };
    expect(issuesOf(projectOf(t), t.id).map((i) => `${i.severity}:${i.field}`)).toEqual(['error:TechShare']);
  });

  it('offers the three lists on its tabs', () => {
    expect(tweakTargetInfo('project').childTables.map((t) => `${t.table}@${t.tab}`)).toEqual([
      'Project_Prereqs@who',
      'Project_ResourceQuantityRequirements@who',
      'Project_Flavors@basics',
    ]);
  });
});

describe('the Palace warning', () => {
  it('says a civilization with no capital would probably crash the game when it finishes a project', () => {
    const spec = CIV_TABLES.find((s) => s.table === 'Civilization_FreeBuildingClasses')!;
    expect(String(spec.neededWhen?.why)).toMatch(/finishes a project.*probably crash/);
  });
});

describe('"None": a setting set to nothing', () => {
  it('only the settings whose empty value the game reads as none offer it', () => {
    for (const [table, column] of [['Projects', 'VictoryPrereq'], ['Projects', 'AnyonePrereqProject'], ['Traits', 'PrereqTech'], ['Traits', 'ObsoleteTech']]) {
      expect(columnAllowsNone(table!, column!), `${table}.${column}`).toBe(true);
    }
    // A project needs a technology (empty = buildable from turn 1): no None there.
    expect(columnAllowsNone('Projects', 'TechPrereq')).toBe(false);
  });

  it('a project based on Apollo shown in every game: kept through save and load, NULL on the real database, quiet, in words', () => {
    const c = project('Internet', { columns: { VictoryPrereq: null, Cost: 900 } });
    const p = loadProject(JSON.parse(JSON.stringify(projectOf(c))));
    const loaded = p.components.find((x) => x.name === 'Internet') as ProjectComponent;
    expect(loaded.columns).toEqual({ VictoryPrereq: null, Cost: 900 });
    expect(issuesOf(p, loaded.id)).toEqual([]);
    const type = componentTypeName('project', loaded, '');
    expect(generateMod(p).files.find((f) => f.path === 'SQL/Project_Internet.sql')!.content).toContain('VictoryPrereq = NULL');
    const db = runOnRealDb(p, PATTERN);
    expect(rows(db, 'SELECT VictoryPrereq, Cost FROM Projects WHERE Type = ?', type)).toEqual([{ VictoryPrereq: null, Cost: 900 }]);
    db.close();
    const details = generateMod(p).explain.find((e) => e.title === 'Project: Internet')!.details.join(' ');
    expect(details).toMatch(/Only in games where this victory is on: [^,.]+ → none/);
    expect(details).not.toMatch(/shows only in games where/);
    // Kept from Apollo, the preview says where it shows.
    const kept = project('Moon Base');
    expect(generateMod(projectOf(kept)).explain.find((e) => e.title === 'Project: Moon Base')!.details.join(' ')).toMatch(/shows only in games where the science victory is on/);
  });

  it('a change to the Maya ability that works from the start: NULL on the real database, and the start-of-game warning goes', () => {
    const maya = newTweak('Maya from the start');
    maya.area = 'trait';
    maya.row = { existing: 'TRAIT_LONG_COUNT' };
    maya.columns = { PrereqTech: null };
    maya.lists = { Trait_YieldModifiers: { added: [{ YieldType: 'YIELD_GOLD', Yield: 5 }] } };
    const p = loadProject(JSON.parse(JSON.stringify(projectOf(maya))));
    const t = p.components[0]!;
    // Only the note that the Maya ship with Gods & Kings.
    expect(issuesOf(p, t.id).filter((i) => i.field !== 'row')).toEqual([]);
    const db = runOnRealDb(p, /^(Traits|Trait_YieldModifiers)$/);
    expect(rows(db, "SELECT PrereqTech FROM Traits WHERE Type = 'TRAIT_LONG_COUNT'")).toEqual([{ PrereqTech: null }]);
    db.close();
    expect(generateMod(p).explain.map((e) => e.details.join(' ')).join(' ')).toMatch(/Starts working at: Theology → none/);
  });

  it('nothing on a setting that does not allow it is an error', () => {
    const c = project('Free', { columns: { TechPrereq: null } });
    expect(warningsOn(projectOf(c), c, 'TechPrereq').map((i) => i.severity)).toContain('error');
    const t = newTweak('Rules');
    t.columns = { MIN_CITY_RANGE: null };
    expect(issuesOf(projectOf(t), t.id).filter((i) => i.field === 'MIN_CITY_RANGE').map((i) => i.severity)).toEqual(['error']);
  });
});

describe('a project’s part in a victory, and what its messages say', () => {
  const tweakOf = (target: string, changes: Record<string, string | number | null>, name = 'Change') => {
    const t = newTweak(name);
    t.area = 'project';
    t.row = { existing: target };
    t.columns = changes;
    return t;
  };
  const errorsOn = (c: ModComponent, field: string, ...others: ModComponent[]) =>
    issuesOf(projectOf(c, ...others), c.id).filter((i) => i.field === field && i.severity === 'error').map((i) => i.message);

  it('the unit classes with a limit per player agree with the game data', () => {
    const classes = readFileSync(join(process.cwd(), 'docs/reference/civ5db/UnitClasses.csv'), 'utf8').trim().split(/\r?\n/).slice(1).map((l) => l.split(','));
    expect(Object.fromEntries(classes.filter((r) => r[5] !== '-1').map((r) => [r[1], Number(r[5])]))).toEqual(UNIT_CLASS_PLAYER_LIMITS);
  });

  it('a change that makes the science victory impossible is an error naming it', () => {
    expect(errorsOn(tweakOf('PROJECT_SS_BOOSTER', { MaxTeamInstances: 2 }), 'MaxTeamInstances').join(' ')).toMatch(/must finish 3 of the spaceship Booster to win the science victory/);
    expect(errorsOn(tweakOf('PROJECT_SS_BOOSTER', { MaxTeamInstances: 3 }), 'MaxTeamInstances')).toEqual([]);
    expect(errorsOn(tweakOf('PROJECT_SS_ENGINE', { MaxGlobalInstances: 1 }), 'MaxGlobalInstances').join(' ')).toMatch(/some teams might never be able to win the science victory/);
    expect(errorsOn(tweakOf('PROJECT_APOLLO_PROGRAM', { MaxTeamInstances: 0 }), 'MaxTeamInstances').join(' ')).toMatch(/Apollo Program.*science victory/);
    expect(errorsOn(tweakOf('PROJECT_APOLLO_PROGRAM', { Cost: -1 }), 'Cost').join(' ')).toMatch(/science victory/);
    // A part is not built in a city: none of the city wording.
    const zero = tweakOf('PROJECT_SS_COCKPIT', { MaxTeamInstances: 0 });
    expect(issuesOf(projectOf(zero), zero.id).map((i) => i.message).join(' ')).not.toMatch(/no one can ever build it|built in a city/);
    // A new project based on a part is no part of the victory: a limit of 0 is its own warning, said of units.
    const own = project('Pod', { row: { new: 'PROJECT_SS_COCKPIT' }, columns: { MaxTeamInstances: 0 } });
    const unit = newUnit('Pod Maker');
    unit.row = { ...unit.row, new: 'UNIT_SS_COCKPIT' };
    unit.columns = { ...unit.columns, SpaceshipProject: componentTypeName('project', own, '') };
    const p = projectOf(own, unit);
    expect(warningsOn(p, own, 'MaxTeamInstances').map((i) => `${i.severity}: ${i.message}`)).toEqual([expect.stringMatching(/^warning: .*no unit can ever make it/)]);
  });

  it('a unit that adds a project must be of a spaceship kind; a unit of this mod that makes it drops the cost warning', () => {
    const own = project('Pod', { row: { new: 'PROJECT_SS_COCKPIT' } });
    const warrior = newUnit('Pod Warrior');
    warrior.row = { ...warrior.row, new: 'UNIT_WARRIOR' };
    warrior.columns = { ...warrior.columns, SpaceshipProject: componentTypeName('project', own, '') };
    expect(errorsOn(warrior, 'SpaceshipProject', own).join(' ')).toMatch(/only the spaceship units have one, so no city could ever train it/);
    // Alone, a project with a cost of -1 that nothing makes warns.
    expect(warningsOn(projectOf(own), own, 'Cost').filter((i) => !i.todo)).toHaveLength(1);
    const maker = newUnit('Pod Maker');
    maker.row = { ...maker.row, new: 'UNIT_SS_COCKPIT' };
    maker.columns = { ...maker.columns, SpaceshipProject: componentTypeName('project', own, '') };
    expect(errorsOn(maker, 'SpaceshipProject', own)).toEqual([]);
    expect(warningsOn(projectOf(own, maker), own, 'Cost')).toEqual([]);
    expect(whatMakesProject(projectOf(own, maker), componentTypeName('project', own, '')).map((x) => x.name)).toEqual(['Pod Maker']);
    expect(generateMod(projectOf(own, maker)).explain.find((e) => e.title === 'Project: Pod')!.details.join(' ')).toMatch(/“Pod Maker” makes it on reaching the capital/);
    // A change to a game Warrior that adds a project is refused the same way.
    const t = newTweak('Warrior part');
    t.area = 'unit';
    t.row = { existing: 'UNIT_WARRIOR' };
    t.columns = { SpaceshipProject: 'PROJECT_SS_BOOSTER' };
    expect(errorsOn(t, 'SpaceshipProject')).toHaveLength(1);
  });

  it('nukes are said truly: allowed for everyone, each nuclear unit still needs its project', () => {
    const c = project('Bomb', { columns: { AllowsNukes: 1 } });
    const said = [...warningsOn(projectOf(c), c, 'AllowsNukes').map((i) => i.message), generateMod(projectOf(c)).explain.find((e) => e.title === 'Project: Bomb')!.details.join(' ')];
    for (const s of said) expect(s).toContain(NUKES_WORDS);
    expect(NUKES_WORDS).toMatch(/Manhattan Project/);
    expect(columnSpec('Projects', 'AllowsNukes')!.spec.hint).toMatch(/for everyone[^]*own project[^]*rest of the game[^]*Manhattan Project/);
  });

  it('messages about this mod say "this mod", not "this project"', () => {
    const c = project('Copy', { row: { new: 'PROJECT_NOPE' } });
    expect(issuesOf(projectOf(c), c.id).map((i) => i.message).join(' ')).toMatch(/in the game or this mod\b/);
  });

  it('the victory notice and preview follow a project based on another of this mod', () => {
    const first = project('First', { columns: { VictoryPrereq: null } });
    const second = project('Second', { row: { new: componentTypeName('project', first, '') } });
    const value = projectEndValue(projectOf(first, second), second, '');
    expect(value('VictoryPrereq')).toBeNull();
    expect(generateMod(projectOf(first, second)).explain.find((e) => e.title === 'Project: Second')!.details.join(' ')).not.toMatch(/shows only in games where/);
  });

  it('a part-based project says what it really keeps', () => {
    const kept = project('Pod', { row: { new: 'PROJECT_SS_COCKPIT' } });
    expect(warningsOn(projectOf(kept), kept, 'row')[0]!.message).toMatch(/needs the Apollo Program first/);
    const bare = project('Bare Pod', { row: { new: 'PROJECT_SS_COCKPIT', noCopiedEffects: true } });
    expect(warningsOn(projectOf(bare), bare, 'row')[0]!.message).not.toMatch(/needs the Apollo Program first/);
  });

  it('only major civilizations are told; the Cost hint names AI difficulty; needs above a limit and loops are errors', () => {
    expect(projectDoesWords(() => undefined, [])).toMatch(/every major civilization is told/);
    expect(COMPONENT_DEFS.project.description).not.toMatch(/once/);
    expect(columnSpec('Projects', 'Cost')!.spec.hint).toMatch(/Computer players pay less or more by difficulty/);
    const a = project('Alpha');
    const b = project('Beta');
    const ta = componentTypeName('project', a, '');
    const tb = componentTypeName('project', b, '');
    a.lists = { Project_Prereqs: { added: [{ PrereqProjectType: tb, AmountNeeded: 1 }] } };
    b.lists = { Project_Prereqs: { added: [{ PrereqProjectType: ta, AmountNeeded: 1 }] } };
    expect(errorsOn(a, 'Project_Prereqs', b).join(' ')).toMatch(/which needs it first, so none of them can ever be built/);
    const c = project('Gamma', { lists: { Project_Prereqs: { added: [{ PrereqProjectType: 'PROJECT_MANHATTAN_PROJECT', AmountNeeded: 2 }] } } });
    expect(errorsOn(c, 'Project_Prereqs').join(' ')).toMatch(/needs 2 of the Manhattan Project, but a team can finish only 1/);
  });
});

