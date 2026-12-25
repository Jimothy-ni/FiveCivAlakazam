/**
 * What an export that fails, or is one of several of the same mod, leaves behind and says.
 *  - A disk that fills at any point leaves no second copy of the mod for good: the next export removes what is there,
 *    and never a folder that may be someone's own.
 *  - An export that fails after the user's own folder went to the bin says where it is; a failure that can be seen
 *    before that leaves the folder where it was.
 *  - A copied project folder keeps its mod id: its export asks before it replaces the first one's.
 *  - Another version of the mod in the same folder is named in the report.
 */

import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import * as fsp from 'node:fs/promises';
import { cp, mkdir, mkdtemp, readdir, readFile, rename, rm, writeFile } from 'node:fs/promises';
import { existsSync, readdirSync, statSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { basename, join, sep } from 'node:path';
import { ExportConflictError, writeModToDisk } from '../src/core/write';
import { newProject, newUnit } from '../src/core/factory';
import { runExport, type ExportConflictReport, type ExportDeps } from '../src/main/exportRun';
import { createProjectFiles } from '../src/main/projectFiles';
import { EXPORTS_LIMIT, SettingsStore } from '../src/main/settingsStore';
import { conflictQuestion, exportHintFor } from '../src/renderer/src/useProjectExport';
import type { ExportReport } from '../src/preload/api';
import type { ModProject } from '../src/core/types';
import { zipArchive } from '../src/core/vendor/modules/zip';
import { fakeBuildResult } from './support/fakeBuild';

vi.mock('node:fs/promises', async (importOriginal) => {
  const real = await importOriginal<typeof import('node:fs/promises')>();
  const writeFile = vi.fn(real.writeFile);
  const { openThrough } = await import('./support/powerCut');
  return { ...real, rename: vi.fn(real.rename), readFile: vi.fn(real.readFile), writeFile, open: openThrough(real, writeFile) };
});
const real = await vi.importActual<typeof import('node:fs/promises')>('node:fs/promises');

const FOLDER = 'My Mod (v 1)';
const MARK = '.5cam-staging';
let base = '';
beforeEach(async () => void (base = await mkdtemp(join(tmpdir(), '5cam-left-'))));
afterEach(async () => {
  vi.mocked(fsp.rename).mockImplementation(real.rename);
  vi.mocked(fsp.writeFile).mockImplementation(real.writeFile);
  vi.mocked(fsp.readFile).mockImplementation(real.readFile);
  await rm(base, { recursive: true, force: true });
});

const used = (dir: string): number => readdirSync(dir, { withFileTypes: true }).reduce((n, e) => n + (e.isDirectory() ? used(join(dir, e.name)) : statSync(join(dir, e.name)).size), 0);
/** A disk with room for `room` more bytes in `dir`: a write creates its file, takes what fits, then fails. */
function fullDisk(dir: string, room: number): void {
  const most = used(dir) + room;
  vi.mocked(fsp.writeFile).mockImplementation(async (path, data) => {
    const bytes = Buffer.from(data as string);
    await real.writeFile(path, '');
    const left = Math.max(0, most - used(dir));
    await real.writeFile(path, bytes.subarray(0, left));
    if (left < bytes.length) throw Object.assign(new Error('ENOSPC: no space left on device, write'), { code: 'ENOSPC' });
  });
}

describe('a full disk leaves nothing for good', () => {
  it('wherever it fills, the next export leaves only the mod and its zip', async () => {
    const result = fakeBuildResult(FOLDER, 'x'.repeat(400));
    const zip = zipArchive(result.files, FOLDER);
    const size = result.files.reduce((n, f) => n + (f.content as string).length, 0) + zip.length + 100;
    let failed = 0;
    for (let room = 0; room <= size; room += 40) {
      const dir = join(base, String(room));
      await writeModToDisk(result, dir, { zip });
      fullDisk(dir, room);
      await writeModToDisk(result, dir, { zip }).catch((e: { code?: string }) => {
        expect(e.code).toBe('ENOSPC');
        failed++;
      });
      // Nothing the game would list as the mod a second time, even before the next export.
      expect((await readdir(dir)).filter((n) => existsSync(join(dir, n, `${FOLDER}.modinfo`))), `room ${room}`).toEqual([FOLDER]);
      vi.mocked(fsp.writeFile).mockImplementation(real.writeFile);
      await writeModToDisk(result, dir, { zip });
      expect((await readdir(dir)).sort(), `room ${room}`).toEqual([FOLDER, `${FOLDER}.zip`]);
    }
    expect(failed).toBeGreaterThan(20);
  }, 300_000);

  it('a file that cannot be written while others still are leaves nothing behind either', async () => {
    const result = fakeBuildResult(FOLDER, 'new');
    vi.mocked(fsp.writeFile).mockImplementation(async (path, data) => {
      if (String(path).endsWith('A.sql')) throw Object.assign(new Error('ENOSPC: no space left on device, write'), { code: 'ENOSPC' });
      if (!String(path).endsWith(MARK)) await new Promise((r) => setTimeout(r, 60));
      await mkdir(join(String(path), '..'), { recursive: true });
      await real.writeFile(path, data as string);
    });
    await expect(writeModToDisk(result, base)).rejects.toThrow(/the disk is full/);
    await new Promise((r) => setTimeout(r, 150));
    expect(await readdir(base)).toEqual([]);
  });

  it('a zip a stopped export left is removed, and a previous one put back when nothing took its place', async () => {
    const result = fakeBuildResult(FOLDER, 'new');
    const zip = zipArchive(result.files, FOLDER);
    const old = zipArchive(fakeBuildResult(FOLDER, 'old').files, FOLDER);
    const theirs = zipArchive([{ path: 'notes.txt', content: 'mine' }], 'Notes');
    await writeModToDisk(result, base, { zip });
    await writeFile(join(base, `${FOLDER}.zip.5cam-tmp-00000001`), zip);
    await writeFile(join(base, `${FOLDER}.zip.5cam-tmp-00000002`), zip.slice(0, 100));
    await writeFile(join(base, `${FOLDER}.zip.5cam-bak-00000003`), old);
    // Not an export of this mod, whatever its name says.
    await writeFile(join(base, `${FOLDER}.zip.5cam-bak-00000004`), theirs);
    await writeModToDisk(result, base, { zip });
    expect((await readdir(base)).sort()).toEqual([FOLDER, `${FOLDER}.zip`, `${FOLDER}.zip.5cam-bak-00000004`]);
    // Stopped after the old zip was moved aside: an export into the folder alone puts it back.
    await rename(join(base, `${FOLDER}.zip`), join(base, `${FOLDER}.zip.5cam-bak-00000005`));
    await writeModToDisk(result, base);
    expect((await readFile(join(base, `${FOLDER}.zip`))).equals(Buffer.from(zip))).toBe(true);
  });

  it('stops when the folder in the way cannot be looked at just before it is replaced', async () => {
    const result = fakeBuildResult(FOLDER, 'x');
    await writeModToDisk(result, base);
    // While the new export is staged, a person adds a file, and one of the old files cannot be read.
    let staged = false;
    vi.mocked(fsp.writeFile).mockImplementation(async (path, data) => {
      await real.writeFile(path, data as string);
      if (staged) return;
      staged = true;
      await real.writeFile(join(base, FOLDER, 'mine.txt'), 'mine');
      vi.mocked(fsp.readFile).mockImplementation(((p: string, ...rest: never[]) =>
        String(p).startsWith(join(base, FOLDER) + sep) ? Promise.reject(Object.assign(new Error('held'), { code: 'EBUSY' })) : real.readFile(p, ...rest)) as never);
    });
    await expect(writeModToDisk(result, base)).rejects.toThrow(/locked or in use/);
    expect(existsSync(join(base, FOLDER, 'mine.txt'))).toBe(true);
    expect(await readdir(base)).toEqual([FOLDER]);
  });

  it.each(['before anything is written', 'once the new export is staged'])('names the zip when it is the zip that cannot be looked at, %s', async (when) => {
    const result = fakeBuildResult(FOLDER, 'x');
    const zip = zipArchive(result.files, FOLDER);
    await writeModToDisk(result, base, { zip });
    const zipPath = join(base, `${FOLDER}.zip`);
    const hold = () => vi.mocked(fsp.readFile).mockImplementation(((p: string, ...rest: never[]) =>
      String(p) === zipPath ? Promise.reject(Object.assign(new Error('EBUSY: held'), { code: 'EBUSY', path: zipPath })) : real.readFile(p, ...rest)) as never);
    if (when.startsWith('before')) hold();
    else vi.mocked(fsp.writeFile).mockImplementation(async (path, data) => {
      await real.writeFile(path, data as string);
      hold();
    });
    const failed = await writeModToDisk(fakeBuildResult(FOLDER, 'new'), base, { zip }).then(() => '', (e: Error) => e.message);
    expect(failed).toContain(`The zip “${zipPath}” is locked or in use.`);
    expect(failed).not.toMatch(/mod folder/);
    expect((await readdir(base)).sort()).toEqual([FOLDER, `${FOLDER}.zip`]);
    expect(await real.readFile(join(base, FOLDER, 'SQL/A.sql'), 'utf8')).toBe('x');
    expect(Buffer.from(zip).equals(await real.readFile(zipPath))).toBe(true);
  });

  it('a previous export set aside is removed on a disk too full for its mark', async () => {
    await writeModToDisk(fakeBuildResult(FOLDER, 'old'), base);
    // Full from the moment the new export is in place.
    vi.mocked(fsp.rename).mockImplementation(async (from, to) => {
      await real.rename(from, to);
      if (basename(String(to)) === FOLDER) fullDisk(base, 0);
    });
    await writeModToDisk(fakeBuildResult(FOLDER, 'new'), base);
    expect(await readdir(base)).toEqual([FOLDER]);
  });

  it('a leftover with its mark cut short goes when it is this project\'s export or empty, and stays when it holds anything else', async () => {
    const result = fakeBuildResult(FOLDER, 'one');
    await writeModToDisk(result, base);
    const left = (n: number) => join(base, `${FOLDER}.5cam-tmp-0000000${n}`);
    await cp(join(base, FOLDER), left(1), { recursive: true });
    await mkdir(left(2));
    await cp(join(base, FOLDER), left(3), { recursive: true });
    await writeFile(join(left(3), 'mine.txt'), 'mine');
    await mkdir(left(4));
    await writeFile(join(left(4), 'mine.txt'), 'mine');
    for (const n of [1, 2, 3, 4]) await writeFile(join(left(n), MARK), n === 1 ? 'a1b2' : '');
    await writeModToDisk(result, base);
    expect((await readdir(base)).sort()).toEqual([FOLDER, basename(left(3)), basename(left(4))]);
    expect((await readdir(left(3))).sort()).toContain('mine.txt');
  });
});

describe('what a cut-off export left, once the mod has another version or name', () => {
  const NOW = 'My Mod (v 2)';
  const old = (n: number, what: 'tmp' | 'bak', zip = '') => `${FOLDER}${zip}.5cam-${what}-0000000${n}`;
  const modOf = (content: string, folder = FOLDER) => fakeBuildResult(folder, content);

  it('is cleared, and the export it had moved aside is put back', async () => {
    const result = modOf('one');
    const zip = zipArchive(result.files, FOLDER);
    await writeModToDisk(result, base, { zip });
    // The power goes in the middle of the swap: the export aside, the new one staged, its zip half written.
    await cp(join(base, FOLDER), join(base, old(1, 'tmp')), { recursive: true });
    await rename(join(base, FOLDER), join(base, old(2, 'bak')));
    await rename(join(base, `${FOLDER}.zip`), join(base, old(3, 'bak', '.zip')));
    await writeFile(join(base, old(4, 'tmp', '.zip')), zip.slice(0, 200));
    await writeFile(join(base, old(5, 'tmp', '.zip')), '');
    await writeModToDisk(modOf('two', NOW), base);
    expect((await readdir(base)).sort()).toEqual([FOLDER, `${FOLDER}.zip`, NOW]);
    expect(await readFile(join(base, FOLDER, 'SQL/A.sql'), 'utf8')).toBe('one');
  });

  it('stays when it is not shown to be this mod’s, or holds something of the person’s', async () => {
    await writeModToDisk(modOf('one'), base);
    await rename(join(base, FOLDER), join(base, old(1, 'bak')));
    await writeFile(join(base, old(1, 'bak'), 'mine.txt'), 'mine');
    // Another mod's staging folder, and zips cut short that 5CAM did not write.
    await mkdir(join(base, old(2, 'tmp')));
    await writeFile(join(base, old(2, 'tmp'), MARK), 'another-mod');
    await writeFile(join(base, old(3, 'tmp', '.zip')), 'my own archive');
    const theirs = zipArchive([{ path: 'notes.txt', content: 'mine' }], 'Notes');
    await writeFile(join(base, old(4, 'tmp', '.zip')), theirs.slice(0, 60));
    await writeModToDisk(modOf('two', NOW), base);
    expect((await readdir(base)).sort()).toEqual([old(1, 'bak'), old(2, 'tmp'), old(3, 'tmp', '.zip'), old(4, 'tmp', '.zip'), NOW].sort());
  });

  it('is named in the report when it could not be cleared: the game lists it like any other version', async () => {
    const { mods, run } = app();
    const p = guards();
    await mkdir(mods);
    await run(join(base, 'p'), p);
    await rename(join(mods, FOLDER), join(mods, old(1, 'bak')));
    await writeFile(join(mods, old(1, 'bak'), 'mine.txt'), 'mine');
    expect(await run(join(base, 'p'), { ...p, properties: { ...p.properties, version: 2 } })).toMatchObject({ otherVersions: [old(1, 'bak')] });
  });

  it('two exports into one folder at the same moment do not take each other’s for a leftover', async () => {
    await Promise.all([writeModToDisk(modOf('one'), base), writeModToDisk(modOf('two', NOW), base)]);
    expect((await readdir(base)).sort()).toEqual([FOLDER, NOW]);
  });
});

describe('a failure after "Move to the bin and export"', () => {
  /** The user's own folder in the way, their agreement, and a bin. */
  async function agreed() {
    const mods = join(base, 'MODS');
    const bin = join(base, 'bin');
    await mkdir(join(mods, FOLDER), { recursive: true });
    await mkdir(bin);
    await writeFile(join(mods, FOLDER, 'mine.lua'), 'mine');
    const asked = await writeModToDisk(fakeBuildResult(FOLDER, 'new'), mods).catch((e: unknown) => e as ExportConflictError);
    const options = { replace: (asked as ExportConflictError).conflict.fingerprint, discard: (p: string) => real.rename(p, join(bin, basename(p))) };
    return { mods, bin, options };
  }
  const busy = () => Object.assign(new Error('EBUSY: resource busy or locked'), { code: 'EBUSY' });

  it('that could be seen before the bin leaves the folder where it was', async () => {
    const { mods, bin, options } = await agreed();
    vi.mocked(fsp.rename).mockImplementation(async (from, to) => {
      if (/\.5cam-tmp-/.test(String(from))) throw busy();
      return real.rename(from, to);
    });
    const err = await writeModToDisk(fakeBuildResult(FOLDER, 'new'), mods, options).catch((e: Error) => e.message);
    expect(err).toMatch(/locked or in use/);
    expect(err).not.toMatch(/bin/);
    expect(await readdir(bin)).toEqual([]);
    expect(await readdir(mods)).toEqual([FOLDER]);
    expect(await readFile(join(mods, FOLDER, 'mine.lua'), 'utf8')).toBe('mine');
  });

  it('that comes after it says the folder is in the bin and what to do, in the window too', async () => {
    const { mods, bin, options } = await agreed();
    vi.mocked(fsp.rename).mockImplementation(async (from, to) => {
      if (String(to) === join(mods, FOLDER)) throw busy();
      return real.rename(from, to);
    });
    const err = await writeModToDisk(fakeBuildResult(FOLDER, 'new'), mods, options).catch((e: Error) => e.message);
    expect(await readdir(mods)).toEqual([]);
    expect(await readdir(bin)).toEqual([FOLDER]);
    expect(err).toMatch(/Your own files are in the bin: “.*My Mod \(v 1\)” was moved there .*Export again.*Recycle Bin/);
    expect(exportHintFor(err as string)).toMatch(/^The mod folder “.*” is locked or in use\..*Your own files are in the bin/);
    // Export again, as it says: nothing in the way now.
    vi.mocked(fsp.rename).mockImplementation(real.rename);
    await writeModToDisk(fakeBuildResult(FOLDER, 'new'), mods);
    expect(await readdir(mods)).toEqual([FOLDER]);
  });

  it('of the zip only, once the folder is in the bin, says that too', async () => {
    const { mods, options } = await agreed();
    await writeFile(join(mods, `${FOLDER}.zip`), 'my own archive');
    const zip = zipArchive(fakeBuildResult(FOLDER, 'new').files, FOLDER);
    const asked = (await writeModToDisk(fakeBuildResult(FOLDER, 'new'), mods, { zip }).catch((e: unknown) => e)) as ExportConflictError;
    const discard = async (p: string) => {
      if (p.endsWith('.zip')) throw new Error('no');
      await options.discard(p);
    };
    const err = await writeModToDisk(fakeBuildResult(FOLDER, 'new'), mods, { zip, replace: asked.conflict.fingerprint, discard }).catch((e: Error) => e.message);
    expect(err).toMatch(/The zip in the way could not be moved.*Your own files are in the bin/);
    expect(await readdir(mods)).toEqual([`${FOLDER}.zip`]);
  });

  it('a program holding the new export for a moment only delays it', async () => {
    let held = 2;
    vi.mocked(fsp.rename).mockImplementation(async (from, to) => {
      if (held-- > 0) throw busy();
      return real.rename(from, to);
    });
    await writeModToDisk(fakeBuildResult(FOLDER, 'new'), base);
    expect(await readdir(base)).toEqual([FOLDER]);
  });
});

/** The app around an export: its settings, its MODS folder and a bin. */
function app() {
  const mods = join(base, 'MODS');
  const store = new SettingsStore(join(base, 'settings.json'), () => undefined);
  const deps: ExportDeps = {
    session: { wrote: () => undefined },
    remembered: () => mods,
    pick: async () => null,
    remember: () => undefined,
    discard: (p) => rm(p, { recursive: true }),
    exportedFrom: (d) => store.exportedFrom(d),
    recordExport: (d, from) => store.recordExport(d, from),
  };
  const run = (dir: string, p: ModProject, replace?: string) => runExport(deps, dir, p, 'local-test', replace ? { replace } : {}) as Promise<ExportReport | ExportConflictReport>;
  return { mods, store, run };
}
function guards(name = 'My Mod'): ModProject {
  const p = newProject(name, 'T');
  p.components.push(newUnit('Guard'));
  return p;
}

describe('a copied project folder', () => {
  it('asks before it replaces the export of the project it was copied from, and only then', async () => {
    const { mods, run } = app();
    const [first, copy] = [join(base, 'first'), join(base, 'copy')];
    const p = guards();
    await mkdir(mods);
    await mkdir(first);
    await createProjectFiles(first, p);
    expect(await run(first, p)).toHaveProperty('modDir');
    expect(await run(first, p)).toHaveProperty('modDir');
    await cp(first, copy, { recursive: true });
    const asked = (await run(copy, p)) as ExportConflictReport;
    expect(asked.conflict.items).toEqual([{ kind: 'otherCopy', path: join(mods, FOLDER), otherFolder: first }]);
    const words = conflictQuestion(asked.conflict).message;
    expect(words).toContain(`was exported from another copy of this project, in “${first}”`);
    // Agreed: from then on the export is the copy's, and the first is the one asked.
    expect(await run(copy, p, asked.conflict.fingerprint)).toHaveProperty('modDir');
    expect(await run(copy, p)).toHaveProperty('modDir');
    expect(((await run(first, p)) as ExportConflictReport).conflict.items[0]!.kind).toBe('otherCopy');
    // The copy's folder gone, renamed or holding another project: nothing to ask about.
    await rename(copy, join(base, 'renamed'));
    expect(await run(first, p)).toHaveProperty('modDir');
  });

  it('a moved project is not taken for a copy', async () => {
    const { mods, run } = app();
    const p = guards();
    await mkdir(mods);
    await mkdir(join(base, 'here'));
    await createProjectFiles(join(base, 'here'), p);
    await run(join(base, 'here'), p);
    await rename(join(base, 'here'), join(base, 'there'));
    expect(await run(join(base, 'there'), p)).toHaveProperty('modDir');
  });

  it('the settings keep which project each mod folder came from, to a limit, whatever else the file holds', async () => {
    const { store } = app();
    store.setLastExportDir('/mods');
    for (let i = 0; i < EXPORTS_LIMIT + 5; i++) store.recordExport(join(base, `m${i}`), join(base, 'p'));
    expect(store.exportedFrom(join(base, 'm0'))).toBeUndefined();
    expect(store.exportedFrom(join(base, `m${EXPORTS_LIMIT}`))).toBe(join(base, 'p'));
    expect(store.getLastExportDir()).toBe('/mods');
    await writeFile(join(base, 'settings.json'), JSON.stringify({ lastExportDir: '/mods', exports: [null, 3, { modDir: 1 }] }));
    expect(store.read()).toEqual({ lastExportDir: '/mods', exports: [] });
  });
});

describe('another version of the mod in the same folder', () => {
  it('is named in the report, and left alone', async () => {
    const { mods, run } = app();
    const p = guards();
    await mkdir(mods);
    expect(await run(join(base, 'p'), p)).not.toHaveProperty('otherVersions');
    await run(join(base, 'q'), guards('Another'));
    const raised = { ...p, properties: { ...p.properties, version: 2 } };
    expect(await run(join(base, 'p'), raised)).toMatchObject({ otherVersions: [FOLDER] });
    expect((await readdir(mods)).sort()).toEqual(['Another (v 1)', FOLDER, 'My Mod (v 2)']);
  });
});
