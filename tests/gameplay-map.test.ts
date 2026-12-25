import { expect, it } from 'vitest';
import { buildMod } from '../src/core/build';
import { FIXTURE_PROJECTS } from './support/fixtureProjects';
import { newCivilization } from '../src/core/factory';
import { newRule } from '../src/core/gameplay';
import { inspectModinfo } from '../src/core/inspect';
import { newMapPack } from '../src/core/mapPacks';

it('keeps map registration distinct from two civilization contexts and survives a display rename', () => {
  const p = FIXTURE_PROJECTS.find(x => x.slug === 'river-assembly')!.build();
  const other = newCivilization('North Shore');
  other.lists = { Civilization_CityNames: { added: [{ CityName: 'Hilltop' }] } };
  other.ext.gameplayRules = [newRule('contact')];
  p.components.push(other);
  p.pack = { files: [{ purpose: 'map', map: newMapPack('Isles.lua'), name: 'Isles.lua', sourceAssetId: 'map', target: '' }] };
  p.assets = [{ id: 'map', fileName: 'map.pack', originalName: 'Isles.lua', width: 0, height: 0 }];
  const output = () => buildMod(p, () => Buffer.from('function GetMapScriptInfo() return {} end'), { includeArt: false });
  const built = output();
  const info = inspectModinfo(String(built.files.find(f => f.path === built.modinfoFileName)!.content));
  expect(info.entryPoints.map(e => e.type)).toEqual(['MapScript', 'InGameUIAddin', 'InGameUIAddin']);
  const scripts = built.files.filter(f => f.path.startsWith('Lua/'));
  expect(new Set(scripts.map(f => f.path)).size).toBe(2);
  expect(scripts.filter(f => String(f.content).includes('OpenSaveData'))).toHaveLength(1);
  p.components[2]!.name = 'Assembly House';
  expect(output().files.filter(f => f.path.startsWith('Lua/'))).toEqual(scripts);
});
