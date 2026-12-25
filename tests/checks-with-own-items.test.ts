/**
 * Checks and words that name another item read it as this mod leaves it: a game row after this mod's changes, or one of
 * this mod's own items. Each case here once looked at the unchanged game only.
 */
import { describe, expect, it } from 'vitest';
import { newBuilding, newCityState, newCivilization, newConcept, newEra, newGameProject, newImprovement, newPolicy, newProject, newPromotion, newResource, newTechnology, newTweak, newUnit, newVictory, newWonder } from '../src/core/factory';
import { LISTED_AREAS, listedNameColumn } from '../src/core/schema/conceptSearch';
import { changeTextColumn } from '../src/core/schema/areas';
import { usualPrioritiesOffer } from '../src/core/schema/cityStateValues';
import { projectDoesWords, whatNeedsProject } from '../src/core/schema/projects';
import { slowBuilders } from '../src/core/schema/improvementData';
import { onFreeSquares } from '../src/core/freeSquares';
import { childTableSpec, describeChildRow } from '../src/core/schema/childTables';
import { columnWords } from '../src/core/schema/tableFields';
import { ownChoiceSources, type ColumnChoices } from '../src/core/schema/tableFields/types';
import { validateProject } from '../src/core/validate';
import { applyUpdateFiles, freshRealDb, modUpdateFiles, replacedTexts } from './support/civ5dbState';
import type { ChildRowsEdit, ModComponent, ModProject, TweakComponent, TweakTarget } from '../src/core/types';

function project(...components: ModComponent[]): ModProject {
  const p = newProject('Own rows', 'T', { typePrefix: 'T' });
  p.properties.packages = { godsAndKings: 'require', braveNewWorld: 'require' };
  p.components.push(...components);
  return p;
}
type Columns = Record<string, string | number | boolean | null>;
function change(area: TweakTarget, type: string, columns: Columns = {}, lists?: Record<string, ChildRowsEdit>, texts: Record<string, string> = {}): TweakComponent {
  return { ...newTweak(`${type} changes`), area, row: { existing: type }, columns, texts, ...(lists ? { lists } : {}) };
}
const said = (p: ModProject, c: ModComponent, field?: string) => validateProject(p).filter((i) => i.componentId === c.id && (field === undefined || i.field === field)).map((i) => i.message);
const add = (...added: Record<string, string | number>[]): ChildRowsEdit => ({ added });

describe('a civilization’s unique unit', () => {
  const list = 'Civilization_UnitClassOverrides';
  const america = (unit: string) => change('civilization', 'CIVILIZATION_AMERICA', {}, { [list]: add({ UnitClassType: 'UNITCLASS_MUSKETMAN', UnitType: unit }) });
  it('must be of the kind it replaces, as a unique building must', () => {
    const wrong = america('UNIT_SWORDSMAN');
    expect(said(project(wrong), wrong, list)).toEqual([expect.stringMatching(/Swordsman is not of the kind it replaces \(Musketman\).*Pick a unit of that kind/)]);
    const right = america('UNIT_FRENCH_MUSKETEER');
    expect(said(project(right), right, list)).toEqual([]);
  });
});

describe('a promotion a technology gives', () => {
  const list = 'Technology_FreePromotions';
  const giving = (type: string) => ({ ...newTechnology('Rotors'), lists: { ...newTechnology().lists, [list]: add({ PromotionType: type }) } }) as ModComponent;
  const reaches = 'UnitPromotions_UnitCombats';
  it('reaches the combat types this mod gives it', () => {
    const tech = giving('PROMOTION_ANTI_HELICOPTER');
    expect(said(project(tech), tech, list)).toEqual([expect.stringContaining('reaches no unit')]);
    expect(said(project(tech, change('promotion', 'PROMOTION_ANTI_HELICOPTER', {}, { [reaches]: add({ UnitCombatType: 'UNITCOMBAT_MELEE' }) })), tech, list)).toEqual([]);
  });
  it('reaches none once this mod takes them all away', () => {
    const tech = giving('PROMOTION_DRILL_1');
    expect(said(project(tech), tech, list)).toEqual([]);
    const removed = ['MELEE', 'MOUNTED', 'GUN', 'ARMOR'].map((k) => ({ UnitCombatType: `UNITCOMBAT_${k}` }));
    expect(said(project(tech, change('promotion', 'PROMOTION_DRILL_1', {}, { [reaches]: { removed } })), tech, list)).toEqual([expect.stringContaining('reaches no unit')]);
  });
});

