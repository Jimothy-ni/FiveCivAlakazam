/** Checks and list edits that read an item, and what it names, as this mod leaves them. */
import { describe, expect, it } from 'vitest';
import { newBuilding, newCivilization, newConcept, newEra, newImprovement, newPolicy, newProject, newPromotion, newTweak, newUnit } from '../src/core/factory';
import { componentTypeName } from '../src/core/ids';
import { validateProject } from '../src/core/validate';
import { changesNothing } from '../src/core/validate/validateReadiness';
import { childTableSpec } from '../src/core/schema/childTables';
import { editPicking, editWithAdded } from '../src/core/schema/childTables/present';
import { citizensPerPoint, keyedAmountsEdit } from '../src/core/schema/childTables/buildings';
import { slowBuildersOf } from '../src/core/schema/childTables/builds';
import { readWav } from '../src/core/art/wav';
import type { ModComponent, TweakComponent, TweakTarget } from '../src/core/types';

const change = (area: TweakTarget, existing: string, more: Partial<TweakComponent>): TweakComponent => ({ ...newTweak(`${existing} changes`), area, row: { existing }, ...more });
const issues = (...components: ModComponent[]) => {
  const p = newProject('P', 'T');
  p.components.push(...components);
  return validateProject(p);
};
const said = (list: ReturnType<typeof issues>, re: RegExp) => list.filter((i) => re.test(i.message));

describe('a list rebuilt from its names', () => {
  const spec = childTableSpec('Improvement_ValidTerrains')!;
  it('keeps another mod’s settings on the rows that stay, one it keeps from its base too', () => {
    const edit = { added: [{ TerrainType: 'TERRAIN_GRASS', FixtureRank: 4 }] };
    expect(editWithAdded(spec, edit, [], ['TERRAIN_GRASS', 'TERRAIN_PLAINS']).added).toEqual([{ TerrainType: 'TERRAIN_GRASS', FixtureRank: 4 }, { TerrainType: 'TERRAIN_PLAINS' }]);
    expect(editWithAdded(spec, edit, [{ TerrainType: 'TERRAIN_GRASS' }], ['TERRAIN_GRASS', 'TERRAIN_PLAINS']).added).toHaveLength(2);
    expect(editPicking(spec, edit, [], 'TERRAIN_PLAINS', true).added![0]).toEqual({ TerrainType: 'TERRAIN_GRASS', FixtureRank: 4 });
    expect(editPicking(spec, edit, [], 'TERRAIN_GRASS', false)).toEqual({});
  });
  it('a box per key does too', () => {
    const before = { added: [{ YieldType: 'YIELD_GOLD', Yield: 1, FixtureRank: 4 }] };
    expect(keyedAmountsEdit({ YIELD_GOLD: 2 }, 'YieldType', 'Yield', before)).toEqual({ added: [{ YieldType: 'YIELD_GOLD', Yield: 2, FixtureRank: 4 }] });
  });
});

describe('citizens for +1', () => {
  it('a value read back stands for the same value, and words are right for any', () => {
    for (let v = 1; v <= 1000; v++) expect(Math.round(100 / citizensPerPoint(v)), String(v)).toBe(v);
    expect([50, 33, 100].map(citizensPerPoint)).toEqual([2, 3, 1]);
    const describe = childTableSpec('Building_YieldChangesPerPop')!.describe!;
    const words = (Yield: number) => describe({ YieldType: 'YIELD_SCIENCE', Yield }, () => 'Science');
    expect([words(50), words(100), words(150), words(250)]).toEqual(['+1 Science for every 2 citizens', '+1 Science for each citizen', '+150 Science for every 100 citizens', '+250 Science for every 100 citizens']);
  });
});

describe('rows that give nothing', () => {
  it('a row of 0 is said, unless it replaces a kept one or is a goal’s weight; a blank amount is refused', () => {
    const b = newBuilding('Mill');
    b.row = { new: 'BUILDING_MARKET' };
    b.lists = { Building_TerrainYieldChanges: { added: [{ TerrainType: 'TERRAIN_DESERT', YieldType: 'YIELD_FAITH', Yield: 0 }] }, Building_YieldModifiers: { added: [{ YieldType: 'YIELD_GOLD', Yield: 0 }] }, Building_Flavors: { added: [{ FlavorType: 'FLAVOR_GOLD', Flavor: 0 }] } };
    expect(said(issues(b), /it is 0, so this entry does nothing/).map((i) => i.field)).toEqual(['Building_TerrainYieldChanges']);
    const p = newPolicy('Gift');
    p.lists = { Policy_FreeUnitClasses: { added: [{ UnitClassType: 'UNITCLASS_WORKER' }] } };
    expect(said(issues(p), /is empty\. Fill it in/).map((i) => i.severity)).toEqual(['error']);
  });
  it('“Built over another improvement” with its switch off', () => {
    const c = newImprovement('Shrine');
    c.lists = { ...c.lists, Improvement_ValidImprovements: { added: [{ PrereqImprovement: 'IMPROVEMENT_FARM' }] } };
    expect(said(issues(c), /is not Yes, so it can also be built/)).toHaveLength(1);
    c.columns = { ...c.columns, RequiresImprovement: 1 };
    expect(said(issues(c), /is not Yes, so it can also be built/)).toHaveLength(0);
  });
});

