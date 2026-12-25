/**
 * A save, an import, the settings and an export, ended at every step in turn: by a power cut (nothing after it runs, and
 * what was not flushed is empty: support/powerCut.ts) and by a step that fails. Afterwards the project, the pictures it
 * names and the mod are each whole, as they were or as they were to be, and an item in the mod has the name in the
 * game's database that the project knows it by.
 */

import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import * as nodeFs from 'node:fs';
import { chmodSync, existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, statSync, symlinkSync, utimesSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import type { PowerCut } from './support/powerCut';

const disk = vi.hoisted(() => ({}) as PowerCut);
/** Set: a new export cannot be moved into its place. */
const failAt = vi.hoisted(() => ({ swap: undefined as Error | undefined }));
vi.mock('node:fs/promises', async (importOriginal) => {
  const real = await importOriginal<typeof import('node:fs/promises')>();
  const { powerCut } = await import('./support/powerCut');
  Object.assign(disk, powerCut(real));
  const rename: typeof real.rename = (from, to) => (failAt.swap && /5cam-tmp-/.test(String(from)) && !/5cam-tmp-/.test(String(to)) ? Promise.reject(failAt.swap) : disk.fs.rename!(from, to));
  return { ...real, ...disk.fs, rename };
});
vi.mock('node:fs', async (importOriginal) => {
  const real = await importOriginal<typeof import('node:fs')>();
  return { ...real, fsyncSync: vi.fn(real.fsyncSync), renameSync: vi.fn(real.renameSync) };
});

import { withFrozenIds } from '../src/core/adoptIds';
import { failureWords } from '../src/core/failureWords';
import { newBuilding, newProject, newUnit } from '../src/core/factory';
import { mintedTypes, withNamesAsBefore } from '../src/core/ids';
import { freezeDatabaseIds } from '../src/core/migrate';
import { writeModToDisk } from '../src/core/write';
import { CURRENT_FORMAT_VERSION, type ModProject } from '../src/core/types';
import { zipArchive } from '../src/core/vendor/modules/zip';
import { inTurn, keepExportedNames } from '../src/main/exportedNames';
import { runExport, type ExportDeps } from '../src/main/exportRun';
import { clearSaveScratch, createProjectFiles, PROJECT_FILE, readProjectAt, saveFailure, writeImportedAsset, writeProjectFileAtomic } from '../src/main/projectFiles';
import { Session } from '../src/main/session';
import { SettingsStore } from '../src/main/settingsStore';
import { fakeBuildResult } from './support/fakeBuild';

const FOLDER = 'My Mod (v 1)';
const posix = process.platform !== 'win32' && process.getuid?.() !== 0;
let base = '';
beforeEach(() => void (base = mkdtempSync(join(tmpdir(), '5cam-cut-'))));
afterEach(async () => {
  await disk.back();
  rmSync(base, { recursive: true, force: true });
});
const fresh = (n: number | string) => {
  const dir = join(base, String(n));
  mkdirSync(dir);
  return dir;
};
const named = (description: string): ModProject => {
  const p = newProject('Tigers', 'me');
  p.properties.description = description;
  return p;
};
const badDisk = () => Object.assign(new Error('EIO: i/o error'), { code: 'EIO' });

/** Runs `check` with the work ended at each of its steps, until it gets through whole. */
async function atEveryStep(least: number, check: (at: number, ended: (work: () => Promise<unknown>, error?: Error) => Promise<boolean>) => Promise<void>) {
  let through = false;
  for (let at = 0; !through; at++) {
    await check(at, async (work, error) => {
      disk.arm(at, error);
      await work().catch(() => undefined);
      const reached = await disk.back();
      through = !reached;
      return reached;
    });
    if (through) expect(at).toBeGreaterThan(least);
  }
}

describe.each([['the power goes', undefined], ['the disk fails', badDisk]] as const)('at whatever step %s', (_, error) => {
  it('a save leaves the project whole, as it was or as it was to be', async () => {
    await atEveryStep(6, async (at, ended) => {
      const dir = fresh(at);
      const { stamp } = await createProjectFiles(dir, named('one'));
      const cut = await ended(() => writeProjectFileAtomic(dir, named('two'), { expected: stamp, ours: true }), error?.());
      const { project, recovered } = await readProjectAt(join(dir, PROJECT_FILE));
      expect(recovered, `step ${at}`).toBe(false);
      expect(cut ? ['one', 'two'] : ['two']).toContain(project.properties.description);
      if (error) expect(readdirSync(dir).filter((n) => n.endsWith('.tmp')), `step ${at}`).toEqual([]);
    });
  });

  it('an imported picture is there whole or not at all', async () => {
    const picture = Buffer.from('a whole picture');
    await atEveryStep(4, async (at, ended) => {
      const dir = fresh(at);
      const pending = new Set<string>();
      let taken = false;
      await ended(() => writeImportedAsset(dir, 'a1.png', picture, pending).then(() => void (taken = true)), error?.());
      const assets = join(dir, 'assets');
      const left = existsSync(assets) ? readdirSync(assets) : [];
      if (left.includes('a1.png')) expect(readFileSync(join(assets, 'a1.png')), `step ${at}`).toEqual(picture);
      expect(pending.has('a1.png')).toBe(taken);
      if (taken) expect(left).toEqual(['a1.png']);
      if (error && !taken) expect(left, `step ${at}`).toEqual([]);
      // What a power cut left goes once it is an hour old, and nothing of the person's does.
      writeFileSync(join(dir, 'mine.png.1-00000000.tmp'), 'x');
      for (const name of left) utimesSync(join(assets, name), new Date(0), new Date(0));
      await clearSaveScratch(dir);
      if (left.length) expect(readdirSync(assets)).toEqual(left.filter((n) => n === 'a1.png'));
      expect(existsSync(join(dir, 'mine.png.1-00000000.tmp'))).toBe(true);
    });
  });

  it('an export leaves the mod whole, the one before or the new one, and the next export puts all in order', async () => {
    const zipOf = (body: string) => zipArchive(fakeBuildResult(FOLDER, body).files, FOLDER);
    const holds = (dir: string) => ['old', 'new'].find((body) => fakeBuildResult(FOLDER, body).files.every((f) => existsSync(join(dir, f.path)) && readFileSync(join(dir, f.path), 'utf8') === f.content));
    await atEveryStep(30, async (at, ended) => {
      const dir = fresh(at);
      await writeModToDisk(fakeBuildResult(FOLDER, 'old'), dir, { zip: zipOf('old') });
      const cut = await ended(() => writeModToDisk(fakeBuildResult(FOLDER, 'new'), dir, { zip: zipOf('new') }), error?.());
      const names = readdirSync(dir);
      const live = existsSync(join(dir, FOLDER)) ? holds(join(dir, FOLDER)) : names.filter((n) => n.startsWith(`${FOLDER}.5cam-bak`)).map((n) => holds(join(dir, n)))[0];
      expect(live, `step ${at}: ${names.join(', ')}`).toBeDefined();
      if (!cut) expect(live).toBe('new');
      const zip = names.find((n) => n === `${FOLDER}.zip`) ?? names.find((n) => n.startsWith(`${FOLDER}.zip.5cam-bak`));
      expect([zipOf('old'), zipOf('new')].some((z) => Buffer.from(z).equals(readFileSync(join(dir, zip!)))), `step ${at}`).toBe(true);
      await writeModToDisk(fakeBuildResult(FOLDER, 'next'), dir, { zip: zipOf('next') });
      expect(readdirSync(dir).sort(), `step ${at}`).toEqual([FOLDER, `${FOLDER}.zip`]);
      expect(readFileSync(join(dir, FOLDER, 'SQL/A.sql'), 'utf8')).toBe('next');
    });
  }, 300_000);

  it('an item in the mod has the name the project knows it by', async () => {
    await atEveryStep(30, async (at, ended) => {
      const dir = fresh(at);
      const mods = fresh(`mods-${at}`);
      const project = named('one');
      project.components.push({ ...newUnit('Sabre Rider'), id: 'u1' });
      const session = new Session();
      session.open(1, dir, (await createProjectFiles(dir, project)).stamp, true);
      await ended(() => runExport(exporting(session, dir, mods), dir, project, 'no-art-test'), error?.());
      const inTheMod = readdirSync(mods).some((n) => n.startsWith('Tigers') && existsSync(join(mods, n, 'FiveCivAlakazam.audit.json')) && !n.includes('.5cam-'));
      const known = (await readProjectAt(join(dir, PROJECT_FILE))).project.components[0]!.dbName;
      if (inTheMod) expect(known, `step ${at}`).toBe(freezeDatabaseIds(project).components[0]!.dbName);
    });
  }, 120_000);
});

/** An export as the app runs it, into `mods`. */
const exporting = (session: Session, dir: string, mods: string): ExportDeps => ({
  session,
  remembered: () => mods,
  pick: async () => null,
  remember: () => undefined,
  keepNames: (asSent, frozen) => keepExportedNames(session, 1, dir, asSent, frozen),
});

describe('what is flushed, and when', () => {
  it('the new export, its folders and the swap are on the disk before the one before it goes', async () => {
    await writeModToDisk(fakeBuildResult(FOLDER, 'old'), base);
    disk.arm(Infinity);
    await writeModToDisk(fakeBuildResult(FOLDER, 'new'), base);
    const at = (step: RegExp) => disk.steps.findIndex((s) => step.test(s));
    const swap = at(/^rename .*5cam-tmp-\w+ > .*\(v 1\)$/);
    for (const file of [...fakeBuildResult(FOLDER, 'new').files.map((f) => f.path), 'SQL']) {
      const synced = disk.steps.findIndex((s) => s.startsWith('sync ') && s.endsWith(join('/', file)));
      if (file !== 'SQL' || process.platform !== 'win32') expect(synced, file).toBeGreaterThanOrEqual(0);
      expect(synced, file).toBeLessThan(swap);
    }
    if (process.platform === 'win32') return;
    const swapSynced = disk.steps.indexOf(`sync ${base}`);
    expect(swapSynced).toBeGreaterThan(swap);
    expect(swapSynced).toBeLessThan(at(/^rm .*5cam-bak/));
  });

  it('a folder that cannot flush a file is no failed save; a full or broken disk is', async () => {
    const { stamp } = await createProjectFiles(join(base, 'p'), named('one'));
    const syncs = async (code: string) => {
      disk.arm(Infinity);
      await writeProjectFileAtomic(join(base, 'p'), named('two'), { expected: stamp });
      const step = disk.steps.findIndex((s) => s.startsWith('sync ') && s.endsWith('.tmp'));
      disk.arm(step, Object.assign(new Error(code), { code }));
      return writeProjectFileAtomic(join(base, 'p'), named('three')).then(() => 'saved', (e: Error) => e.message);
    };
    for (const code of ['EINVAL', 'ENOTSUP', 'ENOSYS', 'EISDIR']) expect(await syncs(code)).toBe('saved');
    for (const code of ['EIO', 'ENOSPC']) expect(await syncs(code)).toBe(code);
  });

  it('the zip in a folder of its own too, and the mark taken off the new export', async () => {
    const desk = fresh('desk');
    const zip = zipArchive(fakeBuildResult(FOLDER, 'old').files, FOLDER);
    await writeModToDisk(fakeBuildResult(FOLDER, 'old'), base, { zip, zipDir: desk });
    disk.arm(Infinity);
    await writeModToDisk(fakeBuildResult(FOLDER, 'new'), base, { zip, zipDir: desk });
    const { steps } = disk;
    const at = (step: RegExp) => steps.findIndex((s) => step.test(s));
    expect(at(/^sync .*\.zip\.5cam-tmp/)).toBeGreaterThanOrEqual(0);
    if (process.platform === 'win32') return;
    expect(steps.indexOf(`sync ${desk}`)).toBeGreaterThan(at(/^rename .*\.zip\.5cam-tmp/));
    expect(steps.indexOf(`sync ${desk}`)).toBeLessThan(at(/^rm .*\.zip\.5cam-bak/));
    const unmarked = at(/^rm .*5cam-tmp-\w+\/\.5cam-staging$/);
    const ready = steps[unmarked]!.slice('rm '.length, -'/.5cam-staging'.length);
    expect(steps.indexOf(`sync ${ready}`)).toBeGreaterThan(unmarked);
    expect(steps.indexOf(`sync ${ready}`)).toBeLessThan(at(/^rename .*5cam-tmp-\w+ > .*\(v 1\)$/));
  });

  it('the settings are flushed before they take the old file’s place, and so is a damaged file’s copy', () => {
    const [sync, rename] = [vi.mocked(nodeFs.fsyncSync), vi.mocked(nodeFs.renameSync)];
    const file = join(base, 'settings.json');
    const store = new SettingsStore(file, () => undefined);
    writeFileSync(file, '{ "lastExportDir": "/MODS", ');
    if (posix) chmodSync(file, 0o600);
    sync.mockClear();
    rename.mockClear();
    store.setProjectsDir('/p');
    expect(sync).toHaveBeenCalledTimes(2);
    expect(rename).toHaveBeenCalledTimes(1);
    expect(sync.mock.invocationCallOrder[1]).toBeLessThan(rename.mock.invocationCallOrder[0]!);
    // It holds what the settings held, so it is no easier to read.
    if (posix) expect(statSync(`${file}.damaged`).mode & 0o777).toBe(0o600);
  });

  it('settings on a disk that cannot flush are kept all the same; on a broken one the old stay', () => {
    const file = join(base, 'settings.json');
    const store = new SettingsStore(file, () => undefined);
    for (const [code, saved] of [['EINVAL', true], ['EISDIR', true], ['EIO', false]] as const) {
      vi.mocked(nodeFs.fsyncSync).mockImplementationOnce(() => {
        throw Object.assign(new Error(code), { code });
      });
      expect(store.setProjectsDir(`/${code}`)).toBe(saved);
    }
    expect(store.projectsDir()).toBe('/EISDIR');
    expect(readdirSync(base)).toEqual(['settings.json']);
  });
});

describe('permissions', () => {
  const mode = (path: string) => (statSync(path).mode & 0o777).toString(8);

  it.skipIf(!posix)('a project only its owner may read stays so, with every copy kept of it', async () => {
    const dir = join(base, 'p');
    const file = join(dir, PROJECT_FILE);
    await createProjectFiles(dir, named('one'));
    chmodSync(file, 0o600);
    await writeProjectFileAtomic(dir, named('two'), { expected: 'another program’s' });
    const files = () => readdirSync(dir).filter((n) => n.startsWith(PROJECT_FILE));
    expect(files().length).toBe(3);
    expect(files().map((n) => mode(join(dir, n)))).toEqual(['600', '600', '600']);
    // Its file gone, the backup says who may read it.
    rmSync(file);
    await writeProjectFileAtomic(dir, named('three'));
    expect(mode(file)).toBe('600');
    // Wider ones than a new file would get are kept as well.
    chmodSync(file, 0o666);
    await writeProjectFileAtomic(dir, named('four'));
    expect(mode(file)).toBe('666');
  });

  it.skipIf(!posix)('a project file set read-only is not replaced, and nothing is left of the try', async () => {
    const dir = join(base, 'p');
    await createProjectFiles(dir, named('one'));
    chmodSync(join(dir, PROJECT_FILE), 0o444);
    const before = readdirSync(dir);
    await expect(writeProjectFileAtomic(dir, named('two'))).rejects.toMatchObject({ code: 'EACCES' });
    expect(readdirSync(dir)).toEqual(before);
    expect((await readProjectAt(join(dir, PROJECT_FILE))).project.properties.description).toBe('one');
  });

  it.skipIf(!posix)('the settings keep theirs', () => {
    const file = join(base, 'settings.json');
    const store = new SettingsStore(file, () => undefined);
    store.setProjectsDir('/p');
    chmodSync(file, 0o600);
    store.setProjectsDir('/q');
    expect(mode(file)).toBe('600');
  });

  it.skipIf(!posix)('a project whose read-only backup alone is left can be saved again', async () => {
    const dir = join(base, 'p');
    await createProjectFiles(dir, named('one'));
    await writeProjectFileAtomic(dir, named('two'));
    rmSync(join(dir, PROJECT_FILE));
    chmodSync(join(dir, `${PROJECT_FILE}.bak`), 0o440);
    for (const text of ['three', 'four']) await writeProjectFileAtomic(dir, named(text));
    expect(mode(join(dir, PROJECT_FILE))).toBe('640');
  });

  it.skipIf(!posix)('a damaged project behind a link is kept as private as it was', async () => {
    const [dir, synced] = [fresh('p'), fresh('synced')];
    await createProjectFiles(dir, named('one'));
    await writeProjectFileAtomic(dir, named('two'));
    rmSync(join(dir, PROJECT_FILE));
    writeFileSync(join(synced, 'p.json'), '{ damaged');
    chmodSync(join(synced, 'p.json'), 0o600);
    symlinkSync(join(synced, 'p.json'), join(dir, PROJECT_FILE));
    expect((await readProjectAt(join(dir, PROJECT_FILE))).recovered).toBe(true);
    const kept = readdirSync(dir).find((n) => n.includes('.damaged-'))!;
    expect(mode(join(dir, kept))).toBe('600');
  });
});

it('an import never takes the place of a file that is there', async () => {
  const pending = new Set<string>();
  mkdirSync(join(base, 'assets'));
  writeFileSync(join(base, 'assets', 'a1.png'), 'the first');
  await expect(writeImportedAsset(base, 'a1.png', Buffer.from('the second'), pending)).rejects.toMatchObject({ code: 'EEXIST' });
  expect(readFileSync(join(base, 'assets', 'a1.png'), 'utf8')).toBe('the first');
});

describe('the names an export fixes, in the project file', () => {
  /** A saved project: Annex gives Øst's building for free, by the Type that name makes in this format (until 0.6.1, ST). */
  const saved = (formatVersion: number) => {
    const p = { ...named('one'), formatVersion } as ModProject;
    const [hall, annex] = [newBuilding('Øst'), newBuilding('Annex')];
    const made = () => mintedTypes(hall, p.properties.typePrefix ?? '');
    annex.columns = { ...annex.columns, FreeBuilding: (formatVersion < 16 ? withNamesAsBefore(made) : made())[1]!.type };
    return { ...p, components: [hall, annex] };
  };
  const linkHolds = (p: ModProject) => mintedTypes(p.components[0]!, p.properties.typePrefix ?? '').some((m) => m.type === p.components[1]!.columns.FreeBuilding);
  const openIn = async (dir: string) => {
    const opened = await readProjectAt(join(dir, PROJECT_FILE));
    const session = new Session();
    session.open(1, dir, opened.stamp);
    return { ...opened, session };
  };
  const locked = () => Object.assign(new Error('EIO: i/o error, rename'), { code: 'EIO' });

  /** Export with the new mod's own swap failing, after the names are saved. */
  async function failingSwap(session: Session, dir: string, project: ModProject): Promise<Error> {
    const deps = exporting(session, dir, fresh(`mods-${Math.random()}`));
    failAt.swap = locked();
    try {
      return await runExport(deps, dir, project, 'no-art-test').then(() => new Error('exported'), (e: Error) => e);
    } finally {
      failAt.swap = undefined;
    }
  }

  it.each([[CURRENT_FORMAT_VERSION], [15], [13]])('a project of format %i holds together after an export that failed, and after one the app died behind', async (format) => {
    for (const dies of [false, true]) {
      const dir = fresh(`${format}-${dies}`);
      writeFileSync(join(dir, PROJECT_FILE), JSON.stringify(saved(format)));
      const original = readFileSync(join(dir, PROJECT_FILE), 'utf8');
      const { project, session, upgraded } = await openIn(dir);
      expect(linkHolds(project)).toBe(true);
      if (dies) await runExport(exporting(session, dir, fresh(`mods-${format}`)), dir, project, 'no-art-test');
      else expect((await failingSwap(session, dir, project)).message).toMatch(/could not be written/);
      const again = await readProjectAt(join(dir, PROJECT_FILE));
      expect(again.project.components[0]!.dbName).toBe('OST');
      expect(linkHolds(again.project)).toBe(true);
      // An upgrade said at opening has its original kept, under the name it was given, and is not said twice.
      expect(again.upgraded).toBeUndefined();
      expect(upgraded === undefined).toBe(format === CURRENT_FORMAT_VERSION);
      if (upgraded) expect(readFileSync(join(dir, upgraded.copy), 'utf8')).toBe(original);
    }
  });

  it('a save the window sent before it took them has its links follow them', async () => {
    const [hall, annex] = [newBuilding('Hall'), newBuilding('Annex')];
    const exported = freezeDatabaseIds({ ...named('one'), components: [hall, annex] });
    annex.columns = { ...annex.columns, FreeBuilding: mintedTypes({ ...hall, name: 'Tower' }, exported.properties.typePrefix ?? '')[1]!.type };
    const sent = { ...named('one'), components: [{ ...hall, name: 'Tower' }, annex] };
    expect(linkHolds(sent)).toBe(true);
    expect(linkHolds(withFrozenIds(sent, exported))).toBe(true);
    expect(withFrozenIds(sent, exported).components[0]).toMatchObject({ name: 'Tower', dbName: 'HALL' });
  });

  it('a file written by hand that leaves out what 5CAM fills in gets them too', async () => {
    const dir = fresh('hand');
    const unit: Record<string, unknown> = { ...newUnit('Sabre Rider'), id: 'u1' };
    delete unit.ext;
    writeFileSync(join(dir, PROJECT_FILE), JSON.stringify({ ...named('one'), components: [unit] }));
    const { project, session } = await openIn(dir);
    expect(await runExport(exporting(session, dir, fresh('mods')), dir, project, 'no-art-test')).toHaveProperty('modDir');
    expect((await readProjectAt(join(dir, PROJECT_FILE))).project.components[0]!.dbName).toBe('SABRE_RIDER');
  });

  it('a failure says its own cause: a link into a folder that is gone, a disk that can only be read', async () => {
    const dir = fresh('p');
    const project = { ...named('one'), components: [newUnit('Sabre Rider')] };
    const session = new Session();
    session.open(1, dir, null);
    symlinkSync(join(base, 'gone', 'p.json'), join(dir, PROJECT_FILE));
    const failed = await keepExportedNames(session, 1, dir, project, freezeDatabaseIds(project)).then(() => '', (e: Error) => e.message);
    expect(failed).toMatch(/^Nothing was exported, .* is a link to “.*p\.json”, .* Put it back or connect its drive, or delete the link .*, then export again\.$/);
    const saved = await writeProjectFileAtomic(dir, project).then(() => '', async (e: Error) => (await saveFailure(dir, e)).message);
    expect(saved).toMatch(/^Not saved: .* is a link to .* its own folder, then try again\. Your changes are kept/);
    expect((await saveFailure(dir, Object.assign(new Error('EROFS'), { code: 'EROFS' }))).message).toMatch(/on a disk that can only be read\. Copy the folder to another place and open the project there, then try again/);
  });

  it('a version kept aside before an export that failed is told with the failure', async () => {
    const dir = fresh('p');
    const project = { ...named('one'), components: [newUnit('Sabre Rider')] };
    const session = new Session();
    session.open(1, dir, (await createProjectFiles(dir, project)).stamp, true);
    writeFileSync(join(dir, PROJECT_FILE), '{ damaged by another program');
    const { message } = await failingSwap(session, dir, project);
    const aside = readdirSync(dir).find((n) => n.includes('.changed-'))!;
    expect(failureWords(message).said).toContain(`kept beside it as ${aside}`);
  });

  it('are written one at a time with the window’s own saves', async () => {
    const order: string[] = [];
    const write = (name: string, ms: number) => inTurn(base, async () => {
      order.push(`${name} begins`);
      await new Promise((r) => setTimeout(r, ms));
      order.push(`${name} ends`);
    });
    await Promise.all([write('first', 20), write('second', 0)]);
    expect(order).toEqual(['first begins', 'first ends', 'second begins', 'second ends']);
  });
});
