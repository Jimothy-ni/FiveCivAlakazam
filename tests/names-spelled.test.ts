/**
 * What a name gives the game's own name of an item (its Type): letters A to Z can stand for are spelled out, and where
 * any are left over the item's id marks it, so two names are never one Type because letters were dropped. What an
 * export fixed stays, and the links of a project saved before this follow on opening it.
 */
import { describe, expect, it } from 'vitest';
import { analyzeProject } from '../src/core/analyze';
import { defaultTypePrefix, newBuilding, newCivilization, newOtherModList, newProject, newPromotion, newTweak, newUnit } from '../src/core/factory';
import { messageHead, quotedName, withoutHead } from '../src/core/format';
import { comparableName, componentTypeName, fileFragment, fragmentAmong, leaderTypeName, linkedTypes, mintedTypes, normalizeTypePrefix, traitTypeName, withNamesAsBefore } from '../src/core/ids';
import { freezeDatabaseIds, loadProject } from '../src/core/migrate';
import { soundFileStem } from '../src/core/packPlan';
import type { BuildingComponent, CivilizationComponent, ModComponent, ModProject } from '../src/core/types';
import { validateProject } from '../src/core/validate';
import { reducer, withUniqueNames, type Action, type AppState } from '../src/renderer/src/state';
import { newMapPackFile } from './support/alphabetProjects';
import { markedProject } from './support/ownFiles';

const unit = (name: string, id = 'k3j9') => componentTypeName('unit', { id, name });
const errors = (p: ModProject) => validateProject(p).filter((i) => i.severity === 'error').map((i) => i.message);
const saved = (p: ModProject) => loadProject(JSON.parse(JSON.stringify(p)));
const project = (components: ModComponent[], typePrefix = '') => ({ ...newProject('M', 'x', { typePrefix }), components });

