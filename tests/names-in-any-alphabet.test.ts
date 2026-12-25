import { afterAll, describe, expect, it } from 'vitest';
import { analyzeProject } from '../src/core/analyze';
import { buildMod } from '../src/core/build';
import { newBuilding, newCivilization, newMapPackFile, newProject, newUnit } from './support/alphabetProjects';
import { componentTypeName, leaderTypeName, mintedTypes, normalizeTypePrefix, traitTypeName } from '../src/core/ids';
import { freezeDatabaseIds, loadProject } from '../src/core/migrate';
import { soundFileStem } from '../src/core/packPlan';
import { cityNameClashes } from '../src/core/schema/cityStates';
import { isNew, type ModComponent, type ModProject } from '../src/core/types';
import { validateProject } from '../src/core/validate';
import { withUniqueNames } from '../src/renderer/src/state';
import { everyChangeAreaProject, everyKindProject } from './support/coverageProjects';
import { applyUpdateFiles, freshRealDb, modUpdateFiles, stubAsset } from './support/civ5dbState';
import { namesEdit } from './support/lists';
import { markedProject } from './support/ownFiles';

// A mod's things may be called anything its player can read. The names the game's tables know them by are the app's
// business: they hold only A to Z, digits and underscores, whatever was typed.

const errors = (p: ModProject) => validateProject(p).filter((i) => i.severity === 'error').map((i) => i.message);
const WORDS = ['Москва', '日本帝国', 'عربي', 'Γαλαξίας', 'ไทย', '한국', '!!!', '🏛', 'Київ', 'ירושלים'];

/** Every new item of a project called something with no letter A to Z, and nothing frozen yet. */
function renamed(p: ModProject): ModProject {
  const old = new Map<string, string>();
  const components = p.components.map((c, i) => {
    const name = `${WORDS[i % WORDS.length]!}${'·'.repeat(Math.floor(i / WORDS.length))}`;
    const next = { ...c, name } as ModComponent;
    delete next.dbName;
    if (isNew(next, 'civilization')) next.ext = { ...next.ext, leader: { ...next.ext.leader, name: `Вождь${'!'.repeat(i)}` }, ability: { ...next.ext.ability, name: i % 2 ? '' : 'Сила' } };
    const [was, is] = [mintedTypes(c, ''), mintedTypes(next, '')];
    was.forEach((m, k) => old.set(m.type, is[k]!.type));
    return next;
  });
  // The links between them follow, as they do when an item is renamed in the window.
  const text = JSON.stringify(components).replace(/"([A-Z]+_[A-Z0-9_]+)"/g, (whole, type: string) => (old.has(type) ? `"${old.get(type)!}"` : whole));
  return { ...p, components: JSON.parse(text) as ModComponent[] };
}

const db = freshRealDb();
afterAll(() => db.close());

