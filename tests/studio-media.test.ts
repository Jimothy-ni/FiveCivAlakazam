import { expect, it } from 'vitest';
import { mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { PNG } from 'pngjs';
import { saveMedia } from '../src/main/saveMedia';
import { removeUnreferencedAssets } from '../src/main/projectFiles';
import { encodeClip } from '../src/core/art/soundEdit';
import { newCivilization, newProject } from '../src/core/factory';
import { loadProject } from '../src/core/migrate';

it('checks encoded media, round-trips references and never cleans up the user’s WAVs', async () => {
  const dir = await mkdtemp(join(tmpdir(), 'studio-'));
  const pending = new Set<string>();
  const png = PNG.sync.write(new PNG({ width: 2, height: 2 }));
  const wav = encodeClip([Float32Array.of(0.1, 0.3)], { start: 0, end: 2, fadeIn: 0, fadeOut: 0, normalize: false });
  try {
    await expect(saveMedia(dir, 'bad.wav', png, 'wav', pending)).rejects.toThrow();
    await expect(saveMedia(dir, 'bad.png', wav, 'png', pending)).rejects.toThrow();
    expect(pending.size).toBe(0);
    const icon = await saveMedia(dir, '../logo.png', png, 'png', pending);
    const sound = await saveMedia(dir, 'story.ogg', wav, 'wav', pending);
    expect(icon.width).toBe(2);
    expect(sound.duration).toBe(2 / 44100);
    const project = newProject('Test', 'A');
    const c = newCivilization('Island');
    c.assets = { icon: icon.id, narration: sound.id };
    project.assets.push(icon, sound);
    project.components.push(c);
    const reopened = loadProject(JSON.parse(JSON.stringify(project)));
    expect(reopened.components[0]?.assets).toEqual(c.assets);
    await writeFile(join(dir, 'assets', 'original.wav'), wav);
    expect(await removeUnreferencedAssets(dir, reopened)).toEqual([]);
    c.assets = {};
    expect(await removeUnreferencedAssets(dir, project, pending)).toEqual([]);
    expect((await removeUnreferencedAssets(dir, project)).sort()).toEqual([icon.fileName, sound.fileName].sort());
    expect(await readFile(join(dir, 'assets', 'original.wav'))).toEqual(Buffer.from(wav));
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
});

it('protects referenced supporting files and only removes abandoned studio imports', async () => {
  const dir = await mkdtemp(join(tmpdir(), 'supporting-'));
  const pending = new Set<string>();
  try {
    const project = newProject('File bundle', 'A');
    const asset = await saveMedia(dir, 'River.lua', Buffer.from('function GetMapScriptInfo() end'), 'pack', pending);
    project.assets.push(asset);
    project.pack = {files:[{name:'River.lua', purpose:'support', target:'', sourceAssetId:asset.id}]};
    await writeFile(join(dir, 'assets', 'original.pack'), 'my original');
    expect(await removeUnreferencedAssets(dir, loadProject(project))).toEqual([]);
    project.pack.files = [];
    expect(await removeUnreferencedAssets(dir, project)).toEqual([asset.fileName]);
    expect(await readFile(join(dir, 'assets', 'original.pack'), 'utf8')).toBe('my original');
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
});