describe('the Type of a name', () => {
  it.each([
    ['Łódź Guard', 'LODZ_GUARD'], ['Żółć', 'ZOLC'], ['Ærø Øst', 'AERO_OST'], ['Ålesund', 'ALESUND'], ['Straße', 'STRASSE'], ['STRAẞE', 'STRASSE'], ['Äußere Öfen', 'AUSSERE_OFEN'],
    ['Işık', 'ISIK'], ['İstanbul Ağa', 'ISTANBUL_AGA'], ['Việt Đoàn', 'VIET_DOAN'], ['Þór Eiður', 'THOR_EIDUR'], ['Ħal Far', 'HAL_FAR'], ['ﬁre', 'FIRE'],
    ['1700', '1700'], ['１７', '17'], ['1️⃣', '1'], ['Guard – “First”', 'GUARD_FIRST'], ['Acme®', 'ACME'], ['Hawaiʻi', 'HAWAII'], ['Ann’s', 'ANNS'], ['Unnamed', 'UNNAMED'],
  ])('%s is spelled out whole', (name, fragment) => expect(unit(name)).toBe(`UNIT_${fragment}`));

  it.each([
    ['Рыцарь 1', '1_'], ['Στρατός B', 'B_'], ['حرس 3', '3_'], ['第1軍', '1_'], ['山川 Line', 'LINE_'], ['さくら X', 'X_'], ['한국 Guard', 'GUARD_'], ['Guard 🏰', 'GUARD_'], ['Guard ★', 'GUARD_'], ['٣ Guard', 'GUARD_'],
    ['Москва', ''], ['Αθήνα', ''], ['حرس', ''], ['长城', ''], ['ひらがな', ''], ['한국', ''], ['🏰', ''], ['٣', ''], ['!!!', ''],
  ])('%s has letters left over, so the id marks it', (name, fragment) => expect(unit(name)).toBe(`UNIT_${fragment}ID_K3J9`));

  it.each([
    ['Рыцарь 1', 'Лучник 1'], ['Øst', 'Æst'], ['Łódź Guard', 'Ódź Guard'], ['Ħal Far', 'Al Far'], ['第1軍', '第2軍'], ['第1軍', '第1艦隊'], ['Straße', 'Stra e'], ['山川 Line', '森林 Line'],
    ['حرس 3', 'جيش 3'], ['Guard 🏰', 'Guard 🏯'], ['Guard ★', 'Guard ★★'], ['Йод 1', 'Иод 1'], ['が 1', 'か 1'],
  ])('%s and %s are two items of every kind that has a Type', (a, b) => {
    for (const make of [newUnit, newBuilding, newPromotion]) expect(errors(project([make(a), make(b)])).filter((m) => /same game name|would replace/.test(m))).toEqual([]);
    const [x, y] = [newCivilization(a), newCivilization(b)];
    x.ext.leader.name = b;
    y.ext.leader.name = a;
    const types = [x, y].flatMap((c) => mintedTypes(c, 'MM')).map((m) => m.type);
    expect(new Set(types).size).toBe(types.length);
    expect(fileFragment(x).toLowerCase()).not.toBe(fileFragment(y).toLowerCase());
  });

  it('is one for names that differ in accents or spelling alone, and the message says so', () => {
    for (const [a, b] of [['Bà', 'Bá'], ['Øst', 'Ost'], ['Straße', 'Strasse']]) expect(errors(project([newUnit(a!), newUnit(b!)])).join()).toMatch(/would have the same game name as .*Rename/);
  });

  it('numbers an added item only when its Type would be taken', () => {
    const added = (have: string, name: string) => withUniqueNames([newUnit(have)], [newUnit(name)])[0]!.name;
    expect(added('Рыцарь 1', 'Лучник 1')).toBe('Лучник 1');
    expect(added('Рыцарь 1', 'Рыцарь 1')).not.toBe('Рыцарь 1');
    expect(added('Ost', 'Øst')).toBe('Øst 2');
    expect(comparableName('Рыцарь 1')).not.toBe(comparableName('1'));
  });

  it('follows a rename to another alphabet and back, with the links', () => {
    const [hall, user] = [newBuilding('Hall'), newBuilding('Annex')];
    user.columns = { ...user.columns, FreeBuilding: 'BUILDINGCLASS_HALL' };
    let s = reducer({ project: null, projectDir: null, selection: 'properties', session: 0 } as unknown as AppState, { type: 'loadProject', projectDir: '/p', project: project([hall, user]) });
    const link = (name: string) => {
      s = reducer(s, { type: 'updateComponent', id: hall.id, patch: { name } } as Action);
      return s.project!.components[1]!.columns.FreeBuilding;
    };
    const id = hall.id.toUpperCase();
    expect(['Зал', 'Зал 1', 'Øl', 'Hall', 'Зал 1', ''].map(link).slice(0, 5)).toEqual([`BUILDINGCLASS_ID_${id}`, `BUILDINGCLASS_1_ID_${id}`, 'BUILDINGCLASS_OL', 'BUILDINGCLASS_HALL', `BUILDINGCLASS_1_ID_${id}`]);
    expect(link('Hall')).toBe('BUILDINGCLASS_HALL');
    // Deleted, renamed around and undone: the link still names it.
    link('Зал 1');
    s = reducer(s, { type: 'removeComponent', id: hall.id } as Action);
    s = reducer(s, { type: 'undoRemove', key: hall.id } as Action);
    expect(s.project!.components.find((c) => c.id === user.id)!.columns.FreeBuilding).toBe(`BUILDINGCLASS_1_ID_${id}`);
  });
});

describe('the prefix, and names nothing fixes', () => {
  it('spells a prefix, the first one of a new mod too', () => {
    expect(['Ørn', 'Łódź', 'ß', 'Моё'].map(normalizeTypePrefix)).toEqual(['ORN', 'LODZ', 'SS', '']);
    expect(['Łódź', 'Österreich Mod', 'Ærø', 'Моя мода', 'Моя мода 2'].map(defaultTypePrefix)).toEqual(['LOD', 'OM', 'AER', '', 'M2']);
  });

  it('tells maps, folders and recordings apart, the plain one as exported before', () => {
    expect(fragmentAmong('Øst', ['Øst'])).toBe('ST');
    const all = ['Карта 1', 'Гора 1', '1'];
    expect(fragmentAmong('Карта 1', all.slice(0, 2))).toBe('1');
    expect(fragmentAmong('Гора 1', all.slice(0, 2))).toMatch(/^1_ID_[A-Z0-9]+$/);
    expect(new Set(all.map((n) => fragmentAmong(n, all))).size).toBe(3);
    expect(fragmentAmong('1', all)).toBe('1');
    const songs = ['Марш 1.mp3', 'Гимн 1.mp3'];
    expect(new Set(songs.map((n) => soundFileStem('AB12CD34-0', n, songs))).size).toBe(2);
    const files = [newMapPackFile('Vale', 'Долина 1', 'Карты 1'), newMapPackFile('Peak', 'Гора 1', 'Карты 1'), newMapPackFile('Lake', 'Озеро 1', 'Ещё 1')];
    const p = { ...markedProject('M', 'x', { typePrefix: 'MM' }), pack: { files } } as unknown as ModProject;
    p.assets = files.map((f) => ({ id: f.sourceAssetId, fileName: `${f.sourceAssetId}.pack`, originalName: f.name, width: 0, height: 0 }));
    expect(errors(p)).toEqual([]);
    expect(new Set(analyzeProject(p).generated.files.map((f) => f.content).join('\n').match(/MAP_5CAM_AB12CD34_\w+/g)).size).toBe(3);
  });
});