describe('names in any alphabet', () => {
  for (const [title, make] of [['every kind of new item', everyKindProject], ['a change to every kind of game item', everyChangeAreaProject]] as const) {
    it(`export for ${title}`, () => {
      const p = renamed(make());
      p.properties.name = 'Моя мода';
      expect(errors(p)).toEqual([]);
      const types = p.components.flatMap((c) => mintedTypes(c, '')).map((m) => m.type);
      expect(new Set(types).size).toBe(types.length);
      for (const t of types) expect(t).toMatch(/^[A-Z0-9_]+$/);

      const built = buildMod(p, (id) => Buffer.from(stubAsset(p, id)), { includeArt: false });
      for (const f of built.files) if (f.path !== built.modinfoFileName) expect(f.path).toMatch(/^[A-Za-z0-9_./ -]+$/);
      expect(new Set(built.files.map((f) => f.path.toLowerCase())).size).toBe(built.files.length);
      expect([built.folderName, built.modinfoFileName]).toEqual(['Моя мода (v 1)', 'Моя мода.modinfo']);
      expect(String(built.files.find((f) => f.path === built.modinfoFileName)?.content)).toContain('<Name>Моя мода</Name>');

      const { generated } = analyzeProject(p);
      for (const t of generated.writtenTexts ?? []) expect(t.tag).toMatch(/^[A-Z0-9_]+$/);
      const shown = new Set((generated.writtenTexts ?? []).map((t) => t.text));
      for (const c of p.components) if (!('existing' in c.row) && c.area !== 'otherModList' && c.area !== 'aiLeaning' && c.area !== 'flavor') expect(shown, c.area).toContain(c.name);
    });
  }

  it('give a mod the game database takes, with its links whole', () => {
    const p = renamed(everyKindProject());
    db.exec('BEGIN');
    try {
      expect(applyUpdateFiles(db, modUpdateFiles(p))).toEqual([]);
    } finally {
      db.exec('ROLLBACK');
    }
  });

  it('keep their Type once exported, whatever they are called later', () => {
    const p = newProject('M', 'x');
    const civ = newCivilization('Москва');
    civ.ext.leader.name = 'Юрий';
    const unit = newUnit('Стрелец');
    p.components.push(civ, unit);
    const types = (q: ModProject) => q.components.flatMap((c) => mintedTypes(c, '')).map((m) => m.type);
    const exported = freezeDatabaseIds(p);
    expect(types(exported)).toEqual(types(p));
    expect(componentTypeName('unit', unit)).toBe(`UNIT_ID_${unit.id.toUpperCase()}`);
    const later = { ...exported, components: exported.components.map((c) => (isNew(c, 'civilization') ? { ...c, name: 'Moscow', ext: { ...c.ext, leader: { ...c.ext.leader, name: 'Yuri' }, ability: { ...c.ext.ability, name: 'Walls' } } } : { ...c, name: 'Streltsy' })) } as ModProject;
    expect(types(freezeDatabaseIds(later))).toEqual(types(p));
  });

  it('are spelled with A to Z, and marked with the item’s id where they do not fit', () => {
    const unit = (name: string) => componentTypeName('unit', { id: 'abc', name });
    expect(unit('Øresund')).toBe('UNIT_ORESUND');
    expect(unit('Гвардия 2')).toBe('UNIT_2_ID_ABC');
    expect(unit('Café')).toBe('UNIT_CAFE');
    expect(unit('Unnamed')).toBe('UNIT_UNNAMED');
    expect(componentTypeName('unit', { id: 'abc', name: 'x', dbName: '!!!' })).toBe('UNIT_UNNAMED');
  });

  it('two civilizations with unnamed abilities have two abilities', () => {
    const [a, b] = [newCivilization('Москва'), newCivilization('Київ')];
    expect(traitTypeName(a)).not.toBe(traitTypeName(b));
    expect(leaderTypeName({ ...a, ext: { ...a.ext, leader: { ...a.ext.leader, name: 'Юрий' } } })).toBe(`LEADER_ID_${a.id.toUpperCase()}`);
  });

  it('ids made by hand never read alike or like a game name', () => {
    const type = (id: string) => componentTypeName('unit', { id, name: 'Москва' });
    const made = ['a-b', 'a_b', 'A_B', 'ab', 'warrior', 'x'.repeat(80), 'я'].map(type);
    expect(new Set(made).size).toBe(made.length);
    for (const t of made) expect(t).toMatch(/^UNIT_ID_[A-Z0-9]{1,13}$/);
  });

  it('are numbered on adding only when the words are the same', () => {
    const names = (added: ModComponent[]) => withUniqueNames([newUnit('Москва')], added).map((c) => c.name);
    expect(names([newUnit('Київ'), newUnit('Москва')])).toEqual(['Київ', 'Москва 2']);
  });

  it('of cities clash only when they are the same', () => {
    const p = newProject('M', 'x');
    const civ = newCivilization('Rus');
    civ.lists = { Civilization_CityNames: namesEdit('CityName', ['Москва', 'Тверь']) };
    p.components.push(civ);
    expect(cityNameClashes(p, 'москва', '', {})).toEqual(['this mod’s civilization “Rus”']);
    expect(cityNameClashes(p, 'Київ', '', {})).toEqual([]);
  });

  it('are no identifier prefix, which says what one needs', () => {
    expect(normalizeTypePrefix('Моё')).toBe('');
    const p = newProject('M', 'x', { typePrefix: 'Моё' });
    expect(validateProject(p).find((i) => i.field === 'typePrefix')?.message).toMatch(/needs a letter A to Z or a digit/);
  });

  it('tell maps, their folders and recordings apart', () => {
    const files = [newMapPackFile('Vale', 'Долина', 'Карты'), newMapPackFile('Peak', 'Гора', 'Карты'), newMapPackFile('Lake', 'Озеро', 'Ещё')];
    const p = { ...markedProject('M', 'x', { typePrefix: 'MM' }), pack: { files } } as unknown as ModProject;
    p.assets = files.map((f) => ({ id: f.sourceAssetId, fileName: `${f.sourceAssetId}.pack`, originalName: f.name, width: 0, height: 0 }));
    expect(errors(p)).toEqual([]);
    const sql = analyzeProject(p).generated.files.map((f) => f.content).join('\n');
    const maps = new Set(sql.match(/MAP_5CAM_AB12CD34_\w+/g));
    expect(maps.size).toBe(3);
    expect([...maps]).toContain('MAP_5CAM_AB12CD34_UNNAMED_UNNAMED');
    const all = ['Гимн.mp3', 'Марш.mp3', 'March.mp3', 'Марш.ogg'];
    expect(soundFileStem(p.properties.guid, 'Гимн.mp3', all)).toBe('FC_AB12CD34_UNNAMED');
    expect(new Set(all.slice(0, 3).map((n) => soundFileStem(p.properties.guid, n, all))).size).toBe(3);
    // Two files of one name are still one to the game, and are refused as such.
    expect(soundFileStem(p.properties.guid, 'Марш.ogg', all)).toBe(soundFileStem(p.properties.guid, 'Марш.mp3', all));
  });
});

