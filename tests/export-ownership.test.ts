/**
 * An export replaces only what 5CAM made for this project, and its folder and zip change
 * together or not at all.
 *  - a folder 5CAM did not make, another project's export with the same folder name (A:B and A?B are both A_B),
 *       and this project's export with a file added or changed all stop the export before anything is written, with
 *       a conflict the user can agree to (the old one then goes to the bin, never deleted). The open project and the
 *       folders holding it are never replaced. Two exports to one place run one after the other.
 *  - the zip is staged and checked like the folder; a zip that cannot be put in place, or is written short, leaves
 *       the previous folder and zip as they were.
 */

import { afterEach, describe, expect, it, vi } from 'vitest';
import * as fsp from 'node:fs/promises';
import { appendFile, mkdir, mkdtemp, readdir, readFile, rm, utimes, writeFile } from 'node:fs/promises';
import { execFileSync } from 'node:child_process';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { ExportConflictError, writeModToDisk } from '../src/core/write';
import { BUILD_AUDIT_FILE, buildMod, filesToShare, GAME_TESTS_FILE, type BuildResult } from '../src/core/build';
import { newCivilization, newProject, newUnit } from '../src/core/factory';
import { runExport, type ExportDeps } from '../src/main/exportRun';
import type { ModProject } from '../src/core/types';
import { zipArchive } from '../src/core/vendor/modules/zip';
import { FAKE_MOD_ID, fakeBuildResult } from './support/fakeBuild';

vi.mock('node:fs/promises', async (importOriginal) => {
  const real = await importOriginal<typeof import('node:fs/promises')>();
  const writeFile = vi.fn(real.writeFile);
  const { openThrough } = await import('./support/powerCut');
  return { ...real, rename: vi.fn(real.rename), writeFile, open: openThrough(real, writeFile) };
});

const FOLDER = 'My Mod (v 1)';
let base = '';
async function freshBase(): Promise<string> {
  base = await mkdtemp(join(tmpdir(), '5cam-own-'));
  return base;
}
afterEach(async () => {
  const real = await vi.importActual<typeof import('node:fs/promises')>('node:fs/promises');
  vi.mocked(fsp.rename).mockImplementation(real.rename);
  vi.mocked(fsp.writeFile).mockImplementation(real.writeFile);
  if (base) await rm(base, { recursive: true, force: true });
  base = '';
});

const sql = (dir: string) => readFile(join(dir, FOLDER, 'SQL/A.sql'), 'utf8');
const zipOf = (body: string) => zipArchive(fakeBuildResult(FOLDER, body).files, FOLDER);
async function conflictOf(p: Promise<unknown>): Promise<ExportConflictError> {
  const err = await p.then(
    () => null,
    (e: unknown) => e
  );
  expect(err).toBeInstanceOf(ExportConflictError);
  return err as ExportConflictError;
}