/** The project as 0.6.1 saved it: every link holding the Type its item had then. */
function as061(components: ModComponent[], typePrefix = ''): ModProject {
  const p = project(components, typePrefix);
  const names = withNamesAsBefore(() => components.map((c) => mintedTypes(c, normalizeTypePrefix(typePrefix)).map((m) => m.type)));
  const text = JSON.stringify(p).replace(/"@(\d+)\.(\d+)"/g, (_, i: string, k: string) => `"${names[Number(i)]![Number(k)]!}"`);
  return { ...(JSON.parse(text) as ModProject), formatVersion: 15 };
}
/** A building linked to by class (its Type's second), the ability's free building (its first) and a list. */
function linked(name: string, others: ModComponent[] = [], typePrefix = '') {
  const [hall, user, civ, tweak] = [newBuilding(name), newBuilding('Annex'), newCivilization('Østland'), newTweak('building')];
  user.columns = { ...user.columns, FreeBuilding: '@0.1' };
  user.lists = { Building_ClassesNeededInCity: { added: [{ BuildingClassType: '@0.1' }] } };
  user.texts = { ...user.texts, Strategy: 'BUILDING_ST' };
  civ.ext.leader.name = 'Bjørn';
  civ.ext.ability.columns = { ...civ.ext.ability.columns, FreeBuilding: '@0.0' };
  tweak.name = 'Annex change';
  tweak.lists = { Building_ClassesNeededInCity: { added: [{ BuildingClassType: '@0.1' }] } };
  const p = as061([hall, user, civ, tweak, ...others], typePrefix);
  const links = (q: ModProject) => {
    const [, u, c, t] = q.components as [BuildingComponent, BuildingComponent, CivilizationComponent, ModComponent];
    const list = (x: ModComponent) => x.lists!.Building_ClassesNeededInCity!.added![0]!.BuildingClassType;
    return [u.columns.FreeBuilding, list(u), c.ext.ability.columns.FreeBuilding, list(t)];
  };
  return { p, hall, links };
}

