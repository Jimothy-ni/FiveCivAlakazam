/**
 * What an export, a save and an import meet in a person's folders besides what 5CAM put there: a file where the mod's
 * folder goes, a folder where its zip goes, an earlier export that cannot be put back, a picture that is no file or may not
 * be read, copies of the project too large or too strange to read. Each is asked about or said, and nothing is lost for it.
 */
import { afterEach, describe, expect, it, vi } from 'vitest';
import { chmodSync, existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, symlinkSync, truncateSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { newBuilding, newProject } from '../src/core/factory';
import type { ModProject } from '../src/core/types';
import { MAX_WAV_BYTES } from '../src/core/art/wav';
import { zipArchive } from '../src/core/vendor/modules/zip';
import { fakeBuildResult } from './support/fakeBuild';
import { png } from './support/media';

/** Which renames fail, by where from and where to. */
const held = vi.hoisted(() => ({ fails: (() => false) as (from: string, to: string) => boolean }));
vi.mock('node:fs/promises', async (original) => {
  const real = await original<typeof import('node:fs/promises')>();
  const rename: typeof real.rename = async (from, to) => {
    if (held.fails(String(from), String(to))) throw Object.assign(new Error('ENOSPC: no space left on device'), { code: 'ENOSPC', path: String(from), dest: String(to) });
    return real.rename(from, to);
  };
  return { ...real, rename };
});

const { ExportConflictError, writeModToDisk } = await import('../src/core/write');
const { readExportAsset } = await import('../src/main/exportBuild');
const { createProjectFiles, PROJECT_FILE, removeUnreferencedAssets } = await import('../src/main/projectFiles');
const { saveMedia } = await import('../src/main/saveMedia');

const made: string[] = [];
afterEach(() => {
  held.fails = () => false;
  for (const d of made.splice(0)) rmSync(d, { recursive: true, force: true });
});
const temp = () => {
  const d = mkdtempSync(join(tmpdir(), '5cam-way-'));
  made.push(d);
  return d;
};
/** Whether this account is refused a file without permissions (the system's own is not, nor is Windows). */
const REFUSED = process.platform !== 'win32' && process.getuid?.() !== 0;

const FOLDER = 'My Mod (v 1)';
const zipOf = (body: string) => zipArchive(fakeBuildResult(FOLDER, body).files, FOLDER);
const write = (dir: string, body: string) => writeModToDisk(fakeBuildResult(FOLDER, body), dir, { zip: zipOf(body) });

describe('where the mod goes', () => {
  it('a file of the name of the mod’s folder is asked about, and stays', async () => {
    const dir = temp();
    writeFileSync(join(dir, FOLDER), 'mine');
    const err = await write(dir, 'new').then(() => null, (e: unknown) => e);
    expect(err).toBeInstanceOf(ExportConflictError);
    expect((err as InstanceType<typeof ExportConflictError>).conflict.items).toEqual([{ kind: 'foreign', path: join(dir, FOLDER), is: 'file' }]);
    expect(readdirSync(dir)).toEqual([FOLDER]);
    expect(readFileSync(join(dir, FOLDER), 'utf8')).toBe('mine');
  });

  it('so is a folder of the name of the zip', async () => {
    const dir = temp();
    mkdirSync(join(dir, `${FOLDER}.zip`));
    const err = await write(dir, 'new').then(() => null, (e: unknown) => e);
    expect((err as InstanceType<typeof ExportConflictError>).conflict.items).toEqual([{ kind: 'foreign', path: join(dir, `${FOLDER}.zip`), is: 'folder' }]);
    expect(readdirSync(dir)).toEqual([`${FOLDER}.zip`]);
  });

  it('when the zip cannot be put in place, the export before is back, and the error is about the zip', async () => {
    const dir = temp();
    await write(dir, 'old');
    held.fails = (from, to) => to.endsWith('.zip') && from.includes('.5cam-tmp');
    await expect(write(dir, 'new')).rejects.toThrow(/^The zip could not be written to “[^”]+\.zip”, because the disk is full/);
    expect(readdirSync(dir).sort()).toEqual([FOLDER, `${FOLDER}.zip`]);
    expect(readFileSync(join(dir, FOLDER, 'SQL/A.sql'), 'utf8')).toBe('old');
    expect(Buffer.from(zipOf('old')).equals(readFileSync(join(dir, `${FOLDER}.zip`)))).toBe(true);
  });

  it('when the export before cannot be put back either, it is said where it is kept', async () => {
    const dir = temp();
    await write(dir, 'old');
    held.fails = (_, to) => to === join(dir, FOLDER) || to === join(dir, `${FOLDER}.zip`);
    const { message } = (await write(dir, 'new').then(() => null, (e: unknown) => e)) as Error;
    const [, kept] = /The previous export could not be put back in place; it is kept as “([^”]+)”/.exec(message)!;
    expect(readFileSync(join(kept!, 'SQL/A.sql'), 'utf8')).toBe('old');
  });
});

describe('a picture or recording at export', () => {
  const project = (): ModProject => ({
    ...newProject('P', 'me'),
    components: [{ ...newBuilding('Hall'), assets: { icon: 'pic' } }],
    assets: [{ id: 'pic', fileName: 'pic.png', originalName: 'hall.png', width: 1, height: 1 }],
  });
  const folder = () => {
    const dir = temp();
    mkdirSync(join(dir, 'assets'));
    return dir;
  };

  it('that the project has no record of any more: says which item uses it', () => {
    expect(() => readExportAsset(folder(), { ...project(), assets: [] }, 'pic')).toThrow(/is not in the project any more, so nothing was exported\..*Hall/);
  });
  it('that is a folder: says so by the name it was imported under', () => {
    const dir = folder();
    mkdirSync(join(dir, 'assets', 'pic.png'));
    expect(() => readExportAsset(dir, project(), 'pic')).toThrow(/^“hall\.png” cannot be used: pic\.png .* is not an ordinary file/);
  });
  it.skipIf(!REFUSED)('that may not be read: says so, and nothing about a missing file', () => {
    const dir = folder();
    writeFileSync(join(dir, 'assets', 'pic.png'), png(1, 1));
    chmodSync(join(dir, 'assets', 'pic.png'), 0);
    expect(() => readExportAsset(dir, project(), 'pic')).toThrow(/^“hall\.png” in the project’s assets folder could not be read/);
  });
});

describe('the clean-up of unused pictures', () => {
  const now: ModProject = { ...newProject('P', 'me'), assets: [{ id: 'old', fileName: 'old.png', originalName: 'old.png', width: 1, height: 1 }] };
  const folder = async () => {
    const dir = join(temp(), 'project');
    await createProjectFiles(dir, now);
    mkdirSync(join(dir, 'assets'), { recursive: true });
    writeFileSync(join(dir, 'assets', 'old.png'), 'x');
    return dir;
  };

  it('deletes nothing while a copy of the project is too large to read', async () => {
    const dir = await folder();
    const copy = join(dir, 'my copy.json');
    writeFileSync(copy, `{${' '.repeat(2000)}`);
    truncateSync(copy, 64 * 1024 * 1024 + 1);
    expect(await removeUnreferencedAssets(dir, now)).toEqual([]);
  });
  it.skipIf(!REFUSED)('nor while a file or folder in it may not be read', async () => {
    for (const make of [(p: string) => { writeFileSync(p, '{}'); chmodSync(p, 0); }, (p: string) => { mkdirSync(p); chmodSync(p, 0); }]) {
      const dir = await folder();
      make(join(dir, 'closed'));
      try {
        expect(await removeUnreferencedAssets(dir, now)).toEqual([]);
      } finally {
        chmodSync(join(dir, 'closed'), 0o700);
      }
    }
  });
  it.skipIf(process.platform === 'win32')('a link to nothing is no copy, and does not stop it', async () => {
    const dir = await folder();
    symlinkSync(join(dir, 'gone.json'), join(dir, 'link.json'));
    expect(await removeUnreferencedAssets(dir, now)).toEqual(['old.png']);
    expect(existsSync(join(dir, PROJECT_FILE))).toBe(true);
  });
});

describe('a recording or picture made in the app', () => {
  it('over the limit is refused with both sizes, and one of no known kind too', async () => {
    const dir = temp();
    mkdirSync(join(dir, 'assets'));
    await expect(saveMedia(dir, 'long.wav', new Uint8Array(MAX_WAV_BYTES + 1), 'wav', new Set())).rejects.toThrow(`Use one up to ${MAX_WAV_BYTES / 1024 / 1024} MB`);
    await expect(saveMedia(dir, 'a.exe', new Uint8Array(1), 'exe' as never, new Set())).rejects.toThrow('Choose a picture or recording.');
    expect(readdirSync(join(dir, 'assets'))).toEqual([]);
  });
});
