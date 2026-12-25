import { expect, it } from 'vitest';
import { analyzeProject } from '../src/core/analyze';
import { loadProject } from '../src/core/migrate';
import { buildMod } from '../src/core/build';
import { newBuilding, newCivilization, newProject, newTweak, newUnit } from '../src/core/factory';
import { generateMod } from '../src/core/generate';
import type { PackFile } from '../src/core/packFiles';
import type { ModComponent, ModProject } from '../src/core/types';
import { validateProject } from '../src/core/validate';
import { realDb } from './support/civ5dbReal';
import { modelTag } from '../src/core/modelArt';
import { modMark } from '../src/core/ids';

function media(item: ModComponent, purpose: PackFile['purpose']) {
  const p = newProject('Artwork', 'Tester');
  p.components.push(item);
  const name = purpose === 'model' ? 'Custom.fxsxml' : 'Custom.xml';
  p.assets.push({ id: 'file', fileName: 'file.pack', originalName: name, width: 0, height: 0 });
  p.pack = { files: [{ sourceAssetId: 'file', name, purpose, target: item.id, tag: 'CUSTOM' }] };
  return p;
}

function conflict(p: ModProject, label: string) {
  const before = structuredClone(p);
  const generated = generateMod(p);
  expect(validateProject(p).some(i => i.severity === 'error' && i.page === 'page:media'
    && i.message.includes(label) && i.message.includes('Supporting file'))).toBe(true);
  expect(generated.files.some(f => f.path.endsWith('MediaAndMaps.sql'))).toBe(false);
  expect(() => buildMod(p, () => Buffer.alloc(0))).toThrow(/Supporting file/);
  expect(p).toEqual(before);
}

function result(p: ModProject, query: string) {
  expect(validateProject(p).filter(i => i.severity === 'error')).toEqual([]);
  const db = realDb(/^(Units|Buildings|Leaders|ArtDefine_.*)$/);
  try {
    for (const f of generateMod(p).files) if (f.updateDatabase && f.path.endsWith('.sql')) db.exec(f.content);
    return db.prepare(query).get();
  } finally {
    db.close();
  }
}

it('finds the building model on a separate change to the same row and allows either resolution', () => {
  const target = newTweak('Granary cost');
  target.area = 'building';
  target.row = { existing: 'BUILDING_GRANARY' };
  target.columns = { Cost: 90 };
  const p = media(target, 'building');
  const look = newTweak('Granary appearance');
  look.area = 'building';
  look.row = target.row;
  look.columns = { ArtDefineTag: 'MONUMENT' };
  p.components.push(look);
  conflict(p, look.name);
  const query = "SELECT ArtDefineTag FROM Buildings WHERE Type='BUILDING_GRANARY'";
  p.pack!.files[0]!.purpose = 'support';
  expect(result(p, query)).toEqual({ ArtDefineTag: 'MONUMENT' });
  p.pack!.files[0]!.purpose = 'building';
  look.columns = {};
  expect(result(p, query)).toEqual({ ArtDefineTag: 'CUSTOM' });
});

it('counts a linked scene as a change to Washington in both preview and export', () => {
  const lead = newTweak('Washington');
  lead.area = 'leader';
  lead.row = { existing: 'LEADER_WASHINGTON' };
  const p = media(lead, 'scene');
  const analysis = analyzeProject(p);
  const built = buildMod(p, () => Buffer.from('<LeaderScene FallbackImage="Jane.dds"/>'));
  for (const output of [analysis.generated, built]) {
    expect(output.warnings.some(w => w.message.includes('does nothing yet'))).toBe(false);
    const entry = output.explain.find(e => e.componentId === lead.id)!;
    expect(entry.details.join(' ')).toContain('Custom.xml');
    expect(entry.details.join(' ')).not.toContain('No changes to');
    expect(entry.technical?.join(' ')).toContain('SQL/MediaAndMaps.sql');
    expect(output.files.find(f => f.path === 'SQL/MediaAndMaps.sql')?.content)
      .toContain("UPDATE Leaders SET ArtDefineTag='Custom.xml' WHERE Type='LEADER_WASHINGTON'");
  }
  expect(() => buildMod(p, () => Buffer.from('<GameData><Buildings/></GameData>'))).toThrow(/LeaderScene/);
  p.pack!.files[0]!.purpose = 'support';
  expect(analyzeProject(p).allIssues.some(i => i.message.includes('does nothing yet'))).toBe(true);
});