describe('a project saved by 0.6.1', () => {
  it.each([['Øst', 'ST', 'OST'], ['Зал 1', '1', '1_ID_'], ['ß', 'ID_', 'SS']])('%s: its links follow the new Type, once', (name, before, after) => {
    const { p, hall, links } = linked(name);
    const id = hall.id.toUpperCase();
    const full = (f: string) => (f.endsWith('ID_') ? f + id : f);
    expect(links(p)).toEqual([1, 1, 0, 1].map((k) => `BUILDING${k ? 'CLASS' : ''}_${full(before)}`));
    const open = saved(p);
    expect(links(open)).toEqual([1, 1, 0, 1].map((k) => `BUILDING${k ? 'CLASS' : ''}_${full(after)}`));
    expect(open.components[1]!.texts.Strategy).toBe('BUILDING_ST');
    expect(open.components[0]!.dbName).toBeUndefined();
    expect(saved(open)).toEqual(open);
    const civ = open.components[2] as CivilizationComponent;
    expect([leaderTypeName(civ), traitTypeName(civ)]).toEqual(['LEADER_BJORN', 'TRAIT_OSTLAND_TRAIT']);
  });

  it('keeps every Type an export fixed, and its prefix', () => {
    const { p, links } = linked('Øst', [newUnit('Рыцарь 1')], 'Ørn');
    const old = withNamesAsBefore(() => freezeDatabaseIds(p));
    expect(old.properties.frozenTypePrefix).toBe('RN');
    const open = saved(old);
    expect(open.components).toEqual(saved({ ...old, properties: { ...old.properties, typePrefix: 'RN' } }).components);
    expect(open.components.flatMap((c) => mintedTypes(c, normalizeTypePrefix(open.properties.typePrefix)).map((m) => m.type))).toEqual(
      withNamesAsBefore(() => p.components.flatMap((c) => mintedTypes(c, 'RN').map((m) => m.type))));
    expect(links(open)).toEqual(links(p));
    expect(open.properties.typePrefix).toBe('RN');
    expect(validateProject(open).some((i) => i.field === 'typePrefix')).toBe(false);
  });

  it('moves the links when the prefix is spelled out, if nothing was exported', () => {
    const { p, links } = linked('Hall', [], 'Ørn');
    expect(links(p)[2]).toBe('BUILDING_RN_HALL');
    const open = saved(p);
    expect(open.properties.typePrefix).toBe('ORN');
    expect(links(open)[2]).toBe('BUILDING_ORN_HALL');
    expect(saved(open)).toEqual(open);
  });

  it('keeps apart what was apart: an item that would now read like another keeps its Type', () => {
    const [a, b] = [newBuilding('Ølhall'), newBuilding('Olhall')];
    const open = saved(as061([a, b]));
    expect(open.components.map((c) => componentTypeName('building', c))).toEqual(['BUILDING_LHALL', 'BUILDING_OLHALL']);
    expect(errors(open).filter((m) => /same game name/.test(m))).toEqual([]);
    expect(saved(open)).toEqual(open);
    // Like one of the game's (Warriør), a leader, and the files of changes and of rows for other mods.
    expect(componentTypeName('unit', saved(as061([newUnit('Warriør')])).components[0]!)).toBe('UNIT_WARRI_R');
    const [x, y] = [newCivilization('A'), newCivilization('B')];
    x.ext.leader.name = 'Bjørn';
    y.ext.leader.name = 'Bjorn';
    expect((saved(as061([x, y])).components as CivilizationComponent[]).map((c) => leaderTypeName(c))).toEqual(['LEADER_BJ_RN', 'LEADER_BJORN']);
    for (const make of [() => newTweak('unit'), () => newOtherModList()]) {
      const two = ['Øst', 'Ost'].map((name) => ({ ...make(), name }) as ModComponent);
      expect(saved(as061(two)).components.map(fileFragment)).toEqual(['St', 'Ost']);
    }
  });

  it('leaves a link that may be another’s: two items of one old Type, or the game’s own', () => {
    const { p, links } = linked('Øst', [newBuilding('St')]);
    expect(links(saved(p))).toEqual(links(p));
    const [walls, user] = [newBuilding('Øwalls'), newBuilding('Annex')];
    user.columns = { ...user.columns, FreeBuilding: 'BUILDINGCLASS_WALLS' };
    expect(saved(project([walls, user])).components[1]!.columns.FreeBuilding).toBe('BUILDINGCLASS_WALLS');
  });

  it('does not mix up two items when one now has the Type the other had', () => {
    // ØXT was XT; XŦ was X and would be XT now.
    const [a, b, ...users] = [newBuilding('ØXT'), newBuilding('XŦ'), newBuilding('Annex'), newBuilding('Wing')];
    users.forEach((u, i) => (u.columns = { ...u.columns, FreeBuilding: `@${i}.1` }));
    const linkedTo = (p: ModProject) => p.components.slice(2).map((u) => p.components.filter((c) => mintedTypes(c, '').some((m) => m.type === u.columns.FreeBuilding)).map((c) => c.id));
    const open = saved(as061([a, b, ...users]));
    expect(linkedTo(open)).toEqual([[a.id], [b.id]]);
    // Opened again, the links stay where they are.
    expect(linkedTo(saved(open))).toEqual([[a.id], [b.id]]);
    expect(saved(open)).toEqual(open);
  });

  it('is upgraded from an older format by the names its links hold', () => {
    const promotion = newPromotion('Øst');
    const civ = newCivilization('Folk');
    civ.lists = { Trait_FreePromotions: { added: [{ PromotionType: '@0.0' }] } } as typeof civ.lists;
    const said: string[] = [];
    const open = loadProject({ ...as061([promotion, civ]), formatVersion: 13 }, [], said);
    expect(said.join()).toContain('(Øst) did nothing');
    const rows = open.components[1]!.lists!.Trait_FreePromotionUnitCombats!.added!;
    expect(new Set(rows.map((r) => r.PromotionType))).toEqual(new Set(['PROMOTION_OST']));
  });
});

