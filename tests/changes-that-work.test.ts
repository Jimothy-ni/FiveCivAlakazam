/** A change that works is never said to change nothing, whatever way it writes; what names an item is all of it. */
import { describe, expect, it } from 'vitest';
import { newBuilding, newCivilization, newProject, newPromotion, newTweak, newUnit } from '../src/core/factory';
import { generateMod } from '../src/core/generate';
import { componentTypeName, modMark } from '../src/core/ids';
import { loadProject } from '../src/core/migrate';
import { isOtherModSchema } from '../src/core/otherMods';
import type { PackFile } from '../src/core/packFiles';
import { planPack } from '../src/core/packPlan';
import { referencesTo } from '../src/core/referenceList';
import type { TweakTarget, ModComponent, ModProject } from '../src/core/types';
import { validateProject } from '../src/core/validate';
import { deleteMessage } from '../src/renderer/src/editors/registry';
import { learnFromSql, learnFromXml } from './support/learn';
import { packErrors } from './support/pack';
import { cityNames } from './support/starter';

const change = (area: TweakTarget, type: string, name = 'Change') => {
  const t = newTweak(name);
  t.area = area;
  t.row = { existing: type };
  return t;
};
const project = (components: ModComponent[], files: PackFile[] = []): ModProject => {
  const p = { ...newProject('M', 'me', { typePrefix: 'MM' }), components };
  if (files.length) p.pack = { files };
  p.assets = files.map((f) => ({ id: f.sourceAssetId, fileName: `${f.sourceAssetId}.pack`, originalName: f.name, width: 0, height: 0 }));
  return p;
};
const track = (name: string, target: string, tag?: string): PackFile => ({ purpose: 'track', name, target, sourceAssetId: name.replace(/\W/g, ''), ...(tag ? { tag } : {}) });

describe('a change that sets no column of its own', () => {
  const said = (p: ModProject, c: ModComponent) => {
    const out = generateMod(p);
    const words = out.explain.filter((e) => e.componentId === c.id).flatMap((e) => [...e.details, ...(e.technical ?? [])]).join('\n');
    return { empty: out.warnings.some((w) => w.componentId === c.id && w.code === 'empty-change'), words, files: out.files.map((f) => f.path) };
  };

  it('is not empty with a file under Maps and media', () => {
    const c = change('building', 'BUILDING_MONUMENT');
    const r = said(project([c], [{ purpose: 'building', name: 'Art.xml', target: c.id, sourceAssetId: 'x1', tag: 'ART_X' }]), c);
    expect(r).toMatchObject({ empty: false, words: expect.stringMatching(/uses Art\.xml from Maps and media/) as string });
    expect(r.files.some((f) => f.startsWith('SQL/Tweak_'))).toBe(false);
  });

  it('is not empty with a recording', () => {
    const c = change('leader', 'LEADER_ALEXANDER');
    c.assets.leaderAmbience = 'rec';
    const p = project([c]);
    p.assets.push({ id: 'rec', fileName: 'rec.wav', originalName: 'waves.wav', width: 0, height: 0, duration: 2 });
    const r = said(p, c);
    expect(r).toMatchObject({ empty: false, words: expect.stringContaining('waves.wav') as string });
    expect(r.words).not.toMatch(/No changes to/);
  });

  it('is not empty with only another mod’s setting', () => {
    const c = change('unit', 'UNIT_WARRIOR');
    c.columns = { Morale: 3 };
    const p = project([c]);
    const learned = { version: 1, columns: [{ table: 'Units', column: 'Morale', kind: 'whole' as const, default: 0 }], tables: [], unread: [] };
    p.properties.modRelationships = [{ relation: 'dependency', target: 'mod', id: '11111111-1111-1111-1111-111111111111', title: 'Other', learned }];
    const r = said(p, c);
    expect(r.files.some((f) => f.startsWith('SQL/OtherMods_'))).toBe(true);
    expect(r.empty).toBe(false);
    expect(r.words).not.toMatch(/No changes to/);
  });

  it('is empty when another mod only offers settings for it, and not when one is set', () => {
    const learned = {
      version: 1,
      columns: [{ table: 'Units', column: 'Morale', kind: 'whole' as const, default: 0 }, { table: 'Unit_FreePromotions', column: 'Chance', kind: 'whole' as const, default: 0 }],
      tables: [{ table: 'Unit_Extra', columns: [{ column: 'UnitType', kind: 'text' as const, reference: 'Units' }, { column: 'Size', kind: 'whole' as const }] }],
      unread: [],
    };
    const withMod = (c: ModComponent) => {
      const p = project([c]);
      p.properties.modRelationships = [{ relation: 'dependency', target: 'mod', id: '11111111-1111-1111-1111-111111111111', title: 'Other', learned }];
      return said(p, c);
    };
    const nothing = withMod(change('unit', 'UNIT_WARRIOR'));
    expect(nothing).toMatchObject({ empty: true, files: [], words: expect.stringMatching(/No changes to/) as string });
    // An empty edit of its list is nothing either.
    expect(withMod({ ...change('unit', 'UNIT_WARRIOR'), lists: { Unit_Extra: { added: [] } } })).toMatchObject({ empty: true, files: [] });
    const listed = withMod({ ...change('unit', 'UNIT_WARRIOR'), lists: { Unit_Extra: { added: [{ Size: 2 }] } } });
    expect(listed.empty).toBe(false);
    expect(listed.words).toMatch(/Size 2/);
    expect(listed.words.match(/Size 2/g)).toHaveLength(1);
  });

  it('is empty with nothing, and writes no file', () => {
    const c = change('unit', 'UNIT_WARRIOR');
    const r = said(project([c]), c);
    expect(r.empty).toBe(true);
    expect(r.files).toEqual([]);
  });
});