describe('a victory’s buildings', () => {
  it('a world wonder of this mod stands once too', () => {
    const wonder = newWonder('Sky Temple');
    const victory = { ...newVictory('Splendour'), lists: { BuildingClass_VictoryThresholds: add({ BuildingClassType: 'BUILDINGCLASS_T_SKY_TEMPLE', Threshold: 3 }) } } as ModComponent;
    expect(said(project(wonder, victory), victory, 'BuildingClass_VictoryThresholds')).toEqual([expect.stringContaining('a team can never own 3 of it')]);
    const hall = newBuilding('Sky Temple');
    expect(said(project(hall, victory), victory, 'BuildingClass_VictoryThresholds')).toEqual([]);
  });
});

describe('the encyclopedia’s search', () => {
  const page = (name: string) => ({ ...newConcept(name), texts: { Summary: 'Words.' } }) as ModComponent;
  const search = (p: ModProject, c: ModComponent) => said(p, c).filter((m) => m.includes('search box'));
  it('reads the names of listed items as a change names them (one source for the columns)', () => {
    for (const area of LISTED_AREAS) expect([area, listedNameColumn(area)]).toEqual([area, changeTextColumn(area, 'name')]);
  });
  it('knows the names this mod’s changes give and take away', () => {
    const renamed = change('unit', 'UNIT_WARRIOR', {}, undefined, { Description: 'Bogatyr' });
    const hidden = page('Bogatyr');
    expect(search(project(hidden, renamed), hidden)).toEqual([expect.stringContaining('the game’s unit “Warrior”, which this mod calls “Bogatyr”')]);
    const old = page('Warrior');
    expect(search(project(old), old)).toHaveLength(1);
    expect(search(project(old, renamed), old)).toEqual([]);
  });
  it('of two pages with one title, only the one listed first is told it cannot be found', () => {
    const a = page('Frost');
    const b = { ...page('Frost'), dbName: 'FROST_LATER' } as ModComponent;
    const p = project(a, b);
    expect(search(p, a)).toEqual([expect.stringMatching(/this mod’s page “Frost” has the same title and comes later in Game Concepts/)]);
    expect(search(p, b)).toEqual([]);
  });
});

describe('a city-state’s usual priorities', () => {
  it('are those of the kind another change of this mod gives it', () => {
    const maritime = change('cityState', 'MINOR_CIV_FLORENCE', { MinorCivTrait: 'MINOR_TRAIT_MARITIME' });
    const goals = change('cityState', 'MINOR_CIV_FLORENCE');
    expect(usualPrioritiesOffer({ component: goals, project: project(maritime, goals), prefix: 'T' })?.words).toMatch(/Maritime/);
  });
  it('of a new one based on another of this mod keep that one’s edits', () => {
    const first = { ...newCityState('Aa'), row: { new: 'MINOR_CIV_FLORENCE' }, lists: { MinorCivilization_Flavors: { removed: [{ FlavorType: 'FLAVOR_CULTURE' }] } } } as ModComponent;
    const second = { ...newCityState('Bb'), row: { new: 'MINOR_CIV_T_AA' } } as ModComponent;
    const ends = usualPrioritiesOffer({ component: second, project: project(first, second), prefix: 'T' })?.ends ?? [];
    expect(ends.length).toBeGreaterThan(0);
    expect(ends.map((r) => r.FlavorType)).not.toContain('FLAVOR_CULTURE');
  });
});

describe('random promotions after combat', () => {
  const list = 'UnitPromotions_PostCombatRandomPromotion';
  const rows = add({ NewPromotion: 'PROMOTION_DRILL_1' }, { NewPromotion: 'PROMOTION_SHOCK_1' });
  it('the list and its switch each say when the other is missing', () => {
    const noSwitch = { ...newPromotion('Whim'), lists: { [list]: rows } } as ModComponent;
    expect(said(project(noSwitch), noSwitch, list)).toEqual([expect.stringContaining('this list does nothing. Turn it on.')]);
    const noList = { ...newPromotion('Whim'), columns: { HasPostCombatPromotions: 1 } } as ModComponent;
    expect(said(project(noList), noList, list)).toEqual([expect.stringContaining('only loses this promotion')]);
    const both = { ...noList, lists: { [list]: rows } } as ModComponent;
    expect(said(project(both), both, list)).toEqual([]);
  });
});