describe('a file of this version', () => {
  const building = (name: string, link?: string) => {
    const b = newBuilding(name);
    if (link) b.columns = { ...b.columns, FreeBuilding: link };
    return b;
  };
  const store = (p: ModProject) => reducer({ project: null, projectDir: null, selection: 'properties', session: 0 } as unknown as AppState, { type: 'loadProject', projectDir: '/p', project: p });

  it('is opened as it was saved, whatever older versions made of its names', () => {
    // XŦ and ØXT are not mixed up; Warriør still has to be renamed; a name kept by hand says nothing of the prefix.
    for (const p of [
      project([building('ØXT'), building('XŦ'), building('Annex', 'BUILDINGCLASS_XT')]),
      project([newUnit('Warriør'), newUnit('Øst'), newUnit('Ost')]),
      project([{ ...building('Ølhall'), dbName: 'LHALL' }, building('Annex', 'BUILDINGCLASS_ORN_LHALL')], 'Ørn'),
    ]) expect(saved(p)).toEqual(p);
  });

  it('keeps its links when the prefix an export fixed is typed again as it was', () => {
    const exported = withNamesAsBefore(() => freezeDatabaseIds(project([building('Olhall'), building('Annex', 'BUILDINGCLASS_RN_OLHALL')], 'Ørn')));
    let s = store(loadProject({ ...exported, formatVersion: 15 }));
    expect([s.project!.properties.typePrefix, errors(s.project!)]).toEqual(['RN', []]);
    s = reducer(s, { type: 'setProperties', properties: { typePrefix: 'Ørn' } } as Action);
    const again = saved(s.project!);
    expect(again).toEqual(s.project);
    expect(again.components[1]!.columns.FreeBuilding).toBe('BUILDINGCLASS_ORN_OLHALL');
    expect(errors(again)).toEqual([expect.stringMatching(/identifier prefix changed from “RN” to “ORN”/)]);
  });
});

describe('scripts and XML files of the project’s own', () => {
  const withFile = (name: string, components: ModComponent[]) => ({
    ...as061(components, 'MM'),
    assets: [{ id: 'a1', fileName: 'a1.pack', originalName: name, width: 0, height: 0 }],
    pack: { files: [{ sourceAssetId: 'a1', name, purpose: 'support' as const, target: '' }] },
  });
  const said = (p: ModProject) => {
    const changed: string[] = [];
    loadProject(JSON.parse(JSON.stringify(p)), [], changed);
    return changed;
  };

  it('the opening notice gives the old and the new names, in one line', () => {
    expect(said(withFile('My_Map.lua', [newUnit('Øst')]))).toEqual([
      'The game now knows some parts of this mod by other names. 5CAM does not change your own files: if My_Map.lua uses an old name, write the new one in it and import it again. UNIT_MM_ST is now UNIT_MM_OST, UNITCLASS_MM_ST is now UNITCLASS_MM_OST',
    ]);
    expect(said(withFile('Marks.fxsxml', Array.from({ length: 20 }, (_, i) => newUnit(`Øst ${i}`))))[0]).toMatch(/UNITCLASS_MM_OST_14, and 10 more$/);
  });

  it('nothing is said when no name changed, or there is no such file', () => {
    expect(said(withFile('My_Map.lua', [newUnit('Ost')]))).toEqual([]);
    expect(said(withFile('Drum.wav', [newUnit('Øst')]))).toEqual([]);
    expect(said({ ...withFile('My_Map.lua', [newUnit('Øst')]), formatVersion: 16 })).toEqual([]);
  });
});

