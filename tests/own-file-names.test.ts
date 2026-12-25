/**
 * Every file the game finds by its bare name carries something only this mod has (ids.ts `ownFileName`): all active mods
 * share those names, and one person's mods may share an identifier prefix and an item's name.
 */
import { describe, expect, it } from 'vitest';
import { newBuilding, newCivilization, newGreatWork, newUnit } from '../src/core/factory';
import { generateMod } from '../src/core/generate';
import { ownFileName } from '../src/core/ids';
import { modelTag } from '../src/core/modelArt';
import type { ModProject } from '../src/core/types';
import { everyChangeAreaProject, everyKindProject, soundAndMapsProject } from './support/coverageProjects';
import { markedProject } from './support/ownFiles';

const OTHER = 'EF56AB78-0000-4000-8000-000000000000';

/** Every file of a mod the game takes into its own files, or runs as a script, by bare name. */
function shared(p: ModProject): string[] {
  const g = generateMod(p);
  const own = new Set(['model', 'building', 'scene', 'support']);
  return [
    ...g.files.filter((f) => f.importIntoVFS || f.gameplay).map((f) => f.path),
    ...g.iconJobs.flatMap((j) => j.sizes.map((s) => `Art/${j.fileBase}_${s}.dds`)),
    ...g.imageJobs.map((j) => `Art/${j.fileName}`),
    ...g.audioJobs.map((j) => j.path),
    ...(g.pack?.jobs ?? []).filter((j) => !own.has(j.file.purpose)).map((j) => j.path),
  ].map((path) => path.split('/').pop()!);
}

/** A civilization with every picture and recording, its unit, wonder and Great Work, and icons left out. */
function fullProject(): ModProject {
  const p = markedProject('Full', 'A', { typePrefix: 'NP' });
  const civ = newCivilization('Atlantis');
  civ.assets = { icon: 'a', alphaIcon: 'a', map: 'a', dawnOfMan: 'a', narration: 'r', peaceMusic: 'r', leaderAmbience: 'r' };
  civ.ext.leader.assets = { icon: 'a', scene: 'a' };
  const unit = newUnit('Rider');
  unit.assets = { icon: 'a', flag: 'a', selectSound: 'r' };
  const wonder = newBuilding('Altar');
  wonder.ext.availability = { mode: 'wonder' };
  wonder.assets = { icon: 'a', wonderSplash: 'a', wonderAudio: 'r' };
  const work = newGreatWork('Dusk');
  work.assets = { painting: 'a' };
  p.assets.push({ id: 'a', fileName: 'a.png', originalName: 'a.png', width: 400, height: 400 });
  p.components.push(civ, unit, wonder, work);
  return p;
}

describe('files the game finds by name', () => {
  it.each([
    ['a civilization with every picture', fullProject],
    ['every kind of new item', everyKindProject],
    ['every kind of change', everyChangeAreaProject],
    ['sounds, maps and font icons', soundAndMapsProject],
  ] as const)('%s: none is shared with another mod of the same prefix and names, and every export names them the same', (_, make) => {
    const p = make();
    p.properties.typePrefix = 'NP';
    const first = shared(p);
    expect(first.length).toBeGreaterThan(3);
    expect(first.filter((name) => !name.startsWith('FC_AB12CD34_'))).toEqual([]);
    expect(shared(p)).toEqual(first);
    p.properties.guid = OTHER;
    const second = new Set(shared(p));
    expect(first.filter((name) => second.has(name))).toEqual([]);
  });

  it('two mods of one prefix that change the same game item share no sound, music, font icon or model name', () => {
    const names = (guid: string) => {
      const p = soundAndMapsProject();
      p.properties.typePrefix = 'NP';
      p.properties.guid = guid;
      const files = generateMod(p).files.map((f) => f.content).join('\n');
      return new Set([...files.matchAll(/\b(?:AS2D_5CAM_AMBIENCE|ASSS_5CAM|ICON|ICON_FONT_TEXTURE|MAP_5CAM)_[A-Z0-9]*(?:AB12CD34|EF56AB78)\w*/g)].map((m) => m[0]));
    };
    const [a, b] = [names('AB12CD34-0000-4000-8000-000000000000'), names(OTHER)];
    expect(a.size).toBeGreaterThan(2);
    expect([...a].filter((n) => b.has(n))).toEqual([]);
    expect(modelTag('AB12CD34', 'UNIT_WARRIOR')).toBe('ART_DEF_AB12CD34_UNIT_WARRIOR');
  });

  it('a very long name is cut, and two long names stay apart', () => {
    const [a, b] = ['One', 'Two'].map((end) => ownFileName(OTHER, `Unit${'Longer_'.repeat(30)}${end}`));
    expect(a!.length).toBeLessThanOrEqual(92);
    expect(a).not.toBe(b);
    expect(a).toMatch(/^FC_EF56AB78_UnitLonger_[A-Za-z0-9_]+$/);
  });
});