describe('a resource', () => {
  it('that does not connect with an improvement does not say it does', () => {
    const spec = childTableSpec('Improvement_ResourceTypes')!;
    expect(describeChildRow(spec, { ImprovementType: 'IMPROVEMENT_FARM', ResourceTrade: 0 })).toContain('does not connect it');
    expect(describeChildRow(spec, { ImprovementType: 'IMPROVEMENT_FARM' })).toMatch(/^Connected by Farm/);
  });
  it('a luxury of this mod used up by a road is warned about, as Silk is', () => {
    const road = (type: string) => change('route', 'ROUTE_ROAD', {}, { Route_ResourceQuantityRequirements: add({ ResourceType: type, Cost: 1 }) });
    const amber = { ...newResource('Amber'), columns: { ResourceClassType: 'RESOURCECLASS_LUXURY' } } as ModComponent;
    const tin = { ...newResource('Tin'), columns: { ResourceClassType: 'RESOURCECLASS_RUSH' } } as ModComponent;
    const warned = (type: string) => { const c = road(type); return said(project(amber, tin, c), c, 'Route_ResourceQuantityRequirements'); };
    expect(warned('RESOURCE_T_AMBER')).toEqual([expect.stringContaining('Amber is not a strategic resource')]);
    expect(warned('RESOURCE_SILK')).toHaveLength(1);
    expect(warned('RESOURCE_T_TIN')).toEqual([]);
    expect(warned('RESOURCE_IRON')).toEqual([]);
  });
});

describe('a message about one of this mod’s kinds of unit', () => {
  it('names the unit, not its class', () => {
    const civ = newCivilization('Otter Empire');
    const bard = { ...newUnit('Bard'), lists: { Unit_ClassUpgrades: add({ UnitClassType: 'UNITCLASS_T_BARD' }) } } as ModComponent;
    bard.ext = { availability: { mode: 'exclusive', civilizationComponentId: civ.id, trainingLimit: 'unlimited' } };
    const about = said(project(civ, bard), bard).filter((m) => m.includes('upgrades to itself'));
    expect(about).toHaveLength(1);
    expect(about[0]).not.toContain('UNITCLASS');
  });
});

describe('the Science victory’s parts', () => {
  const list = 'Project_VictoryThresholds';
  const needing = (n: number) => change('victory', 'VICTORY_SPACE_RACE', {}, { [list]: add({ ProjectType: 'PROJECT_SS_BOOSTER', MinThreshold: n, Threshold: Math.min(n, 3) }) });
  const boosters = (n: number) => change('project', 'PROJECT_SS_BOOSTER', { MaxTeamInstances: n });
  const limit = (...with_: ModComponent[]) => (c: ModComponent) => said(project(...with_, c), c, 'MaxTeamInstances');
  it('are counted as this mod leaves the victory', () => {
    expect(limit()(boosters(2))).toEqual([expect.stringMatching(/a team must finish 3 of the spaceship Booster.*Keep 3 or more/)]);
    expect(limit(needing(2))(boosters(2))).toEqual([]);
    expect(limit(needing(4))(boosters(3))).toEqual([expect.stringMatching(/a team must finish 4/)]);
  });
  it('a part it no longer needs may have any limit', () => {
    const none = change('victory', 'VICTORY_SPACE_RACE', {}, { [list]: { removed: [{ ProjectType: 'PROJECT_SS_BOOSTER' }] } });
    expect(limit(none)(boosters(1))).toEqual([]);
  });
});

describe('a project and the victories of this mod', () => {
  const base = { ...newGameProject('Moon Base'), row: { new: 'PROJECT_MANHATTAN_PROJECT' } } as ModComponent;
  const landing = { ...newVictory('Moon'), lists: { Project_VictoryThresholds: add({ ProjectType: 'PROJECT_T_MOON_BASE', Threshold: 1, MinThreshold: 1 }) } } as ModComponent;
  it('a victory that asks for it needs it', () => {
    expect(whatNeedsProject(project(base, landing), 'PROJECT_T_MOON_BASE', 'T').map((c) => c.name)).toEqual(['Moon']);
    expect(projectDoesWords(() => undefined, ['“Moon”'])).toContain('“Moon” needs it');
  });
  it('one of them it waits for is said by its name', () => {
    const p = project(base, landing);
    expect(projectDoesWords((c) => (c === 'VictoryPrereq' ? 'VICTORY_T_MOON' : undefined), [], [], p, 'T')).toContain('where the “Moon” victory is on');
  });
});

