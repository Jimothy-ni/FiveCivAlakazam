/**
 * Links between a mod's items when the names behind them change, as the app's state makes each edit: the project
 * prefix, names typed a letter at a time, words that only look like a link, automatic numbers and ids.
 */
import { describe, expect, it } from 'vitest';
import { newBuilding, newCivilization, newProject, newPromotion, newResource, newTweak, newUnit } from '../src/core/factory';
import { newRule } from '../src/core/gameplay';
import { buildMod } from '../src/core/build';
import { leaderTypeName, mintedTypes, normalizeTypePrefix, traitTypeName } from '../src/core/ids';
import { freezeDatabaseIds, loadProject } from '../src/core/migrate';
import { referencesTo } from '../src/core/referenceList';
import type { BuildingComponent, CivilizationComponent, ModComponent, ModProject } from '../src/core/types';
import { validateProject } from '../src/core/validate';
import { reducer, withUniqueNames, type Action, type AppState } from '../src/renderer/src/state';

const opened = (components: ModComponent[], typePrefix = ''): AppState => {
  const project = newProject('Links', 'T');
  project.components = components;
  project.properties.typePrefix = typePrefix;
  return reducer({ project: null, projectDir: null, selection: 'properties', session: 0 } as unknown as AppState, { type: 'loadProject', projectDir: '/p', project });
};
const run = (s: AppState, ...actions: Action[]) => actions.reduce(reducer, s);
const at = <T extends ModComponent>(s: AppState, c: T) => s.project!.components.find((x) => x.id === c.id) as T;
/** Typed over the old name, a letter at a time. */
const typed = (c: ModComponent, name: string): Action[] => [...name].map((_, i) => ({ type: 'updateComponent', id: c.id, patch: { name: name.slice(0, i + 1) } }));
const rename = (c: ModComponent, name: string): Action => ({ type: 'updateComponent', id: c.id, patch: { name } });
const exportNow = (s: AppState): Action => ({ type: 'adoptFrozenIds', exported: freezeDatabaseIds(s.project!), session: s.session });
const errors = (p: ModProject) => validateProject(p).filter((i) => i.severity === 'error').map((i) => i.message);
const saved = (p: ModProject) => loadProject(JSON.parse(JSON.stringify(p)));

/** A store that takes a resource in its lists, and a civilization whose ability names a building and a class. */
function linked(before = '') {
  const resource = newResource('Twilight');
  const store = newBuilding('Store');
  store.lists = { Building_ResourceQuantityRequirements: { added: [{ ResourceType: `RESOURCE_${before}TWILIGHT`, Cost: 1 }] } };
  const civ = newCivilization('Folk');
  civ.lists = { Civilization_CityNames: { added: [{ CityName: 'Folkton' }] } };
  civ.ext.ability.columns = { ...civ.ext.ability.columns, FreeBuilding: `BUILDING_${before}STORE` };
  return { resource, store, civ, all: [resource, store, civ] as ModComponent[] };
}
const needs = (s: AppState, store: BuildingComponent) => at(s, store).lists!.Building_ResourceQuantityRequirements!.added![0]!.ResourceType;
const free = (s: AppState, civ: CivilizationComponent) => at(s, civ).ext.ability.columns.FreeBuilding;
const prefix = (typePrefix: string): Action => ({ type: 'setProperties', properties: { typePrefix } });

describe('a change of the project prefix', () => {
  it('moves every link with the items, as it is typed', () => {
    const { store, civ, all } = linked();
    let s = run(opened(all), ...['X', 'XY', 'XYZ'].map(prefix));
    expect([needs(s, store), free(s, civ)]).toEqual(['RESOURCE_XYZ_TWILIGHT', 'BUILDING_XYZ_STORE']);
    expect(errors(s.project!)).toEqual([]);
    s = run(s, prefix(''));
    expect([needs(s, store), free(s, civ)]).toEqual(['RESOURCE_TWILIGHT', 'BUILDING_STORE']);
  });

  it('moves them after an export, when the old prefix is put back and when the new one is kept', () => {
    const { store, civ, all } = linked('ABC_');
    let s = opened(all, 'ABC');
    s = run(s, exportNow(s));
    expect(s.project!.properties.frozenTypePrefix).toBe('ABC');
    s = run(s, prefix(''), prefix('XYZ'));
    const restored = run(s, prefix('ABC'));
    expect([needs(restored, store), free(restored, civ)]).toEqual(['RESOURCE_ABC_TWILIGHT', 'BUILDING_ABC_STORE']);
    const kept = run(s, { type: 'setProperties', properties: { frozenTypePrefix: 'XYZ' } });
    expect([needs(kept, store), free(kept, civ)]).toEqual(['RESOURCE_XYZ_TWILIGHT', 'BUILDING_XYZ_STORE']);
    for (const x of [restored, kept]) expect(errors(x.project!)).toEqual([]);
  });

  it('moves a link shared by two items that move together', () => {
    const a = newBuilding('Twin');
    const b = newBuilding('Twin');
    const civ = newCivilization('Folk');
    civ.ext.ability.columns = { FreeBuilding: 'BUILDING_TWIN' };
    expect(free(run(opened([a, b, civ]), prefix('P')), civ)).toBe('BUILDING_P_TWIN');
  });
});