describe('an export never replaces what 5CAM did not make for this project', () => {
  it('stops at a folder of the same name that 5CAM did not make, and leaves it and nothing else', async () => {
    const dir = await freshBase();
    await mkdir(join(dir, FOLDER));
    await writeFile(join(dir, FOLDER, 'mine.txt'), 'sentinel');
    const err = await conflictOf(writeModToDisk(fakeBuildResult(FOLDER, 'new'), dir));
    expect(err.conflict.items).toEqual([{ kind: 'foreign', path: join(dir, FOLDER) }]);
    expect(await readFile(join(dir, FOLDER, 'mine.txt'), 'utf8')).toBe('sentinel');
    expect(await readdir(dir)).toEqual([FOLDER]);
  });

  it('a real build: two projects whose names make the same folder (A:B and A?B) do not replace each other', async () => {
    const dir = await freshBase();
    const one = newProject('A:B', 'T');
    one.components.push(newUnit('Tiger'));
    const two = newProject('A?B', 'T');
    two.components.push(newUnit('Lion'));
    const first = buildMod(one, () => Buffer.alloc(0));
    const second = buildMod(two, () => Buffer.alloc(0));
    expect(second.folderName).toBe(first.folderName);
    await writeModToDisk(first, dir);
    const err = await conflictOf(writeModToDisk(second, dir));
    expect(err.conflict.items[0]).toMatchObject({ kind: 'otherProject', otherName: 'A:B' });
    // The first project's export is untouched.
    expect(await readdir(join(dir, first.folderName))).toContain(first.modinfoFileName);
    // Exporting the first project again replaces its own export without asking.
    await writeModToDisk(buildMod(one, () => Buffer.alloc(0)), dir);
  });

  it('stops when a file was added to this project\'s export, or one of its files changed', async () => {
    const dir = await freshBase();
    await writeModToDisk(fakeBuildResult(FOLDER, 'v1'), dir);
    await writeFile(join(dir, FOLDER, 'notes.txt'), 'my notes');
    const added = await conflictOf(writeModToDisk(fakeBuildResult(FOLDER, 'v2'), dir));
    expect(added.conflict.items).toEqual([{ kind: 'edited', path: join(dir, FOLDER), changed: ['notes.txt'] }]);
    await rm(join(dir, FOLDER, 'notes.txt'));
    await writeFile(join(dir, FOLDER, 'SQL/A.sql'), 'hand edited');
    const changed = await conflictOf(writeModToDisk(fakeBuildResult(FOLDER, 'v2'), dir));
    expect(changed.conflict.items[0]!.changed).toEqual(['SQL/A.sql']);
    expect(await sql(dir)).toBe('hand edited');
  });

  it('with the user\'s agreement, moves what is in the way to the bin and exports; a folder changed since is asked about again', async () => {
    const dir = await freshBase();
    await mkdir(join(dir, FOLDER));
    await writeFile(join(dir, FOLDER, 'mine.txt'), 'sentinel');
    const asked = await conflictOf(writeModToDisk(fakeBuildResult(FOLDER, 'new'), dir));
    // Changed after the question: the old answer does not cover it.
    await writeFile(join(dir, FOLDER, 'more.txt'), 'added after');
    const binned: string[] = [];
    const discard = async (path: string) => {
      binned.push(path);
      await fsp.rename(path, join(dir, '..', `${base.split(/[\\/]/).pop()}-bin`));
    };
    await conflictOf(writeModToDisk(fakeBuildResult(FOLDER, 'new'), dir, { replace: asked.conflict.fingerprint, discard }));
    expect(binned).toEqual([]);
    const again = await conflictOf(writeModToDisk(fakeBuildResult(FOLDER, 'new'), dir));
    await writeModToDisk(fakeBuildResult(FOLDER, 'new'), dir, { replace: again.conflict.fingerprint, discard });
    expect(binned).toEqual([join(dir, FOLDER)]);
    expect(await sql(dir)).toBe('new');
    const bin = join(dir, '..', `${base.split(/[\\/]/).pop()}-bin`);
    expect(await readFile(join(bin, 'mine.txt'), 'utf8')).toBe('sentinel');
    await rm(bin, { recursive: true, force: true });
  });

  it('a folder that cannot go to the bin stops the export with nothing changed', async () => {
    const dir = await freshBase();
    await mkdir(join(dir, FOLDER));
    await writeFile(join(dir, FOLDER, 'mine.txt'), 'sentinel');
    const asked = await conflictOf(writeModToDisk(fakeBuildResult(FOLDER, 'new'), dir));
    const discard = async () => {
      throw new Error('no bin on this drive');
    };
    await expect(writeModToDisk(fakeBuildResult(FOLDER, 'new'), dir, { replace: asked.conflict.fingerprint, discard })).rejects.toThrow(
      /could not be moved to the bin, so nothing was exported/
    );
    expect(await readdir(dir)).toEqual([FOLDER]);
    expect(await readdir(join(dir, FOLDER))).toEqual(['mine.txt']);
  });

  it('never replaces the open project, nor a folder holding it', async () => {
    const dir = await freshBase();
    const project = join(dir, FOLDER);
    await mkdir(project);
    await writeFile(join(project, 'project.5cam.json'), '{}');
    await expect(writeModToDisk(fakeBuildResult(FOLDER, 'new'), dir, { protect: [project] })).rejects.toThrow(/holds your project/);
    const inner = join(dir, FOLDER, 'inner');
    await mkdir(inner);
    await expect(writeModToDisk(fakeBuildResult(FOLDER, 'new'), dir, { protect: [inner] })).rejects.toThrow(/holds your project/);
    expect(await readFile(join(project, 'project.5cam.json'), 'utf8')).toBe('{}');
    // The project's own build folder is inside it, and fine.
    await writeModToDisk(fakeBuildResult(FOLDER, 'new'), join(inner, 'build'), { protect: [inner] });
  });

  it('two exports to one place run one after the other, each staged under its own name', async () => {
    const dir = await freshBase();
    await Promise.all([writeModToDisk(fakeBuildResult(FOLDER, 'one'), dir), writeModToDisk(fakeBuildResult(FOLDER, 'two'), dir)]);
    expect(await readdir(dir)).toEqual([FOLDER]);
    expect(await sql(dir)).toBe('two');
  });

  it.skipIf(process.platform === 'win32')('a pipe in the earlier export is asked about, not waited for', async () => {
    const dir = await freshBase();
    await writeModToDisk(fakeBuildResult(FOLDER, 'v1'), dir);
    // One nobody made, one in the place of a file 5CAM reads to know the folder, and one where a cut-off export keeps its mark.
    execFileSync('mkfifo', [join(dir, FOLDER, 'pipe'), join(dir, FOLDER, 'Other.modinfo')]);
    await mkdir(join(dir, `${FOLDER}.5cam-tmp-00000000`));
    execFileSync('mkfifo', [join(dir, `${FOLDER}.5cam-tmp-00000000`, '.5cam-staging')]);
    const err = await conflictOf(writeModToDisk(fakeBuildResult(FOLDER, 'v2'), dir));
    expect(err.conflict.items[0]).toMatchObject({ kind: 'edited', changed: ['Other.modinfo', 'pipe'] });
    expect(await sql(dir)).toBe('v1');
  });

  it('a file added to the previous export while the new one is staged is asked about, not deleted', async () => {
    const dir = await freshBase();
    await writeModToDisk(fakeBuildResult(FOLDER, 'v1'), dir);
    const real = await vi.importActual<typeof import('node:fs/promises')>('node:fs/promises');
    vi.mocked(fsp.writeFile).mockImplementation(async (path, data, opts) => {
      // While the new export's files are being staged, a person copies a file into the live folder.
      if (/5cam-tmp-.*A\.sql$/.test(String(path))) await real.writeFile(join(dir, FOLDER, 'dropped-in.txt'), 'mine');
      return real.writeFile(path, data, opts);
    });
    const err = await conflictOf(writeModToDisk(fakeBuildResult(FOLDER, 'v2'), dir));
    expect(err.conflict.items[0]).toMatchObject({ kind: 'edited', changed: ['dropped-in.txt'] });
    expect(await readFile(join(dir, FOLDER, 'dropped-in.txt'), 'utf8')).toBe('mine');
    expect(await sql(dir)).toBe('v1');
    expect(await readdir(dir)).toEqual([FOLDER]);
  });

  it('stops at a zip of the same name that is not this export\'s', async () => {
    const dir = await freshBase();
    await writeFile(join(dir, `${FOLDER}.zip`), 'my own archive');
    const err = await conflictOf(writeModToDisk(fakeBuildResult(FOLDER, 'new'), dir, { zip: zipOf('new') }));
    expect(err.conflict.items).toEqual([{ kind: 'foreign', path: join(dir, `${FOLDER}.zip`) }]);
    expect(await readdir(dir)).toEqual([`${FOLDER}.zip`]);
  });
});