describe('a new policy or technology', () => {
  const addTo = (p: ModProject, c: ModComponent) => p.components.push(...onFreeSquares(p, [c]));
  it('starts on a square nothing of this mod holds, so it opens with no warning', () => {
    const p = project();
    for (const name of ['One', 'Two', 'Three']) addTo(p, newPolicy(name));
    for (const name of ['Alpha', 'Beta']) addTo(p, newTechnology(name));
    expect(validateProject(p).filter((i) => i.field === 'GridX').map((i) => i.message)).toEqual([]);
  });
  it('has no line running backwards, however many of its era there are', () => {
    const p = project();
    for (let i = 0; i < 12; i++) addTo(p, newTechnology(`Craft ${i}`));
    expect(p.components.some((c) => c.columns.GridX === 0)).toBe(true);
    expect(validateProject(p).filter((i) => i.field === 'GridX').map((i) => i.message)).toEqual([]);
  });
  it('goes to the right of what the user chose for it to require', () => {
    const p = project(newEra('Space'));
    addTo(p, newTechnology('Rockets', 'ERA_T_SPACE'));
    // On its square, and in need of it.
    addTo(p, { ...newTechnology('Moon Base', 'ERA_T_SPACE'), lists: { Technology_PrereqTechs: add({ PrereqTech: 'TECH_T_ROCKETS' }) } } as ModComponent);
    const placed = p.components.at(-1)!;
    expect(placed.lists!.Technology_PrereqTechs!.added).toEqual([{ PrereqTech: 'TECH_T_ROCKETS' }]);
    expect(placed.columns.GridX).toBe(19);
    expect(said(p, placed, 'GridX')).toEqual([]);
  });
  it('not on one a change moved a game technology to, nor on another branch’s taken square', () => {
    const at = newTechnology('X').columns;
    const p = project(change('technology', 'TECH_POTTERY', { GridX: at.GridX!, GridY: at.GridY! }));
    addTo(p, newTechnology('Weaving'));
    addTo(p, { ...newPolicy('Valour'), row: { new: 'POLICY_WARRIOR_CODE' }, columns: { GridX: 4, GridY: 1 } } as ModComponent);
    expect(validateProject(p).filter((i) => i.field === 'GridX' && /taken/.test(i.message)).map((i) => i.message)).toEqual([]);
  });
});

describe('an improvement’s builders', () => {
  it('work at the speed this mod gives them', () => {
    const engineer = (columns: Columns) => ({ ...newUnit('Mason'), row: { new: 'UNIT_ENGINEER' }, columns }) as ModComponent;
    const apprentice = { ...newUnit('Apprentice'), row: { new: 'UNIT_T_MASON' } } as ModComponent;
    const slow = (...c: ModComponent[]) => slowBuilders(['UNIT_T_MASON', 'UNIT_T_APPRENTICE'], project(...c), 'T');
    expect(slow(engineer({}), apprentice)).toEqual(['UNIT_T_MASON', 'UNIT_T_APPRENTICE']);
    expect(slow(engineer({ WorkRate: 100 }), apprentice)).toEqual([]);
    expect(slow(engineer({}), apprentice, change('unit', 'UNIT_ENGINEER', { WorkRate: 200 }))).toEqual([]);
  });
});

describe('a civilization of this mod', () => {
  it('hands out this mod’s luxuries once they belong to it', () => {
    const civ = newCivilization('Lemuria');
    civ.ext.ability.columns = { ...civ.ext.ability.columns, UniqueLuxuryCities: 1, UniqueLuxuryQuantity: 2 };
    const pearl = { ...newResource('Black Pearl'), columns: { ResourceClassType: 'RESOURCECLASS_LUXURY', CivilizationType: 'CIVILIZATION_T_LEMURIA' } } as ModComponent;
    expect(said(project(civ, pearl), civ, 'UniqueLuxuryCities')).toEqual([]);
    expect(said(project(civ, pearl), pearl, 'CivilizationType')).toEqual([]);
    expect(said(project(civ), civ, 'UniqueLuxuryCities')).toHaveLength(1);
  });
});

