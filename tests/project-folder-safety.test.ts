/**
 * What lies in the project's folder besides what 5CAM expects: a copy of the project file the person made (its pictures
 * stay), scratch files of saves that were cut off, a project file that is a link, and things that are no files at all.
 */

import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import * as fsp from 'node:fs/promises';
import { lstat, mkdir, mkdtemp, readdir, readFile, readlink, rename, rm, symlink, utimes, writeFile } from 'node:fs/promises';
import { execFileSync } from 'node:child_process';
import { existsSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { newProject, newUnit } from '../src/core/factory';
import type { ModProject } from '../src/core/types';
import { clearSaveScratch, createProjectFiles, fillMapInfo, PROJECT_FILE, readProjectAt, removeUnreferencedAssets, writeProjectFileAtomic } from '../src/main/projectFiles';
import { SettingsStore } from '../src/main/settingsStore';

vi.mock('node:fs/promises', async (importOriginal) => {
  const real = await importOriginal<typeof import('node:fs/promises')>();
  return { ...real, rename: vi.fn(real.rename) };
});

const posix = process.platform !== 'win32';
let dir = '';
beforeEach(async () => {
  dir = await mkdtemp(join(tmpdir(), '5cam-folder-'));
});
afterEach(() => rm(dir, { recursive: true, force: true }));

const file = (name = PROJECT_FILE) => join(dir, name);
const picture = (name: string) => join(dir, 'assets', name);
/** A project whose one unit has the picture `id`, with the records of `ids`. */
function withPicture(id: string, ids: string[]): ModProject {
  const p = newProject('Snow', 'me');
  p.assets = ids.map((x) => ({ id: x, fileName: `${x}.png`, originalName: 'x.png', width: 1, height: 1 }));
  const unit = newUnit('Guard');
  unit.assets = { icon: id };
  p.components.push(unit);
  return p;
}
const OLD = withPicture('aaaaaaaa', ['aaaaaaaa']);
const NEW = withPicture('bbbbbbbb', ['aaaaaaaa', 'bbbbbbbb']);

describe('the clean-up of pictures nothing uses', () => {
  beforeEach(async () => {
    await createProjectFiles(dir, OLD);
    await writeFile(picture('aaaaaaaa.png'), 'a');
    await writeFile(picture('bbbbbbbb.png'), 'b');
  });
  /** Two saves with the new picture, each with its clean-up, as the app runs them. */
  async function twoSaves(stopped: string[] = [], discard?: (path: string) => Promise<void>) {
    const gone: string[] = [];
    for (let i = 0; i < 2; i++) {
      await writeProjectFileAtomic(dir, NEW);
      gone.push(...(await removeUnreferencedAssets(dir, NEW, new Set(), stopped, discard)));
    }
    return gone;
  }

  it('takes one no copy uses', async () => {
    expect(await twoSaves()).toEqual(['aaaaaaaa.png']);
  });

  it.each([
    ['beside it, under a name of their own', 'my copy.json', (t: string) => t],
    ['with no ending', 'before the change', (t: string) => t],
    ['as a text file', 'project (2).txt', (t: string) => t],
    ['in a folder of its own', 'old/project.5cam.json', (t: string) => t],
    ['in the assets folder', 'assets/copy.json', (t: string) => t],
    ['in UTF-16', 'copy.json', (t: string) => Buffer.from(`\ufeff${t}`, 'utf16le')],
    ['in an old encoding', 'copy.json', (t: string) => Buffer.from(t.replace('Snow', 'Glögg'), 'latin1')],
    ['on one line', 'copy.json', (t: string) => JSON.stringify(JSON.parse(t))],
  ])('leaves one a person’s copy of the project uses, %s', async (_what, name, as) => {
    await mkdir(join(dir, 'old'));
    await writeFile(file(name), as(await readFile(file(), 'utf8')));
    const stopped: string[] = [];
    expect(await twoSaves(stopped)).toEqual([]);
    expect(stopped).toEqual([]);
    expect(existsSync(picture('aaaaaaaa.png'))).toBe(true);
    // The copy deleted, the picture goes at the next save.
    await rm(file(name));
    expect(await twoSaves()).toEqual(['aaaaaaaa.png']);
  });

  it('a copy cut short stops it, and is named; a file that is no project does not', async () => {
    const text = await readFile(file(), 'utf8');
    await writeFile(file('notes.json'), '{ "shopping": [ "milk" ');
    await writeFile(file('list.json'), '{ "assets": 3 }');
    await writeFile(file('saved.txt'), text.slice(0, 300));
    const stopped: string[] = [];
    expect(await twoSaves(stopped)).toEqual([]);
    expect(new Set(stopped)).toEqual(new Set(['saved.txt']));
    await rm(file('saved.txt'));
    expect(await twoSaves()).toEqual(['aaaaaaaa.png']);
  });

  it.runIf(posix && process.getuid?.() !== 0)('a file that cannot be opened stops it: named when it is called like a copy, passed over in silence when not', async () => {
    for (const [name, named] of [['my project.5cam.json', true], ['letter.docx', false]] as const) {
      await writeFile(file(name), '{', { mode: 0 });
      const stopped: string[] = [];
      expect(await twoSaves(stopped)).toEqual([]);
      expect(new Set(stopped)).toEqual(new Set(named ? [name] : []));
      await rm(file(name));
    }
  });

  it('a copy changed since it was last looked at is read again', async () => {
    await writeFile(file('copy.json'), JSON.stringify(NEW));
    expect(await removeUnreferencedAssets(dir, OLD)).toEqual([]);
    await writeFile(file('copy.json'), JSON.stringify({ ...OLD, assets: NEW.assets }));
    expect(await twoSaves()).toEqual([]);
  });

  it('goes to the bin, and what the bin does not take stays', async () => {
    const binned: string[] = [];
    expect(await twoSaves([], async (path) => void binned.push(path))).toEqual(['aaaaaaaa.png']);
    expect(binned).toEqual([picture('aaaaaaaa.png')]);
    expect(await twoSaves([], () => Promise.reject(new Error('no bin on this disk')))).toEqual([]);
    expect(existsSync(picture('aaaaaaaa.png'))).toBe(true);
  });
});

describe('a save cut off by a power cut', () => {
  it('leaves scratch files that a later save clears, once they are old, and nothing else', async () => {
    await createProjectFiles(dir, OLD);
    const names = [`${PROJECT_FILE}.4242-0123abcd.tmp`, `${PROJECT_FILE}.bak.4242-0123abcd.tmp`];
    const theirs = [`${PROJECT_FILE}.mine.tmp`, 'notes.4242-0123abcd.tmp'];
    for (const n of [...names, ...theirs]) await writeFile(file(n), '{');
    expect(await clearSaveScratch(dir)).toEqual([]);
    const yesterday = new Date(Date.now() - 86_400_000);
    for (const n of [...names, ...theirs]) await utimes(file(n), yesterday, yesterday);
    expect((await clearSaveScratch(dir)).sort()).toEqual(names);
    expect((await readdir(dir)).sort()).toEqual(['assets', 'notes.4242-0123abcd.tmp', PROJECT_FILE, `${PROJECT_FILE}.mine.tmp`]);
  });

  it('the settings clear their own', async () => {
    const settings = file('settings.json');
    const left = `${settings}.77-0123abcd.tmp`;
    await writeFile(left, '{');
    const yesterday = new Date(Date.now() - 86_400_000);
    await utimes(left, yesterday, yesterday);
    new SettingsStore(settings, () => undefined).setLastExportDir('/mods');
    expect(existsSync(left)).toBe(false);
  });
});

describe.runIf(posix)('a project file that is a link', () => {
  let synced = '';
  beforeEach(async () => {
    synced = join(dir, 'synced');
    await createProjectFiles(dir, OLD);
    await mkdir(synced);
    await rename(file(), join(synced, 'snow.json'));
    await symlink('synced/snow.json', file());
  });
  const inSync = async () => (JSON.parse(await readFile(join(synced, 'snow.json'), 'utf8')) as ModProject).assets.length;

  it('stays a link, and the file it leads to gets the work, whole or not at all', async () => {
    await writeProjectFileAtomic(dir, NEW);
    expect((await lstat(file())).isSymbolicLink()).toBe(true);
    expect(await inSync()).toBe(2);
    expect(await readdir(synced)).toEqual(['snow.json']);
    // The swap fails: the file is as it was, and nothing is left beside it.
    vi.mocked(fsp.rename).mockImplementation(async (from, to) => {
      if (String(to) === join(synced, 'snow.json')) throw Object.assign(new Error('EIO: i/o error'), { code: 'EIO' });
      return (await vi.importActual<typeof import('node:fs/promises')>('node:fs/promises')).rename(from, to);
    });
    await expect(writeProjectFileAtomic(dir, OLD)).rejects.toThrow(/EIO/);
    vi.mocked(fsp.rename).mockReset();
    vi.mocked(fsp.rename).mockImplementation((await vi.importActual<typeof import('node:fs/promises')>('node:fs/promises')).rename);
    expect(await inSync()).toBe(2);
    expect(await readdir(synced)).toEqual(['snow.json']);
  });

  it('to a file that is gone is written where it leads; to a folder that is gone, the save says so and changes nothing', async () => {
    await rm(join(synced, 'snow.json'));
    await writeProjectFileAtomic(dir, NEW);
    expect(await inSync()).toBe(2);
    await rename(synced, join(dir, 'unplugged'));
    await expect(writeProjectFileAtomic(dir, OLD)).rejects.toThrow(/is a link to “.*snow\.json”, and the folder that is in is not there\. Put it back/);
    expect(await readlink(file())).toBe('synced/snow.json');
  });

  it('that leads to a damaged file: its bytes are kept here, and the next save goes through the link', async () => {
    await writeProjectFileAtomic(dir, NEW);
    await writeFile(join(synced, 'snow.json'), '{ cut');
    const read = await readProjectAt(file());
    expect(await readFile(read.recovery!.damagedCopy!, 'utf8')).toBe('{ cut');
    await writeProjectFileAtomic(dir, NEW, { expected: read.stamp });
    expect((await lstat(file())).isSymbolicLink()).toBe(true);
    expect(await inSync()).toBe(2);
  });

  it('settings that are a link are written through it too', async () => {
    await writeFile(join(synced, 'settings.json'), '{}');
    await symlink('synced/settings.json', file('settings.json'));
    new SettingsStore(file('settings.json'), () => undefined).setLastExportDir('/mods');
    expect((await lstat(file('settings.json'))).isSymbolicLink()).toBe(true);
    expect(await readFile(join(synced, 'settings.json'), 'utf8')).toContain('/mods');
  });
});

describe.runIf(posix)('a named pipe', () => {
  const pipe = (path: string) => execFileSync('mkfifo', [path]);

  it('in place of the project file is refused at once, in words', async () => {
    pipe(file());
    await expect(readProjectAt(file())).rejects.toThrow(/not an ordinary file, so 5CAM did not read it/);
  });

  it('in place of a script of the project does not hold up its opening', async () => {
    await createProjectFiles(dir, OLD);
    pipe(picture('studio-1.pack'));
    const p = newProject('Maps', 'me');
    p.assets.push({ id: 'studio-1', fileName: 'studio-1.pack', originalName: 'x.lua', width: 0, height: 0 });
    p.pack = { files: [{ sourceAssetId: 'studio-1', name: 'x.lua', purpose: 'support', target: '' }] };
    await fillMapInfo(dir, p);
    expect(p.pack.files[0]).not.toHaveProperty('mapInfo');
  });

  it('in place of the settings leaves them as when there are none', () => {
    pipe(file('settings.json'));
    expect(new SettingsStore(file('settings.json'), () => undefined).read()).toEqual({});
  });
});

it('settings with a text of 10 MB that is never closed are read, not thrown at', async () => {
  await writeFile(file('settings.json'), `{"lastExportDir":"/m","recentProjects":[{"dir":"${'a'.repeat(1e7)}`);
  expect(new SettingsStore(file('settings.json'), () => undefined).read()).toEqual({ lastExportDir: '/m' });
});