describe('the folder and the zip change together', () => {
  async function previous(dir: string) {
    await writeModToDisk(fakeBuildResult(FOLDER, 'old'), dir, { zip: zipOf('old'), modId: FAKE_MOD_ID });
    return readFile(join(dir, `${FOLDER}.zip`));
  }

  it('a zip that cannot be put in place leaves the previous folder and zip', async () => {
    const dir = await freshBase();
    const oldZip = await previous(dir);
    const real = await vi.importActual<typeof import('node:fs/promises')>('node:fs/promises');
    vi.mocked(fsp.rename).mockImplementation(async (from, to) => {
      if (String(to) === join(dir, `${FOLDER}.zip`) && /\.5cam-tmp-/.test(String(from))) throw Object.assign(new Error('EBUSY: simulated'), { code: 'EBUSY' });
      return real.rename(from, to);
    });
    await expect(writeModToDisk(fakeBuildResult(FOLDER, 'new'), dir, { zip: zipOf('new') })).rejects.toThrow(/locked or in use/);
    expect(await sql(dir)).toBe('old');
    expect(await readFile(join(dir, `${FOLDER}.zip`))).toEqual(oldZip);
    expect((await readdir(dir)).sort()).toEqual([FOLDER, `${FOLDER}.zip`]);
  });

  it('a zip written short is caught before anything is replaced', async () => {
    const dir = await freshBase();
    const oldZip = await previous(dir);
    const real = await vi.importActual<typeof import('node:fs/promises')>('node:fs/promises');
    vi.mocked(fsp.writeFile).mockImplementation(async (path, data, opts) => {
      if (/\.zip\.5cam-tmp-/.test(String(path))) return real.writeFile(path, (data as Buffer).subarray(0, 10), opts);
      return real.writeFile(path, data, opts);
    });
    await expect(writeModToDisk(fakeBuildResult(FOLDER, 'new'), dir, { zip: zipOf('new') })).rejects.toThrow(/not written whole/);
    expect(await sql(dir)).toBe('old');
    expect(await readFile(join(dir, `${FOLDER}.zip`))).toEqual(oldZip);
    expect((await readdir(dir)).sort()).toEqual([FOLDER, `${FOLDER}.zip`]);
  });

  it('a good export replaces both, leaving no scratch', async () => {
    const dir = await freshBase();
    const oldZip = await previous(dir);
    await writeModToDisk(fakeBuildResult(FOLDER, 'new'), dir, { zip: zipOf('new') });
    expect(await sql(dir)).toBe('new');
    expect(await readFile(join(dir, `${FOLDER}.zip`))).not.toEqual(oldZip);
    expect((await readdir(dir)).sort()).toEqual([FOLDER, `${FOLDER}.zip`]);
  });

  it('a file written short in the folder is caught too', async () => {
    const dir = await freshBase();
    await previous(dir);
    const real = await vi.importActual<typeof import('node:fs/promises')>('node:fs/promises');
    vi.mocked(fsp.writeFile).mockImplementation(async (path, data, opts) => {
      if (/5cam-tmp-.*A\.sql$/.test(String(path))) return real.writeFile(path, 'n', opts);
      return real.writeFile(path, data, opts);
    });
    await expect(writeModToDisk(fakeBuildResult(FOLDER, 'new'), dir, { zip: zipOf('new') })).rejects.toThrow(/not written whole/);
    expect(await sql(dir)).toBe('old');
    expect((await readdir(dir)).sort()).toEqual([FOLDER, `${FOLDER}.zip`]);
  });
});