describe('what this mod changes is what the checks read', () => {
  it('two civilizations that swap colours do not look alike; one that takes another’s does', () => {
    const colours = (type: string) => change('civilization', type, {});
    const [rome, greece] = [colours('CIVILIZATION_ROME'), colours('CIVILIZATION_GREECE')];
    rome.columns = { DefaultPlayerColor: 'PLAYERCOLOR_GREECE' };
    expect(said(issues(rome), /colours of Greece/)).toHaveLength(1);
    greece.columns = { DefaultPlayerColor: 'PLAYERCOLOR_ROME' };
    expect(said(issues(rome, greece), /so the two look alike/)).toEqual([]);
  });
  it('an era a game technology is moved into can be reached', () => {
    const era = newEra('Dawn');
    expect(said(issues(era), /no one can reach it/)).toHaveLength(1);
    expect(said(issues(era, change('technology', 'TECH_FUTURE_TECH', { columns: { Era: componentTypeName('era', era) } })), /no one can reach it/)).toEqual([]);
  });
  it('a natural wonder is told on the change that makes it one, not on the next', () => {
    const wonder = change('feature', 'FEATURE_FOREST', { columns: { NaturalWonder: 1 } });
    const other = { ...change('feature', 'FEATURE_FOREST', { columns: { Defense: 10 } }), name: 'Other' };
    expect(said(issues(wonder, other), /counts as a natural wonder/).map((i) => i.componentId)).toEqual([wonder.id]);
  });
  it('a building given free by a change, or in one city, is told when everyone can build it; none waits for a technology', () => {
    const given = newBuilding('Given');
    given.row = { new: 'BUILDING_MARKET' };
    given.ext.availability = { mode: 'everyone' };
    const giver = newBuilding('Giver');
    giver.columns = { ...giver.columns, FreeBuildingThisCity: componentTypeName('buildingClass', given) };
    const curtain = change('policy', 'POLICY_IRON_CURTAIN', { columns: { FreeBuildingOnConquest: componentTypeName('building', given) } });
    const every = newBuilding('Every');
    every.columns = { ...every.columns, FreeBuilding: componentTypeName('buildingClass', given) };
    const list = issues(given, giver, curtain, every);
    expect(said(list, /which every civilization can also build/).map((i) => i.field).sort()).toEqual(['FreeBuilding', 'FreeBuildingOnConquest', 'FreeBuildingThisCity']);
    expect(said(list, /researched first/)).toEqual([]);
  });
  it('a slow builder of this mod is told on a changed game build', () => {
    const giant = newUnit('Titan');
    giant.row = { new: 'UNIT_ENGINEER' };
    giant.lists = { Unit_Builds: { added: [{ BuildType: 'BUILD_FARM' }] } };
    const farm = change('build', 'BUILD_FARM', { columns: { Time: 900 } });
    const project = { ...newProject('P', 'T'), components: [giant, farm] as ModComponent[] };
    expect(slowBuildersOf({ component: farm, project, prefix: '' })).toContain('Titan');
  });
});

describe('one problem, said once', () => {
  it('a box left blank', () => {
    const p = newPromotion('Edge');
    p.columns = { CombatPercent: '' };
    expect(issues(p).filter((i) => i.field === 'CombatPercent' && !i.todo)).toHaveLength(1);
    const page = newConcept('Page');
    page.columns = { ...page.columns, Advisor: '' };
    expect(issues(page).filter((i) => i.field === 'Advisor')).toHaveLength(1);
  });
  it('a region both preferred and avoided', () => {
    const c = newCivilization('Folk');
    const added = [{ RegionType: 'REGION_DESERT' }];
    c.lists = { ...c.lists, Civilization_Start_Region_Priority: { added }, Civilization_Start_Region_Avoid: { added } };
    expect(issues(c).filter((i) => i.field === 'Civilization_Start_Region_Avoid')).toHaveLength(1);
  });
});

describe('small truths', () => {
  it('“None” is a change', () => {
    const u = newUnit('Rider');
    u.columns = { ObsoleteTech: null };
    expect(changesNothing(u)).toBe(false);
  });
  it('a kind of WAV 5CAM cannot read says which to save', () => {
    const bytes = new Uint8Array(60);
    const v = new DataView(bytes.buffer);
    const put = (at: number, s: string) => [...s].forEach((ch, i) => (bytes[at + i] = ch.charCodeAt(0)));
    put(0, 'RIFF'); v.setUint32(4, 52, true); put(8, 'WAVEfmt '); v.setUint32(16, 40, true); v.setUint16(20, 0xfffe, true);
    expect(() => readWav(bytes)).toThrow(/16-bit PCM WAV/);
  });
});
