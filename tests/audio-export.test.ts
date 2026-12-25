import { createHash } from 'node:crypto';
import { mkdir, mkdtemp, rm, truncate, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { tmpdir } from 'node:os';
import { describe, expect, it } from 'vitest';
import { audioPlaces } from '../src/core/art/audio';
import { encodeClip } from '../src/core/art/soundEdit';
import { MAX_WAV_BYTES } from '../src/core/art/wav';
import { runExport } from '../src/main/exportRun';
import { buildMod } from '../src/core/build';
import { newBuilding, newCivilization, newGreatWork, newProject } from '../src/core/factory';
import { generateMod } from '../src/core/generate';
import { strayParts } from '../src/core/schema/areas';
import { ARTIFACT, MUSIC, PAINTING } from '../src/core/schema/greatWorks';
import { assetIdsOf, isNew } from '../src/core/types';
import { validateProject } from '../src/core/validate';
import { namesEdit } from './support/lists';
import { ownFileName } from '../src/core/ids';
import type { PackFile } from '../src/core/packFiles';

const clip = Buffer.from(encodeClip([new Float32Array([0.5, -0.5])], { start: 0, end: 2, fadeIn: 0, fadeOut: 0, normalize: false }));

function example() {
  const project = newProject('Test recordings', 'A');
  project.properties.typePrefix = 'MY';
  const civ = newCivilization('Atlantis');
  civ.lists = { ...civ.lists, Civilization_CityNames: namesEdit('CityName', ['Poseidonis']) };
  civ.ext.leader.name = 'Poseidon';
  const wonder = newBuilding('Sun altar');
  wonder.row = { new: 'BUILDING_COLOSSUS' };
  wonder.ext.availability = { mode: 'wonder' };
  const work = newGreatWork('The Waves');
  work.columns.GreatWorkClassType = MUSIC;
  for (const c of [civ, wonder, work]) {
    project.components.push(c);
    for (const { place } of audioPlaces(c.area)) {
      c.assets[place] = place;
      project.assets.push({ id: place, fileName: place + '.wav', originalName: 'Music & more.ogg', width: 0, height: 0, duration: 2 / 44100 });
    }
  }
  return { project, civ, wonder, work };
}

describe('recordings', () => {
  // Music carries the mod's mark in its name (packPlan.ts), so only a sound named by a model can meet a recording's AS2D_ name.
  it('blocks a model’s sound that has the narration’s name in the game, even with distinct file paths', () => {
    const { project } = example();
    project.properties.typePrefix = '5CAM';
    const name = 'Hello.wav';
    const file: PackFile = { purpose: 'unitSound', name, sourceAssetId: 'song', target: '', tag: 'AS2D_5CAM_DOM_CIVILIZATION_5CAM_ATLANTIS' };
    project.assets.push({ id: 'song', fileName: 'song.pack', originalName: name, width: 0, height: 0 });
    project.pack = { files: [file] };
    const preview = generateMod(project);
    for (const issues of [validateProject(project), validateProject(project, preview)]) {
      expect(issues).toContainEqual(expect.objectContaining({
        severity: 'error', page: 'page:media', message: expect.stringMatching(/Hello\.wav.*Dawn of Man narration.*Atlantis/),
      }));
    }
    expect(() => buildMod(project, () => clip)).toThrow(name);

    Object.assign(file, { purpose: 'music', name: 'Tide.wav', target: 'ERA_ANCIENT' });
    expect(validateProject(project).filter(i => i.severity === 'error')).toEqual([]);
    const built = buildMod(project, () => clip);
    expect(built.files.find(f => f.path === 'SQL/MediaAndMaps.sql')?.content).toContain(`'AS2D_${ownFileName(project.properties.guid, 'TIDE')}'`);
    expect(built.files.find(f => f.path === 'XML/Audio.xml')?.content).toContain('<ScriptID>AS2D_5CAM_DOM_CIVILIZATION_5CAM_ATLANTIS</ScriptID>');
  });

  it('matches game script names, registers the files before their items and shows them in the preview', () => {
    const { project, civ, work } = example();
    expect(strayParts(civ).assets).toEqual([]);
    // Its leader's background sound in diplomacy.
    expect(assetIdsOf(civ)).toEqual(['narration', 'peaceMusic', 'warMusic', 'leaderAmbience']);
    const mod = generateMod(project);
    expect(mod.audioJobs).toHaveLength(6);
    expect(mod.files[0]).toMatchObject({ path: 'XML/Audio.xml', updateDatabase: true });
    const xml = mod.files[0]!.content;
    expect(xml).toContain('<ScriptID>AS2D_LEADER_MUSIC_MY_POSEIDON_PEACE</ScriptID>');
    expect(xml).toContain('<ScriptID>AS2D_LEADER_MUSIC_MY_POSEIDON_WAR</ScriptID>');
    expect(xml).toContain('<LoadType>Streamed</LoadType>');
    expect(xml).toContain('<SoundType>GAME_SPEECH</SoundType>');
    expect(xml).toContain('<SoundType>GAME_MUSIC_STINGS</SoundType>');
    expect(xml).not.toContain('Music & more');
    for (const job of mod.audioJobs) {
      expect(xml).toContain(`<FileName>${job.path.slice(6, -4)}</FileName>`);
      expect(xml.split(`<SoundID>${job.script.replace(/^AS2D_/, 'SND_')}</SoundID>`)).toHaveLength(3);
      const item = mod.explain.find((e) => e.componentId === job.componentId)!;
      expect(item.details.join(' ')).toContain(job.label);
      expect(item.technical?.join(' ')).toContain(job.path);
    }
    expect(mod.explain.find((e) => e.componentId === work.id)!.details.join(' ')).not.toContain('Silent');
    const items = mod.files.slice(1).map((f) => f.content).join('\n');
    expect(items).toContain('<DawnOfManAudio>AS2D_5CAM_DOM_CIVILIZATION_MY_ATLANTIS</DawnOfManAudio>');
    expect(items).toContain('AS2D_5CAM_WONDER_BUILDING_MY_SUN_ALTAR');
    expect(items).toContain('<Audio>AS2D_5CAM_WORK_');
  });

  it('ships checked bytes, hashes, VFS flags and one reload, even during a quick build', () => {
    const { project } = example();
    expect(validateProject(project).filter((issue) => issue.severity === 'error')).toEqual([]);
    const built = buildMod(project, () => clip, { includeArt: false });
    const info = built.files.find((f) => f.path === built.modinfoFileName)!.content as string;
    expect(info).toContain('<ReloadAudioSystem>1</ReloadAudioSystem>');
    expect(info).toContain('<UpdateDatabase>XML/Audio.xml</UpdateDatabase>');
    const files = built.files.filter((f) => f.path.endsWith('.wav'));
    expect(files).toHaveLength(6);
    expect(built.manifest.methodsUsed.find((m) => m.id === 'audio.recordings')?.rows).toBe(6);
    expect(built.manifest.files.filter((f) => f.format === 'audio')).toHaveLength(6);
    const hash = createHash('md5').update(clip).digest('hex').toUpperCase();
    for (const file of files) {
      expect(file.content).toEqual(clip);
      expect(info).toContain(`<File md5="${hash}" import="1">${file.path}</File>`);
      expect(file.updateDatabase).toBe(false);
    }
    expect(() => buildMod(project, () => clip.subarray(0, 20))).toThrow(/Dawn of Man narration.* cannot go into the mod/);
  });

  it('refuses an oversized replacement on disk before trying to decode it', async () => {
    const { project, civ } = example();
    project.components = [civ];
    civ.assets = { narration: 'narration' };
    const dir = await mkdtemp(join(tmpdir(), '5cam-sound-'));
    try {
      await mkdir(join(dir, 'assets'));
      const path = join(dir, 'assets', 'narration.wav');
      await writeFile(path, clip);
      await truncate(path, MAX_WAV_BYTES + 1);
      const deps = { session: { wrote: () => undefined }, remembered: () => dir, pick: async () => null, remember: () => undefined };
      await expect(runExport(deps, dir, project, 'no-art-test')).rejects.toThrow(/is too large \(100 MB\)\..* It is used by “.+”\./);
    } finally {
      await rm(dir, { recursive: true, force: true });
    }
  });

  it('blocks missing and mismatched recordings and changed item kinds', () => {
    const { project, civ, wonder, work } = example();
    civ.assets.narration = 'gone';
    project.assets.find((a) => a.id === 'peaceMusic')!.fileName = 'picture.png';
    wonder.ext.availability = { mode: 'everyone' };
    work.columns.GreatWorkClassType = ARTIFACT;
    const fields = validateProject(project).filter((issue) => issue.severity === 'error').map((issue) => issue.field);
    expect(fields).toEqual(expect.arrayContaining(['assets.narration', 'assets.peaceMusic', 'assets.wonderAudio', 'assets.workAudio']));
  });

  it('restores the painting default and suppresses audio registration once all recordings are removed', () => {
    const { project, work } = example();
    work.columns.GreatWorkClassType = PAINTING;
    for (const c of project.components) c.assets = {};
    const mod = generateMod(project);
    expect(mod.files.some((file) => file.content.includes('<Audio>AS2D_GREAT_ARTIST_ARTWORK</Audio>'))).toBe(true);
    expect(mod.files.some((file) => file.path === 'XML/Audio.xml')).toBe(false);
    project.components = project.components.slice(0, 1);
    // A leader's theme, the game's own, needs the sounds read again too (civilization-music.test.ts).
    for (const c of project.components) if (isNew(c, 'civilization')) c.ext.leaderMusic = 'NONE';
    const built = buildMod(project, () => { throw new Error('Should not read a file'); }, { includeArt: false });
    expect(built.files.find((file) => file.path === built.modinfoFileName)!.content).toContain('<ReloadAudioSystem>0</ReloadAudioSystem>');
  });
});