describe('words that only look like a link', () => {
  it('stay as typed beside a true link, in English and in French', () => {
    const beast = newUnit('Jungle Beast');
    const heir = newUnit('Heir');
    heir.columns = { ...heir.columns, GoodyHutUpgradeUnitClass: 'UNITCLASS_JUNGLE_BEAST' };
    heir.lists = { Unit_ClassUpgrades: { added: [{ UnitClassType: 'UNITCLASS_JUNGLE_BEAST' }] } };
    heir.texts = { ...heir.texts, Help: 'UNIT_JUNGLE_BEAST' };
    heir.translations = [{ key: 'TXT_KEY_{ITEM}_HELP', of: 'UNIT_JUNGLE_BEAST', words: { fr_FR: 'UNIT_JUNGLE_BEAST' } }];
    const civ = newCivilization('Folk');
    civ.ext.leader.name = 'UNIT_JUNGLE_BEAST';
    civ.lists = { Civilization_CityNames: { added: [{ CityName: 'UNIT_JUNGLE_BEAST' }], keyNumbers: { UNIT_JUNGLE_BEAST: 0 }, keyNext: 1 } };
    const s = run(opened([beast, heir, civ]), rename(beast, 'Monster'));
    const h = at(s, heir);
    expect(h.columns.GoodyHutUpgradeUnitClass).toBe('UNITCLASS_MONSTER');
    expect(h.lists!.Unit_ClassUpgrades!.added).toEqual([{ UnitClassType: 'UNITCLASS_MONSTER' }]);
    expect(h.texts.Help).toBe('UNIT_JUNGLE_BEAST');
    expect(h.translations).toEqual(heir.translations);
    expect(at(s, civ)).toEqual(civ);
    expect(referencesTo(opened([beast, heir, civ]).project!, beast).map((r) => r.componentId)).toEqual([heir.id, heir.id]);
  });

  it('follow in what an item starts from, a change edits and an item’s own link to itself', () => {
    const p = newPromotion('Shield');
    p.columns = { ...p.columns, PromotionPrereqOr1: 'PROMOTION_SHIELD' };
    const heir = newUnit('Heir');
    heir.lists = { Unit_FreePromotions: { added: [], removed: [{ PromotionType: 'PROMOTION_SHIELD' }], order: [{ PromotionType: 'PROMOTION_SHIELD' }] } };
    const change = { ...newTweak('Ability'), area: 'trait' as const, row: { existing: 'TRAIT_X' }, columns: { FreeUnit: 'UNITCLASS_HEIR' } } as ModComponent;
    const s = run(opened([p, heir, change]), rename(p, 'Wall'), rename(heir, 'Prince'));
    expect(at(s, p).columns.PromotionPrereqOr1).toBe('PROMOTION_WALL');
    expect(at(s, heir).lists!.Unit_FreePromotions).toEqual({ added: [], removed: [{ PromotionType: 'PROMOTION_WALL' }], order: [{ PromotionType: 'PROMOTION_WALL' }] });
    expect(at(s, change).columns.FreeUnit).toBe('UNITCLASS_PRINCE');
  });
});