function tigers(name = 'My Mod'): ModProject {
  const p = newProject(name, 'T');
  p.components.push(newUnit('Tiger'));
  return p;
}
const build = (p: ModProject) => buildMod(p, () => Buffer.alloc(0));
/** The same export as 5CAM 0.5.0 and earlier wrote it: its audit lists the files without their md5s, or its own. */
function asOld(result: BuildResult): BuildResult {
  const files = result.files.map((f) => {
    if (f.path !== BUILD_AUDIT_FILE) return f;
    const audit = JSON.parse(f.content as string) as BuildResult['manifest'];
    return { ...f, content: JSON.stringify(audit, (key, value: unknown) => (key === 'md5' || key === 'auditMd5' ? undefined : value), 2) };
  });
  return { ...result, files };
}

describe('an edit to any file of an export is asked about, those the .modinfo cannot list too', () => {
  it('the .modinfo, the game test checklist and the audit file', async () => {
    const dir = await freshBase();
    const p = tigers();
    const modDir = await writeModToDisk(build(p), dir);
    // Untouched, it is replaced without a question.
    await writeModToDisk(build(p), dir);
    for (const name of [build(p).modinfoFileName, GAME_TESTS_FILE, BUILD_AUDIT_FILE]) {
      const path = join(modDir, name);
      const before = await readFile(path, 'utf8');
      const edited = name === BUILD_AUDIT_FILE ? before.replace('"loadOrderNote": "', '"loadOrderNote": "mine ') : `${before}\nmy note`;
      await writeFile(path, edited);
      const err = await conflictOf(writeModToDisk(build(p), dir));
      expect(err.conflict.items, name).toEqual([{ kind: 'edited', path: modDir, changed: [name] }]);
      expect(await readFile(path, 'utf8'), name).toBe(edited);
      await writeFile(path, before);
      await writeModToDisk(build(p), dir);
    }
    // Its own md5 taken out of the audit does not make it one from before there was any.
    const audit = join(modDir, BUILD_AUDIT_FILE);
    await writeFile(audit, (await readFile(audit, 'utf8')).replace(/,\s*"auditMd5": "[^"]*"/, ''));
    expect((await conflictOf(writeModToDisk(build(p), dir))).conflict.items[0]!.changed).toEqual([BUILD_AUDIT_FILE]);
  });

  it('an export of an earlier version: no false alarm as it was written, a question for a file dated later', async () => {
    const dir = await freshBase();
    const p = tigers();
    const modDir = await writeModToDisk(asOld(build(p)), dir);
    await writeModToDisk(asOld(build(p)), dir);
    for (const name of [build(p).modinfoFileName, GAME_TESTS_FILE]) {
      await appendFile(join(modDir, name), '\nmy note');
      const later = new Date(Date.now() + 3_600_000);
      await utimes(join(modDir, name), later, later);
      expect((await conflictOf(writeModToDisk(build(p), dir))).conflict.items).toEqual([{ kind: 'edited', path: modDir, changed: [name] }]);
      await rm(modDir, { recursive: true });
      await writeModToDisk(asOld(build(p)), dir);
    }
    // The first export of this version over it asks nothing, and is checkable from then on.
    await writeModToDisk(build(p), dir);
    await appendFile(join(modDir, GAME_TESTS_FILE), 'my note');
    await conflictOf(writeModToDisk(build(p), dir));
  });

  it('a quick export after an edited text file keeps the pictures of the export it replaces', async () => {
    const dir = await freshBase();
    const p = tigers();
    // Its icon is a stand-in 5CAM draws.
    const civ = newCivilization('Testers');
    civ.lists = { ...civ.lists, Civilization_CityNames: { added: [{ CityName: 'Testville' }] } };
    p.components.push(civ);
    const deps: ExportDeps = { session: { wrote: () => undefined }, remembered: () => dir, pick: async () => null, remember: () => undefined, discard: (path) => rm(path, { recursive: true }) };
    const { modDir } = (await runExport(deps, join(dir, 'project'), p, 'local-test')) as { modDir: string };
    const art = (await readdir(join(modDir, 'Art'))).sort();
    expect(art.length).toBeGreaterThan(0);
    await appendFile(join(modDir, GAME_TESTS_FILE), 'my note');
    const asked = (await runExport(deps, join(dir, 'project'), p, 'no-art-test')) as { conflict: { fingerprint: string } };
    await runExport(deps, join(dir, 'project'), p, 'no-art-test', { replace: asked.conflict.fingerprint });
    expect((await readdir(join(modDir, 'Art'))).sort()).toEqual(art);
  });
});

describe('a zip is replaced only when it is this project\'s own, as it was written', () => {
  const zipName = `${FOLDER}.zip`;
  const zipped = (r: BuildResult) => zipArchive(r.files, r.folderName);
  const exportZip = (r: BuildResult, dir: string) => writeModToDisk(r, dir, { zip: zipped(r) });

  it('another project\'s zip of the same name', async () => {
    for (const make of [build, (p: ModProject) => asOld(build(p))]) {
      const dir = await freshBase();
      const theirs = zipped(make(tigers('My:Mod')));
      const mine = make(tigers('My?Mod'));
      const path = join(dir, `${mine.folderName}.zip`);
      await writeFile(path, theirs);
      const err = await conflictOf(exportZip(mine, dir));
      expect(err.conflict.items).toEqual([{ kind: 'otherProject', path, otherName: 'My:Mod' }]);
      expect(Buffer.from(theirs).equals(await readFile(path))).toBe(true);
      expect(await readdir(dir)).toEqual([`${mine.folderName}.zip`]);
      await rm(dir, { recursive: true, force: true });
    }
  });

  it('this project\'s zip with a file changed, added inside the mod’s folder or beside it, or cut short', async () => {
    const p = tigers();
    const r = build(p);
    const dir = await freshBase();
    await exportZip(r, dir);
    await exportZip(r, dir);
    const root = (files: { path: string; content: string | Uint8Array }[]) => files.map((f) => ({ path: `${FOLDER}/${f.path}`, content: f.content }));
    const notes = { path: 'notes.txt', content: 'mine' };
    const changed = (name: string) => r.files.map((f) => (f.path === name ? { ...f, content: `${f.content as string} mine` } : f));
    const cases: [Uint8Array, string[]][] = [
      [zipArchive(changed(GAME_TESTS_FILE), FOLDER), [GAME_TESTS_FILE]],
      [zipArchive([...r.files, notes], FOLDER), ['notes.txt']],
      [zipArchive([...root(r.files), notes]), ['notes.txt']],
      // A stray copy at the top is not the mod's file of that name.
      [zipArchive([...root(r.files), { path: GAME_TESTS_FILE, content: 'mine' }]), [GAME_TESTS_FILE]],
    ];
    for (const [bytes, names] of cases) {
      await writeFile(join(dir, zipName), bytes);
      expect((await conflictOf(exportZip(r, dir))).conflict.items).toEqual([{ kind: 'edited', path: join(dir, zipName), changed: names }]);
    }
    const whole = zipped(r);
    for (const bytes of [whole.subarray(0, whole.length - 40), Buffer.alloc(0), Buffer.from('PK')]) {
      await writeFile(join(dir, zipName), bytes);
      expect((await conflictOf(exportZip(r, dir))).conflict.items).toEqual([{ kind: 'foreign', path: join(dir, zipName) }]);
    }
  });

  it('the zip to share, which holds no record: replaced as it was, asked about with a file changed, added or repacked', async () => {
    const dir = await freshBase();
    const r = build(tigers());
    const share = (files: BuildResult['files']) => zipArchive(files, FOLDER);
    const shared = filesToShare(r.files);
    expect(r.files.map((f) => f.path).filter((path) => !shared.some((f) => f.path === path)).sort()).toEqual([BUILD_AUDIT_FILE, GAME_TESTS_FILE].sort());
    const exportShared = () => writeModToDisk(r, dir, { zip: share(shared) });
    await exportShared();
    await exportShared();
    // The maker's own folder keeps both files, so the next export still knows it.
    expect(await readdir(join(dir, FOLDER))).toEqual(expect.arrayContaining([BUILD_AUDIT_FILE, GAME_TESTS_FILE]));
    const sql = shared.find((f) => f.path.endsWith('.sql') || f.path.endsWith('.xml'))!.path;
    const repacked = Buffer.from(share(shared.map((f) => (f.path === r.modinfoFileName ? { ...f, content: `${f.content as string}<!-- mine -->` } : f))));
    repacked.writeUInt16LE(((2030 - 1980) << 9) | (1 << 5) | 1, repacked.lastIndexOf(`${FOLDER}/${r.modinfoFileName}`) - 46 + 14);
    const cases: [Uint8Array, string[]][] = [
      [share(shared.map((f) => (f.path === sql ? { ...f, content: `${f.content as string} ` } : f))), [sql]],
      [share([...shared, { ...shared[0]!, path: GAME_TESTS_FILE, content: 'my results' }]), [GAME_TESTS_FILE]],
      [repacked, [r.modinfoFileName]],
    ];
    for (const [bytes, names] of cases) {
      await writeFile(join(dir, zipName), bytes);
      expect((await conflictOf(exportShared())).conflict.items).toEqual([{ kind: 'edited', path: join(dir, zipName), changed: names }]);
    }
    const theirs = build(tigers('My:Mod'));
    await writeFile(join(dir, zipName), share(filesToShare(theirs.files)));
    expect((await conflictOf(exportShared())).conflict.items).toEqual([{ kind: 'otherProject', path: join(dir, zipName), otherName: 'My:Mod' }]);
  });

  it('a zip of an earlier version is replaced as it was, and asked about when a file in it has a date of its own', async () => {
    const dir = await freshBase();
    const r = asOld(build(tigers()));
    await exportZip(r, dir);
    await exportZip(r, dir);
    const bytes = Buffer.from(zipped({ ...r, files: r.files.map((f) => (f.path === GAME_TESTS_FILE ? { ...f, content: 'my results' } : f)) }));
    // The date a zip program gives the file it puts in: 1 January 2030, in the central directory.
    const at = bytes.lastIndexOf(`${FOLDER}/${GAME_TESTS_FILE}`) - 46;
    bytes.writeUInt16LE(((2030 - 1980) << 9) | (1 << 5) | 1, at + 14);
    await writeFile(join(dir, zipName), bytes);
    expect((await conflictOf(exportZip(r, dir))).conflict.items).toEqual([{ kind: 'edited', path: join(dir, zipName), changed: [GAME_TESTS_FILE] }]);
  });

  it('a zip changed while the new export is staged is asked about, with nothing moved', async () => {
    const dir = await freshBase();
    const r = build(tigers());
    await exportZip(r, dir);
    const real = await vi.importActual<typeof import('node:fs/promises')>('node:fs/promises');
    vi.mocked(fsp.writeFile).mockImplementation(async (path, data, opts) => {
      if (/\.zip\.5cam-tmp-/.test(String(path))) await real.writeFile(join(dir, zipName), 'mine');
      return real.writeFile(path, data, opts);
    });
    expect((await conflictOf(exportZip(r, dir))).conflict.items).toEqual([{ kind: 'foreign', path: join(dir, zipName) }]);
    expect(await readFile(join(dir, zipName), 'utf8')).toBe('mine');
    expect((await readdir(dir)).sort()).toEqual([FOLDER, zipName]);
  });
});