describe('taking away what an improvement of this mod gives', () => {
  const pit = () => {
    const c = { ...newImprovement('Pit'), lists: { Improvement_ValidTerrains: add({ TerrainType: 'TERRAIN_PLAINS' }) } };
    c.ext = { ...c.ext, builderUnits: ['UNIT_WORKER'], resourceTypes: ['RESOURCE_IRON'] };
    return c;
  };
  const out = (key: Record<string, string>): ChildRowsEdit => ({ removed: [key] });
  const rowsLeft = (p: ModProject) => {
    const files = modUpdateFiles(p);
    const db = freshRealDb(replacedTexts(files));
    applyUpdateFiles(db, files);
    return db.prepare("SELECT UnitType FROM Unit_Builds WHERE BuildType = 'BUILD_T_PIT' ORDER BY 1").all().map((r) => r.UnitType);
  };
  it('from a game unit says where to take it out, since which of the two is written last decides', () => {
    const worker = change('unit', 'UNIT_WORKER', {}, { Unit_Builds: out({ BuildType: 'BUILD_T_PIT' }) });
    const words = [expect.stringMatching(/your improvement “Pit” names this unit under “Built by”.*does not work for sure\. Remove the unit there instead\.$/)];
    expect(said(project(pit(), worker), worker, 'Unit_Builds')).toEqual(words);
    expect(said(project(worker, pit()), worker, 'Unit_Builds')).toEqual(words);
    expect(rowsLeft(project(pit(), worker))).toEqual([]);
    expect(rowsLeft(project(worker, pit()))).toEqual(['UNIT_WORKER']);
    const iron = change('resource', 'RESOURCE_IRON', {}, { Improvement_ResourceTypes: out({ ImprovementType: 'IMPROVEMENT_T_PIT' }) });
    expect(said(project(pit(), iron), iron, 'Improvement_ResourceTypes')).toEqual([expect.stringMatching(/“Pit” names this resource under “Resources it connects”/)]);
  });
  it('from a copy of that unit works, and nothing is said against it', () => {
    const delver = { ...newUnit('Delver'), row: { new: 'UNIT_WORKER' }, lists: { Unit_Builds: out({ BuildType: 'BUILD_T_PIT' }) } } as ModComponent;
    expect(said(project(delver, pit()), delver, 'Unit_Builds')).toEqual([]);
    expect(rowsLeft(project(delver, pit()))).toEqual(['UNIT_WORKER']);
  });
  it('one nothing gives still has nothing to remove', () => {
    const settler = change('unit', 'UNIT_SETTLER', {}, { Unit_Builds: out({ BuildType: 'BUILD_FARM' }) });
    expect(said(project(settler, pit()), settler, 'Unit_Builds')).toEqual([expect.stringContaining('nothing to remove')]);
  });
});

describe('pickers of eras, policies and civilizations', () => {
  it('offer this mod’s own', () => {
    const own = (table: string, column: string) => ownChoiceSources((columnWords(table, column)!.spec as { choices?: ColumnChoices }).choices);
    for (const column of ['FreeStartEra', 'MaxStartEra']) expect(own('Buildings', column)).toEqual(['era']);
    for (const column of ['WonderProductionModObsoleteEra', 'AIStopTradingEra']) expect(own('Resources', column)).toEqual(['era']);
    expect(own('PolicyBranchTypes', 'EraPrereq')).toEqual(['era']);
    expect(own('Units', 'PolicyType')).toEqual(['anyPolicy']);
    expect(own('Resources', 'PolicyReveal')).toEqual(['anyPolicy']);
    for (const table of ['Resources', 'Improvements']) expect(own(table, 'CivilizationType')).toEqual(['civilization']);
  });
  it('a branch that needs an era of this mod is not told it needs none', () => {
    const era = newEra('Space');
    const honor = change('policyBranch', 'POLICY_BRANCH_HONOR', { EraPrereq: 'ERA_T_SPACE', FirstAdopterFreePolicies: 1 });
    const messages = said(project(era, honor), honor);
    expect(messages.join(' ')).not.toMatch(/needs no era/);
    expect(messages).toContainEqual(expect.stringMatching(/only from the Space era/));
  });
});