describe('a name that passes through another', () => {
  const setup = () => {
    const hall = newBuilding('Hall');
    const gate = newBuilding('Gate');
    const [toHall, toGate] = [newCivilization('One'), newCivilization('Two')];
    toHall.ext.ability.columns = { FreeBuilding: 'BUILDING_HALL' };
    toGate.ext.ability.columns = { FreeBuilding: 'BUILDING_GATE' };
    return { hall, gate, toHall, toGate, s: opened([hall, gate, toHall, toGate]) };
  };
  const links = (s: AppState, x: ReturnType<typeof setup>) => [free(s, x.toHall), free(s, x.toGate)];

  it('keeps both links through another item’s exact name and through a game name', () => {
    const x = setup();
    expect(links(run(x.s, ...typed(x.hall, 'Gate House')), x)).toEqual(['BUILDING_GATE_HOUSE', 'BUILDING_GATE']);
    expect(links(run(x.s, ...typed(x.hall, 'Library Tower')), x)).toEqual(['BUILDING_LIBRARY_TOWER', 'BUILDING_GATE']);
  });

  it('settles when the other item is the one renamed or deleted, and when two swap names', () => {
    const x = setup();
    expect(links(run(x.s, rename(x.hall, 'Gate'), rename(x.gate, 'Door')), x)).toEqual(['BUILDING_GATE', 'BUILDING_DOOR']);
    expect(links(run(x.s, rename(x.hall, 'Gate'), rename(x.gate, 'Hall')), x)).toEqual(['BUILDING_GATE', 'BUILDING_HALL']);
    expect(free(run(x.s, rename(x.hall, 'Gate'), { type: 'removeComponent', id: x.gate.id }), x.toHall)).toBe('BUILDING_GATE');
    // Another edit while they clash changes nothing.
    expect(links(run(x.s, rename(x.hall, 'Gate'), { type: 'updateComponent', id: x.hall.id, patch: { columns: { Cost: 3 } } }, rename(x.hall, 'Fort')), x)).toEqual(['BUILDING_FORT', 'BUILDING_GATE']);
  });

  it('keeps them through a change of prefix made while they clash', () => {
    const x = setup();
    expect(links(run(x.s, rename(x.hall, 'Gate'), prefix('Q'), rename(x.hall, 'Fort')), x)).toEqual(['BUILDING_Q_FORT', 'BUILDING_Q_GATE']);
  });

  it('forgets a clash when another project is opened', () => {
    const x = setup();
    const s = run(x.s, rename(x.hall, 'Gate'));
    expect(run(s, { type: 'loadProject', projectDir: '/q', project: newProject('Q', 'T') }).heldTypes).toBeUndefined();
  });
});

describe('numbers given to added items', () => {
  const noClash = (p: ModProject) => {
    const types = p.components.flatMap((c) => mintedTypes(c).map((m) => m.type));
    expect(types).toHaveLength(new Set(types).size);
    expect(errors(p).filter((m) => /same|already|share/i.test(m))).toEqual([]);
  };

  it('step over a name an export fixed, before and after the project is opened again', () => {
    const unit = newUnit('New Unit');
    let s = opened([unit]);
    s = run(s, exportNow(s), rename(unit, 'Renamed'));
    for (const p of [s.project!, saved(s.project!)]) {
      const next = run(opened(p.components), { type: 'addComponent', component: newUnit('New Unit') });
      expect(next.project!.components[1]!.name).toBe('New Unit 2');
      noClash(next.project!);
    }
  });

  it('step over a leader’s and an ability’s fixed names, and an ability named after its civilization', () => {
    const civ = newCivilization('Atlantis');
    civ.ext.leader.name = 'Keto';
    civ.ext.ability.name = 'Tides';
    let s = opened([civ]);
    s = run(s, exportNow(s));
    const was = at(s, civ);
    s = run(s, { type: 'updateComponent', id: civ.id, patch: { name: 'Mu', ext: { ...was.ext, leader: { ...was.ext.leader, name: 'Ra' }, ability: { ...was.ext.ability, name: 'Sands' } } } as Partial<ModComponent> });
    const twin = () => {
      const c = newCivilization('Atlantis');
      c.ext.leader.name = 'Keto';
      c.ext.ability.name = 'Tides';
      return c;
    };
    for (const p of [s.project!, saved(s.project!)]) {
      const next = run(opened(p.components), { type: 'addComponents', components: [twin(), twin()] });
      expect(next.project!.components.slice(1).map((c) => [c.name, (c as CivilizationComponent).ext.leader.name, (c as CivilizationComponent).ext.ability.name])).toEqual([
        ['Atlantis 2', 'Keto 2', 'Tides 2'],
        ['Atlantis 3', 'Keto 3', 'Tides 3'],
      ]);
      noClash(next.project!);
    }
    // An ability with no name is called "<civilization> Trait".
    const named = newCivilization('Mu');
    named.ext.leader.name = 'Ra';
    named.ext.ability.name = 'Atlantis Trait';
    const plain = twin();
    plain.ext.ability.name = '';
    const [added] = withUniqueNames([named], [plain]) as [CivilizationComponent];
    expect(traitTypeName(added)).not.toBe(traitTypeName(named));
    expect(leaderTypeName(added)).toBe('LEADER_KETO');
  });

  it('count past the largest whole number a computer adds one to', () => {
    for (const [from, to] of [['9007199254740991', '9007199254740992'], ['9007199254740992', '9007199254740993'], ['99999999999999999999', '100000000000000000000'], ['007', '8']]) {
      expect(withUniqueNames([newUnit(`Unit ${from}`)], [newUnit(`Unit ${from}`)])[0]!.name).toBe(`Unit ${to}`);
    }
  }, 300_000);
});