describe('names in messages and on disk', () => {
  it('a name typed in quotation marks is not quoted twice', () => {
    for (const name of ['“The Cliff”', '"The Cliff"', '«Рок»', '„Der Fels“', '「岩」']) expect(quotedName(name)).toBe(name);
    expect(messageHead(' “Hamlet” ')).toBe('“Hamlet”: ');
    expect(quotedName('“Yes” and “No”')).toBe('““Yes” and “No””');
    expect([quotedName('Rock'), quotedName(' '), quotedName('““'), quotedName('"')]).toEqual(['“Rock”', '“Unnamed”', '“““”', '“"”']);
  });

  it('a mod named like a Windows device is refused, however it is written', () => {
    const said = (name: string) => validateProject(newProject(name, 'x')).some((i) => i.field === 'name' && i.severity === 'error' && /Windows keeps for a device/.test(i.message));
    for (const name of ['CON', 'nul', 'COM1', 'COM¹', 'com².x', 'LPT³', 'CONIN$', 'CONOUT$', 'Con .a', ' AUX', 'ＣＯＮ', 'NUL.txt']) expect(said(name), name).toBe(true);
    for (const name of ['Console', 'COM', 'COM10', 'Icon', 'My CON', 'CON2']) expect(said(name), name).toBe(false);
  });
});

it('the name at the head of a message comes off whichever marks it was typed with', () => {
  for (const name of ['Rowan', '“The Cliff”', '"The Cliff"', '«The Cliff»', '„The Cliff“', '「The Cliff」', '']) expect(withoutHead(messageHead(name) + 'needs “X”: a unit.'), name).toBe('needs “X”: a unit.');
});

describe('a box that gives an item of a class goes on naming one made unique since', () => {
  /** Beta gives Hall free, and Zed's ability a Guard, by their classes; then both become Zed's own. */
  const made = (hallName: string, guardName: string, typePrefix: string) => {
    const [zed, hall, beta, guard] = [newCivilization('Zed'), newBuilding(hallName), newBuilding('Beta'), newUnit(guardName)];
    const classOf = (c: ModComponent) => mintedTypes(c, typePrefix)[1]!.type;
    beta.columns = { ...beta.columns, FreeBuilding: classOf(hall) };
    zed.ext.ability.columns = { ...zed.ext.ability.columns, FreeUnit: classOf(guard) };
    for (const c of [hall, guard]) c.ext.availability = { mode: 'unique', civilizationComponentId: zed.id };
    return { ...newProject('M', 'T', { typePrefix }), components: [zed, hall, beta, guard] } as ModProject;
  };
  const errors = (p: ModProject) => validateProject(p).filter((i) => /neither the game nor this mod/.test(i.message)).map((i) => i.message);
  const links = (p: ModProject) => [p.components[2]!.columns.FreeBuilding, (p.components[0] as CivilizationComponent).ext.ability.columns.FreeUnit];
  const load = (project: ModProject) => reducer({ session: 0 } as AppState, { type: 'loadProject', projectDir: '/x', project });

  it.each([['Gate', 'Guard', 'MM'], ['Ægir Hall', 'Łódź Guard', 'MM'], ['Gate', 'Guard', 'Ørn'], ['Москва 1', 'Рыцарь 2', '']])('in a project of an older version: %s, %s, prefix “%s”', (hall, guard, prefix) => {
    const old = withNamesAsBefore(() => made(hall, guard, normalizeTypePrefix(prefix)));
    const opened = loadProject({ ...old, properties: { ...old.properties, typePrefix: prefix }, formatVersion: 15 });
    expect(errors(opened)).toEqual([]);
    expect(links(opened)).toEqual([1, 3].map((i) => linkedTypes(opened.components[i]!, opened.properties.typePrefix)[1]!.type));
  });

  it('after a new name and a new prefix', () => {
    let s = load(made('Gate', 'Guard', 'MM'));
    const [, hall, , guard] = s.project!.components;
    for (const action of [
      { type: 'updateComponent', id: hall!.id, patch: { name: 'Port' } }, { type: 'updateComponent', id: guard!.id, patch: { name: 'Watch' } },
      { type: 'setProperties', properties: { typePrefix: 'QQ' } },
    ] as Action[]) {
      s = reducer(s, action);
      expect(errors(s.project!), JSON.stringify(action)).toEqual([]);
    }
    expect(links(s.project!)).toEqual(['BUILDINGCLASS_QQ_PORT', 'UNITCLASS_QQ_WATCH']);
  });
});