it('blocks a known non-scene XML after reopening and leaves the leader unchanged', () => {
  const lead = newTweak('Washington');
  lead.area = 'leader';
  lead.row = { existing: 'LEADER_WASHINGTON' };
  const p = media(lead, 'scene');
  p.pack!.files[0]!.hasLeaderScene = false;
  const reopened = loadProject(JSON.parse(JSON.stringify(p)));
  const analysis = analyzeProject(reopened);
  expect(analysis.validationIssues).toContainEqual(expect.objectContaining({
    severity: 'error', page: 'page:media', message: expect.stringMatching(/Custom.xml.*LeaderScene/),
  }));
  expect(analysis.generated.files.some(f => f.content.includes('UPDATE Leaders SET ArtDefineTag'))).toBe(false);
  expect(() => buildMod(reopened, () => Buffer.alloc(0))).toThrow(/LeaderScene/);
});

it('keeps a leader picture until the user resolves the scene choice', () => {
  const lead = newTweak('Alexander');
  lead.area = 'leader';
  lead.row = { existing: 'LEADER_ALEXANDER' };
  lead.assets = { scene: 'pic' };
  const p = media(lead, 'scene');
  p.assets.push({ id: 'pic', fileName: 'pic.png', originalName: 'pic.png', width: 1600, height: 900 });
  conflict(p, 'Leader picture');
  lead.assets = {};
  expect(result(p, "SELECT ArtDefineTag FROM Leaders WHERE Type='LEADER_ALEXANDER'")).toEqual({ ArtDefineTag: 'Custom.xml' });
});

it('writes a new leader scene once in XML and respects explicit scene choices', () => {
  const civ = newCivilization('Islanders');
  const p = media(civ, 'scene');
  civ.ext.borrowArtFromCiv = 'CIVILIZATION_GREECE';
  civ.ext.leader.assets.scene = 'pic';
  conflict(p, 'Leader picture');
  delete civ.ext.leader.assets.scene;
  civ.ext.borrowSceneFromLeader = 'LEADER_WASHINGTON';
  conflict(p, 'Use a different leader scene');
  civ.ext.borrowSceneFromLeader = 'LEADER_ALEXANDER';
  const files = generateMod(p).files;
  expect(files.find(f => f.path.startsWith('XML/Civ_'))?.content).toContain('Custom.xml');
  expect(files.some(f => f.content.includes('UPDATE Leaders SET ArtDefineTag'))).toBe(false);
});

it('protects new items as well as changes', () => {
  const b = newBuilding('Market hall');
  b.columns.ArtDefineTag = 'MONUMENT';
  conflict(media(b, 'building'), 'Looks like');
  const u = newUnit('Guards');
  u.columns.UnitArtInfo = 'ART_DEF_UNIT__WARRIOR';
  conflict(media(u, 'model'), '3D model');
});

it('rejects incompatible unit settings and keeps a compatible explicit No under the item’s control', () => {
  const unit = newTweak('Warrior');
  unit.area = 'unit';
  unit.row = { existing: 'UNIT_WARRIOR' };
  const p = media(unit, 'model');
  for (const column of ['UnitArtInfoEraVariation', 'UnitArtInfoCulturalVariation']) {
    unit.columns = { [column]: 1 };
    conflict(p, 'Model changes');
  }
  unit.columns = { UnitArtInfoEraVariation: 0 };
  expect(generateMod(p).pack?.text[0]?.content).not.toContain('UnitArtInfoEraVariation');
  expect(result(p, "SELECT UnitArtInfo, UnitArtInfoEraVariation, UnitArtInfoCulturalVariation FROM Units WHERE Type='UNIT_WARRIOR'"))
    .toEqual({ UnitArtInfo: modelTag(modMark(p.properties.guid), 'UNIT_WARRIOR'), UnitArtInfoEraVariation: 0, UnitArtInfoCulturalVariation: 0 });
});