describe('the word Unnamed', () => {
  it('is a name like any other for an item, and a name with no letter A to Z never makes it', () => {
    for (const name of ['Unnamed', 'UNNAMED', 'Ünnâmed', ' unnamed ']) {
      const p = newProject('W', 'T');
      p.components.push(newUnit(name));
      expect(errors(p)).toEqual([]);
      const frozen = freezeDatabaseIds(p);
      expect(frozen.components[0]!.dbName).toBe('UNNAMED');
      expect(buildMod(frozen, () => Buffer.alloc(0)).manifest.components[0]!.databaseType).toBe('UNIT_UNNAMED');
    }
    for (const name of ['!!!', '···', '日本']) {
      const p = newProject('W', 'T');
      p.components.push(newUnit(name));
      expect(errors(p)).toEqual([]);
      expect(freezeDatabaseIds(p).components[0]!.dbName).toBe(`ID_${p.components[0]!.id.toUpperCase()}`);
    }
  });

  it('is explained as a prefix, which it cannot be, and so is one with no letters', () => {
    const say = (typePrefix: string) => {
      const p = newProject('W', 'T');
      p.components.push(newUnit('Tiger'));
      p.properties.typePrefix = typePrefix;
      return validateProject(p).filter((i) => i.field === 'typePrefix').map((i) => i.message).join();
    };
    // Published mods with this prefix were written without one, so what it writes stays.
    for (const x of ['Unnamed', 'ünnamed', 'UNNAMED_']) {
      expect(normalizeTypePrefix(x)).toBe('');
      expect(say(x)).toMatch(/keeps the word “Unnamed” for itself.*another/);
    }
    expect(say('!!')).toMatch(/needs a letter A to Z or a digit/);
    expect(say('')).toBe('');
    expect(say('MFM')).toBe('');
  });
});

describe('ids that are also places in the app', () => {
  it('are changed when a project is opened, with everything that names them', () => {
    const make = (ids: [string, string, string, string]) => {
      const p = newProject('Ids', 'T');
      p.properties.guid = 'A1B2C3D4-1234-4567-89AB-1234567890AB';
      const civ = newCivilization('Atlantis');
      const unit = newUnit('Trident');
      const promotion = newPromotion('Tide');
      const building = newBuilding('Reef');
      [civ.id, unit.id, promotion.id, building.id] = ids;
      unit.ext.availability = { mode: 'unique', civilizationComponentId: civ.id };
      unit.texts = { ...unit.texts, Help: 'properties' };
      civ.ext.leader.name = 'properties';
      civ.ext.gameplayRules = [
        { ...newRule('population'), id: 'r1', target: building.id } as never,
        { ...newRule('unitGrant'), id: 'r2', promotionId: `project:${promotion.id}` } as never,
      ];
      p.components = [civ, unit, promotion, building];
      p.assets = [{ id: 'a', fileName: 'a.dds', originalName: 'a.dds' } as never];
      p.pack = { files: [{ sourceAssetId: 'a', name: 'a.dds', purpose: 'support', target: unit.id, references: [] } as never] };
      return p;
    };
    const got = saved(make(['properties', 'page:media', 'page:x', 'page:']));
    const [civ, unit, promotion, building] = got.components as [CivilizationComponent, ReturnType<typeof newUnit>, ModComponent, ModComponent];
    for (const c of got.components) expect(c.id).not.toMatch(/^(page:|properties$)/);
    expect(new Set(got.components.map((c) => c.id)).size).toBe(4);
    expect(unit.ext.availability).toEqual({ mode: 'unique', civilizationComponentId: civ.id });
    expect(civ.ext.gameplayRules).toMatchObject([{ target: building.id }, { promotionId: `project:${promotion.id}` }]);
    expect(got.pack!.files[0]!.target).toBe(unit.id);
    expect([civ.ext.leader.name, unit.texts.Help]).toEqual(['properties', 'properties']);
    // The same every time it is opened, and the same project otherwise.
    expect(saved(make(['properties', 'page:media', 'page:x', 'page:']))).toEqual(got);
    const plain = saved(make([civ.id, unit.id, promotion.id, building.id]));
    expect(got).toEqual(plain);
    // An id the new one would repeat is stepped over.
    const p = make(['properties', civ.id, 'c', 'd']);
    expect(new Set(saved(p).components.map((c) => c.id)).size).toBe(4);
  });
});
