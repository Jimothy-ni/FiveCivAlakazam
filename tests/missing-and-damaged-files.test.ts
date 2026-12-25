/**
 * Files that are damaged, missing or changed under the app:
 *  - A DDS file with a hostile header is refused or let through at once, never unpacked by what its header claims.
 *  - A picture deleted from the project's assets stops the export, naming the file and the item that uses it.
 *  - Two items sharing one id are refused with their names; two changes by other programs in a row are both kept.
 *  - A save into a folder that is gone, full or read-only says so and makes no folder of its own.
 */

import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import * as fsp from 'node:fs/promises';
import { cp, mkdir, mkdtemp, readdir, readFile, rename, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { mediaProblem } from '../src/core/art/mediaCheck';
import { decodeDds, encodeDdsCompressed, readDdsHeader } from '../src/core/art/ddsCompressed';
import { checkSource } from '../src/core/packFiles';
import { loadProject } from '../src/core/migrate';
import { newProject, newUnit } from '../src/core/factory';
import { runExport, type ExportDeps } from '../src/main/exportRun';
import { createProjectFiles, fileStamp, PROJECT_FILE, readProjectAt, saveFailure, writeProjectFileAtomic } from '../src/main/projectFiles';
import { exportHintFor } from '../src/renderer/src/useProjectExport';

vi.mock('node:fs/promises', async (importOriginal) => {
  const real = await importOriginal<typeof import('node:fs/promises')>();
  return { ...real, open: vi.fn(real.open) };
});

let base = '';
beforeEach(async () => void (base = await mkdtemp(join(tmpdir(), '5cam-gone-'))));
afterEach(async () => {
  const real = await vi.importActual<typeof import('node:fs/promises')>('node:fs/promises');
  vi.mocked(fsp.open).mockImplementation(real.open);
  await rm(base, { recursive: true, force: true });
});

describe('DDS files with hostile headers', () => {
  /** A 4 × 4 DXT1 file with some of its header's numbers changed. */
  const dds = (changes: Record<number, number>, body = 8) => {
    const out = new Uint8Array(128 + body);
    out.set(encodeDdsCompressed({ width: 4, height: 4, data: new Uint8Array(64) }, 'BC1').subarray(0, 128));
    const view = new DataView(out.buffer);
    for (const [at, value] of Object.entries(changes)) view.setUint32(Number(at), value >>> 0, true);
    return out;
  };

  it('sizes and counts that are huge, negative or nothing', () => {
    expect(mediaProblem('dds', dds({}))).toBeUndefined();
    // Height and width, the format's name, its bits a pixel.
    for (const changes of [{ 12: -1 }, { 16: -1 }, { 12: -1, 16: -1 }, { 12: 0 }, { 16: 0x7fffffff, 84: 0x58585858 }, { 12: 65_536, 80: 0, 88: 0 }, { 80: 0, 88: -1 }, { 4: -1 }, { 76: 0 }]) {
      expect(mediaProblem('dds', dds(changes)), JSON.stringify(changes)).toMatch(/texture is (?:damaged|empty|incomplete)/);
      expect(() => checkSource('a.dds', dds(changes))).toThrow(/texture/);
    }
    // The number of smaller copies, the depth and the pitch are not read: any value is only carried along.
    expect(mediaProblem('dds', dds({ 20: -1, 24: -1, 28: -1 }))).toBeUndefined();
  });

  it('files cut short, at every length', () => {
    const whole = dds({});
    for (let n = 0; n < whole.length; n++) expect(() => checkSource('a.dds', whole.slice(0, n)), String(n)).toThrow();
    expect(mediaProblem('dds', dds({ 84: 0x30315844 }, 8))).toMatch(/incomplete/);
  });

  it('the reader of whole pictures makes no room for a size the file does not hold', () => {
    for (const changes of [{ 12: -1, 16: -1 }, { 12: 60_000, 16: 60_000 }, { 80: 0, 88: 32, 92: 0xff0000, 96: 0xff00, 100: 0xff, 104: 0xff000000, 12: 60_000, 16: 60_000 }]) {
      const from = process.memoryUsage().arrayBuffers;
      expect(() => decodeDds(dds(changes))).toThrow();
      expect(process.memoryUsage().arrayBuffers - from).toBeLessThan(50e6);
    }
    expect(() => readDdsHeader(new Uint8Array(127))).toThrow(/not a DDS/);
  });
});

describe('a picture deleted from the project before an export', () => {
  it('stops it, naming the file and the item, with the earlier export as it was', async () => {
    const [dir, mods] = [join(base, 'project'), join(base, 'MODS')];
    await cp(join(__dirname, 'fixtures/examples/atlantis'), dir, { recursive: true });
    await mkdir(mods);
    const project = loadProject(JSON.parse(await readFile(join(dir, PROJECT_FILE), 'utf8')));
    const deps: ExportDeps = { session: { wrote: () => undefined }, remembered: () => mods, pick: async () => null, remember: () => undefined };
    const { modDir } = (await runExport(deps, dir, project, 'local-test')) as { modDir: string };
    const before = await fileStamp(join(modDir, 'FiveCivAlakazam.audit.json'));
    const failure = () => runExport(deps, dir, project, 'local-test').then(() => '', (e: Error) => e.message);
    await rm(join(dir, 'assets/atlantis-icon.png'));
    const message = await failure();
    expect(message).toMatch(/^The file atlantis-icon\.png is missing from the folder “assets” in the project’s folder, so nothing was exported\. It is used by “.+”: put the file back, or choose it there again\.$/);
    expect(exportHintFor(message)).toBe(message);
    // The whole folder gone is the same to the user.
    await rm(join(dir, 'assets'), { recursive: true });
    expect(await failure()).toMatch(/is missing from the folder “assets” in the project’s folder/);
    expect(await fileStamp(join(modDir, 'FiveCivAlakazam.audit.json'))).toBe(before);
    expect(await readdir(mods)).toHaveLength(1);
  }, 300_000);
});

describe('a project file others have worked on', () => {
  it('two items with one id are refused by name, the file left as it is', async () => {
    const p = newProject('Merged', 'T');
    const [a, b] = [newUnit('Guard'), newUnit('Lancer')];
    b.id = a.id;
    p.components.push(a, b);
    const file = join(base, PROJECT_FILE);
    await writeFile(file, JSON.stringify(p));
    await expect(readProjectAt(file)).rejects.toThrow(/“Guard” and “Lancer” have the same hidden number/);
    expect(await readdir(base)).toEqual([PROJECT_FILE]);
  });

  it('two changes by other programs in a row are both kept beside it', async () => {
    const named = (n: string) => newProject(n, 'T');
    const file = join(base, PROJECT_FILE);
    let expected = (await writeProjectFileAtomic(base, named('Mine'))).stamp;
    const kept: string[] = [];
    for (const theirs of ['Theirs', 'Theirs again']) {
      await writeFile(file, JSON.stringify(named(theirs)));
      const saved = await writeProjectFileAtomic(base, named('Mine'), { expected });
      expected = saved.stamp;
      const copy = JSON.parse(await readFile(join(base, saved.keptAside!), 'utf8')) as { properties: { name: string } };
      expect(copy.properties.name).toBe(theirs);
      kept.push(saved.keptAside!);
    }
    expect(new Set(kept).size).toBe(2);
    // Nothing changed since: nothing more is kept.
    expect((await writeProjectFileAtomic(base, named('Mine'), { expected })).keptAside).toBeUndefined();
    expect((await readProjectAt(file)).project.properties.name).toBe('Mine');
  });
});

describe('a save that fails after another program changed the file', () => {
  it('keeps that version once however often it is tried, and names it when it works', async () => {
    const named = (n: string) => newProject(n, 'T');
    const file = join(base, PROJECT_FILE);
    const { stamp: expected } = await writeProjectFileAtomic(base, named('Mine'));
    await writeFile(file, JSON.stringify(named('Theirs')));
    // Stands for a backup another program holds: the save stops after the changed file was kept.
    await mkdir(join(base, `${PROJECT_FILE}.bak`, 'x'), { recursive: true });
    const copies = async () => (await readdir(base)).filter((n) => n.includes('.changed-'));
    for (let i = 0; i < 3; i++) await expect(writeProjectFileAtomic(base, named('Mine'), { expected })).rejects.toThrow();
    const [kept, ...more] = await copies();
    expect(more).toEqual([]);
    expect(await readFile(join(base, kept!), 'utf8')).toBe(await readFile(file, 'utf8'));
    // Changed again meanwhile: that version is another, and both are kept.
    await writeFile(file, JSON.stringify(named('Theirs again')));
    await expect(writeProjectFileAtomic(base, named('Mine'), { expected })).rejects.toThrow();
    expect(await copies()).toHaveLength(2);
    await rm(join(base, `${PROJECT_FILE}.bak`), { recursive: true });
    const saved = await writeProjectFileAtomic(base, named('Mine'), { expected });
    expect(await copies()).toHaveLength(2);
    expect(await readFile(join(base, saved.keptAside!), 'utf8')).toContain('Theirs again');
  });
});

describe('a save that cannot be written', () => {
  const failed = (dir: string) => writeProjectFileAtomic(dir, newProject('Mine', 'T')).then(() => '', async (e: unknown) => (await saveFailure(dir, e)).message);

  it('into a folder deleted or on a drive that is gone says so, and saves again once it is back', async () => {
    const dir = join(base, 'project');
    await mkdir(dir);
    await createProjectFiles(dir, newProject('Mine', 'T'));
    await rename(dir, join(base, 'away'));
    expect(await failed(dir)).toMatch(/^Not saved: the project folder “.*project” is not there any more.*Put it back, then try again\. Your changes are kept/);
    expect(await readdir(base)).toEqual(['away']);
    await rename(join(base, 'away'), dir);
    expect(await failed(dir)).toBe('');
  });

  it('on a full disk or into a folder that is read-only says that; another failure is passed on', async () => {
    const real = await vi.importActual<typeof import('node:fs/promises')>('node:fs/promises');
    const fail = (code: string) =>
      vi.mocked(fsp.open).mockImplementation(async (path, flags, mode) => {
        if (flags === 'w') throw Object.assign(new Error(`${code}: simulated`), { code });
        return real.open(path, flags, mode);
      });
    fail('ENOSPC');
    expect(await failed(base)).toMatch(/^Not saved: the disk is full\./);
    fail('EROFS');
    expect(await failed(base)).toMatch(/^Not saved: the project folder “.*” is on a disk that can only be read\. Copy the folder to another place and open the project there, then try again\./);
    fail('EACCES');
    expect(await failed(base)).toMatch(process.platform === 'win32' ? /^Not saved: the project folder “.*” cannot be written to\./ : /^Not saved: 5CAM is not allowed to write to the project folder “.*”\./);
    fail('EBUSY');
    expect(await failed(base)).toMatch(/^Not saved: another program is using the project file in “.*”\. Close that program, then try again\./);
    fail('EMFILE');
    expect(await failed(base)).toBe('EMFILE: simulated');
    expect(await readdir(base)).toEqual([]);
  });
});