describe('a project saved before such names could be exported', () => {
  const open = (p: ModProject) => loadProject({ ...(JSON.parse(JSON.stringify(p)) as ModProject), formatVersion: 15 });

  it('keeps the leader and ability Types a published mod holds', () => {
    const p = newProject('M', 'x');
    const civ = newCivilization('Rus');
    civ.dbName = 'RUS';
    civ.ext.leader.name = 'Юрий';
    civ.ext.ability.name = 'Стены';
    const second = newCivilization('Kyiv');
    second.ext.leader.name = 'Олег';
    p.components.push(civ, second);
    const [a, b] = open(p).components;
    expect([leaderTypeName(a as typeof civ), traitTypeName(a as typeof civ)]).toEqual(['LEADER_UNNAMED', 'TRAIT_UNNAMED']);
    expect(leaderTypeName(b as typeof civ)).toBe(`LEADER_ID_${second.id.toUpperCase()}`);
    // A later name no longer moves it.
    expect(leaderTypeName({ ...(a as typeof civ), ext: { ...(a as typeof civ).ext, leader: { ...(a as typeof civ).ext.leader, name: 'Yuri' } } })).toBe('LEADER_UNNAMED');
  });

  it('keeps its links to an item whose Type is now its own', () => {
    const p = newProject('M', 'x');
    const hall = newBuilding('Зал');
    const user = newBuilding('Annex');
    user.columns = { ...user.columns, FreeBuilding: 'BUILDINGCLASS_UNNAMED' };
    p.components.push(hall, user);
    expect(open(p).components[1]!.columns.FreeBuilding).toBe(`BUILDINGCLASS_ID_${hall.id.toUpperCase()}`);
    expect(open(open(p))).toEqual(open(p));
  });
});