describe('music of one game civilization from two changes', () => {
  const [a, b] = [change('civilization', 'CIVILIZATION_AMERICA', 'One'), change('civilization', 'CIVILIZATION_AMERICA', 'Two')];

  it('is one set: numbered across both, its tag written once', () => {
    const p = project([a, b], [track('A.ogg', a.id), track('B.ogg', b.id)]);
    const plan = planPack(p);
    expect(packErrors(plan)).toEqual([]);
    expect(plan.audioScripts.map((s) => s.script)).toEqual([1, 2].map((n) => `SONG_${modMark(p.properties.guid)}_AMERICA_PEACE_${n}`));
    expect(plan.text[0]!.content.match(/SET SoundtrackTag/g)).toHaveLength(1);
  });

  it('with two sets is an error, since only one could play', () => {
    expect(packErrors(planPack(project([a, b], [track('A.ogg', a.id), track('B.ogg', b.id, 'Zulu')]))).join()).toMatch(/the same “Plays with” choice/);
  });
});

it('Problems tells of a building’s own art, at its file', () => {
  const c = newBuilding('Hall');
  const p = project([c], [{ purpose: 'building', name: 'Art.xml', target: c.id, sourceAssetId: 'x1', tag: 'ART_X' }]);
  expect(validateProject(p)).toContainEqual(expect.objectContaining({ severity: 'warning', field: 'file:Art.xml', message: expect.stringMatching(/^Art\.xml: /) as string }));
});

it('deleting an item names the files made for it', () => {
  const unit = newUnit('Wolf');
  const p = project([unit], [{ purpose: 'model', name: 'Wolf.fxsxml', target: unit.id, sourceAssetId: 'm' }]);
  expect(deleteMessage(unit, referencesTo(p, unit))).toMatch(/Wolf\.fxsxml \(Maps and media\)/);
});

describe('an old effect whose bonus something else uses', () => {
  const open = (use: boolean) => {
    const civ = newCivilization('Atlantis');
    civ.lists = cityNames('Capital');
    const guard = newPromotion('Home Guard');
    guard.columns = { CombatPercent: 15 };
    civ.ext.gameplayRules = [{ id: 'r', kind: 'territory', target: guard.id }];
    const unit = newUnit('Sentry');
    if (use) unit.lists = { Unit_FreePromotions: { added: [{ PromotionType: componentTypeName('promotion', guard, '') }] } };
    const p = { ...newProject('M', 'me'), components: [civ, guard, unit] };
    p.properties.typePrefix = '';
    const loaded = loadProject(JSON.parse(JSON.stringify({ ...p, formatVersion: 13 })));
    return loaded.components.find((c) => c.name === 'Home Guard')!.columns;
  };
  it('stays an effect, and its bonus as it was', () => {
    expect(open(true)).toMatchObject({ CombatPercent: 15 });
    expect(open(false)).toMatchObject({ FriendlyLandsModifier: 15 });
  });
});

it('a project file with no mod id opens, and validation says so', () => {
  const { guid: _guid, ...properties } = newProject('M', 'me').properties;
  void _guid;
  const p = loadProject(JSON.parse(JSON.stringify({ ...project([newUnit('Wolf')]), properties: { ...properties, typePrefix: '' } })));
  expect(validateProject(p).map((i) => i.message).join('\n')).toMatch(/has no mod id/);
});

describe('what another mod adds', () => {
  it('a rule with a quoted name holding a space is a rule, not a column', () => {
    const [t] = learnFromSql('CREATE TABLE T (A TEXT, B TEXT, CONSTRAINT "my key" UNIQUE (A, B))').tables;
    expect(t!.columns.map((c) => c.column)).toEqual(['A', 'B']);
    expect(t!.keys).toEqual([['A', 'B']]);
  });
  it('a column that must be filled in under a name 5CAM does not write is known from XML too', () => {
    const [t] = learnFromXml('<GameData><Table name="T"><Column name="A" type="text"/><Column name="My Value" type="text" notnull="true"/></Table></GameData>').tables;
    expect(t!.unwritable).toEqual(['My Value']);
  });
  it('a scratch table leaves nothing behind, and a plain comparison is one however it is spaced', () => {
    expect(learnFromSql('CREATE TABLE tmp AS SELECT 1; ALTER TABLE tmp ADD COLUMN X INTEGER; DROP TABLE tmp;').columns).toEqual([]);
    expect(learnFromSql('CREATE TABLE T (A TEXT COLLATE  BINARY UNIQUE)').tables[0]!.unsupported).toBeUndefined();
    expect(learnFromSql('CREATE TABLE T (A TEXT COLLATE NOCASE UNIQUE)').tables[0]!.unsupported).toHaveLength(1);
  });
  it('a damaged record of it is refused', () => {
    const sound = { version: 1, columns: [], tables: [{ table: 'T', columns: [], ifNotExists: true }], unread: [] };
    expect(isOtherModSchema(sound)).toBe(true);
    expect(isOtherModSchema({ ...sound, unclear: 5 })).toBe(false);
    expect(isOtherModSchema({ ...sound, tables: [{ table: 'T', columns: [], ifNotExists: 'yes' }] })).toBe(false);
  });
});
