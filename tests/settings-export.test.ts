/**
 * Settings and export: settings errors and atomic
 * writes, the export folder remembered only after success and reused
 * without asking, recent projects, the frozen project handed
 * back by an export, and the export's own failure handling.
 */

import { describe, expect, it, vi } from 'vitest';
import { chmod, mkdir, mkdtemp, readdir, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { SettingsStore, RECENT_LIMIT } from '../src/main/settingsStore';
import { runExport, type ExportConflictReport, type ExportDeps } from '../src/main/exportRun';
import { modFolderName } from '../src/core/exportNames';
import { loadProject } from '../src/core/migrate';
import { writeModToDisk } from '../src/core/write';
import { fakeBuildResult } from './support/fakeBuild';
import type { ModProject } from '../src/core/types';

const exampleDir = join(__dirname, 'fixtures/examples/atlantis');
const canChmod = process.platform !== 'win32' && process.getuid?.() !== 0;

async function withDir(fn: (dir: string) => Promise<void>) {
  const dir = await mkdtemp(join(tmpdir(), '5cam-s-'));
  try {
    await fn(dir);
  } finally {
    await chmod(dir, 0o755).catch(() => undefined);
    await rm(dir, { recursive: true, force: true });
  }
}

async function example(): Promise<ModProject> {
  return loadProject(JSON.parse(await readFile(join(exampleDir, 'project.5cam.json'), 'utf8')));
}

describe('the settings file', () => {
  it('logs a damaged file instead of failing silently, and writes atomically', () =>
    withDir(async (dir) => {
      const file = join(dir, 'settings.json');
      const logs: string[] = [];
      const store = new SettingsStore(file, (m) => logs.push(m));
      expect(store.getLastExportDir()).toBeUndefined();
      expect(logs).toEqual([]); // a missing file is normal

      await writeFile(file, '{broken', 'utf8');
      expect(store.read()).toEqual({});
      expect(logs.some((l) => /damaged/.test(l))).toBe(true);

      expect(store.setLastExportDir('/MODS')).toBe(true);
      expect(store.getLastExportDir()).toBe('/MODS');
      expect((await readdir(dir)).sort()).toEqual(['settings.json', 'settings.json.damaged']); // no temp left behind
    }));

  it('takes from a damaged file what is whole in it, and keeps that file aside once', () =>
    withDir(async (dir) => {
      const file = join(dir, 'settings.json');
      const store = new SettingsStore(file, () => undefined);
      store.setLastExportDir('C:\\Games\\"My" MODS');
      store.addRecent('/p/old', 'Old');
      store.addRecent('/p/new', 'New {1}');
      const whole = await readFile(file, 'utf8');
      const all = { lastExportDir: 'C:\\Games\\"My" MODS', recentProjects: [{ dir: '/p/new', name: 'New {1}' }, { dir: '/p/old', name: 'Old' }] };
      // Cut short at the end, and in the middle of a folder's name: that one is no folder, and is left out.
      const cuts: [string, typeof all][] = [
        [whole.slice(0, -4), all],
        [whole.slice(0, whole.indexOf('/p/old') + 3), { ...all, recentProjects: all.recentProjects.slice(0, 1) }],
      ];
      for (const [damaged, left] of cuts) {
        await writeFile(file, damaged);
        expect(store.read()).toEqual(left);
        store.addRecent('/p/next', 'Next');
        expect(JSON.parse(await readFile(file, 'utf8'))).toEqual({ ...left, recentProjects: [{ dir: '/p/next', name: 'Next' }, ...left.recentProjects] });
        expect(await readFile(`${file}.damaged`, 'utf8')).toBe(damaged);
        expect((await readdir(dir)).sort()).toEqual(['settings.json', 'settings.json.damaged']);
      }
      // JSON that holds no settings is damaged too; an empty file is not worth the kept copy's place.
      await writeFile(file, '[1]');
      store.setLastExportDir('/MODS');
      expect(await readFile(`${file}.damaged`, 'utf8')).toBe('[1]');
      await writeFile(file, '');
      store.setLastExportDir('/MODS');
      expect(await readFile(`${file}.damaged`, 'utf8')).toBe('[1]');
    }));

  it('gives back what a newer version put in the file, whatever this one changes', () =>
    withDir(async (dir) => {
      const file = join(dir, 'settings.json');
      const newer = {
        language: 'fr',
        window: { width: 1400 },
        theme: 'sepia',
        lastExportDir: '/MODS',
        recentProjects: [{ dir: '/p/a', name: 'A', pinned: true }, { dir: '/p/b', name: 'B' }],
        exports: [{ modDir: '/MODS/A', projectDir: '/p/a', when: 5 }],
        importDirs: { recording: '/sounds' },
      };
      await writeFile(file, JSON.stringify(newer));
      const store = new SettingsStore(file, () => undefined);
      expect(store.theme()).toBe('system');
      store.setZipDir('/zips');
      store.addRecent('/p/b', 'B');
      store.renameRecent('/p/a', 'A 2');
      store.recordExport('/MODS/B', '/p/b');
      store.setImportDir('picture', '/pics');
      expect(JSON.parse(await readFile(file, 'utf8'))).toEqual({
        ...newer,
        zipDir: '/zips',
        recentProjects: [{ dir: '/p/b', name: 'B' }, { dir: '/p/a', name: 'A 2', pinned: true }],
        exports: [{ modDir: '/MODS/B', projectDir: '/p/b' }, newer.exports[0]],
        importDirs: { recording: '/sounds', picture: '/pics' },
      });
      store.addRecent('/p/a', 'A 3');
      expect(JSON.parse(await readFile(file, 'utf8'))).toMatchObject({ recentProjects: [{ dir: '/p/a', name: 'A 3', pinned: true }, { dir: '/p/b' }] });
      // What is chosen here takes its place, and a choice taken back goes.
      store.setTheme('dark');
      store.setZipDir(undefined);
      const now = JSON.parse(await readFile(file, 'utf8')) as object;
      expect(now).toMatchObject({ theme: 'dark', language: 'fr' });
      expect(now).not.toHaveProperty('zipDir');
    }));

  it('leaves a longer list of recent projects of another version whole, and shows as many as it does', () =>
    withDir(async (dir) => {
      const file = join(dir, 'settings.json');
      const many = Array.from({ length: RECENT_LIMIT + 4 }, (_, i) => ({ dir: `/p/${i}`, name: `Mod ${i}` }));
      await writeFile(file, JSON.stringify({ recentProjects: many }));
      const store = new SettingsStore(file, () => undefined);
      expect(store.recentProjects()).toEqual(many.slice(0, RECENT_LIMIT));
      store.addRecent('/p/2', 'Mod 2');
      const list = (JSON.parse(await readFile(file, 'utf8')) as { recentProjects: { dir: string }[] }).recentProjects.map((p) => p.dir);
      expect(list).toEqual(['/p/2', ...many.map((p) => p.dir).filter((d) => d !== '/p/2')]);
    }));

  it('replaces nothing it could not read or keep aside', () =>
    withDir(async (dir) => {
      const logs: string[] = [];
      // A folder of that name cannot be read as a file, whoever asks.
      const file = join(dir, 'settings.json');
      await mkdir(file);
      const store = new SettingsStore(file, (m) => logs.push(m));
      expect(store.setLastExportDir('/MODS')).toBe(false);
      expect(logs.some((l) => /could not be read/.test(l))).toBe(true);
      await rm(file, { recursive: true });
      await writeFile(file, '{ "lastExportDir": "/MODS", ');
      await mkdir(`${file}.damaged`);
      expect(store.setLastExportDir('/other')).toBe(false);
      expect(await readFile(file, 'utf8')).toBe('{ "lastExportDir": "/MODS", ');
    }));

  it.skipIf(!canChmod)('leaves a settings file it has no permission to read as it is', () =>
    withDir(async (dir) => {
      const file = join(dir, 'settings.json');
      const store = new SettingsStore(file, () => undefined);
      store.setLastExportDir('/MODS');
      store.addRecent('/p/old', 'Old');
      const before = await readFile(file, 'utf8');
      await chmod(file, 0o000);
      store.addRecent('/p/new', 'New');
      expect(store.setLastExportDir('/other')).toBe(false);
      await chmod(file, 0o600);
      expect(await readFile(file, 'utf8')).toBe(before);
    }));

  it.skipIf(!canChmod)('reports (and logs) a write that fails', () =>
    withDir(async (dir) => {
      const logs: string[] = [];
      const store = new SettingsStore(join(dir, 'settings.json'), (m) => logs.push(m));
      await chmod(dir, 0o555);
      expect(store.setLastExportDir('/MODS')).toBe(false);
      expect(logs.some((l) => /could not be written/.test(l))).toBe(true);
    }));
});

describe('recent projects', () => {
  it('keeps the newest first, once each, up to the limit, and can rename and remove', () =>
    withDir(async (dir) => {
      const store = new SettingsStore(join(dir, 'settings.json'), () => undefined);
      for (let i = 0; i < RECENT_LIMIT + 2; i++) store.addRecent(`/p/${i}`, `Mod ${i}`);
      store.addRecent('/p/3', 'Mod 3');
      const list = store.recentProjects();
      expect(list).toHaveLength(RECENT_LIMIT);
      expect(list[0]).toEqual({ dir: '/p/3', name: 'Mod 3' });
      expect(list.filter((p) => p.dir === '/p/3')).toHaveLength(1);
      store.renameRecent('/p/3', 'Renamed');
      expect(store.recentProjects()[0]!.name).toBe('Renamed');
      store.removeRecent('/p/3');
      expect(store.isRecent('/p/3')).toBe(false);
    }));
});

function deps(over: Partial<ExportDeps> & { picks?: (string | null)[] } = {}) {
  const remembered: string[] = [];
  const asked: number[] = [];
  const picks = over.picks ?? [];
  const d: ExportDeps = {
    session: { wrote: () => undefined },
    remembered: () => undefined,
    pick: async () => {
      asked.push(1);
      return picks.shift() ?? null;
    },
    remember: (dir) => void remembered.push(dir),
    ...over,
  };
  return { d, remembered, asked };
}

describe('where a MODS-folder export goes', () => {
  it('remembers a picked folder only after the export worked', () =>
    withDir(async (dir) => {
      // A folder that cannot be written: the export fails, nothing is remembered.
      const blocked = join(dir, 'blocked');
      await writeFile(blocked, 'a file, not a folder');
      const failing = deps({ picks: [blocked] });
      await expect(runExport(failing.d, exampleDir, await example(), 'local-test')).rejects.toThrow();
      expect(failing.remembered).toEqual([]);

      const good = join(dir, 'MODS');
      await mkdir(good);
      const ok = deps({ picks: [good] });
      const report = await runExport(ok.d, exampleDir, await example(), 'local-test');
      expect((report as { modDir: string }).modDir.startsWith(good)).toBe(true);
      expect(ok.remembered).toEqual([good]);
    }));

  it('exports to the remembered folder without asking, and cancelling asks nothing to be remembered', () =>
    withDir(async (dir) => {
      const { d, asked } = deps({ remembered: () => dir });
      const report = await runExport(d, exampleDir, await example(), 'no-art-test');
      expect(asked).toEqual([]);
      expect((report as { modDir: string }).modDir.startsWith(dir)).toBe(true);

      const cancel = deps({ picks: [null] });
      expect(await runExport(cancel.d, exampleDir, await example(), 'local-test')).toBeNull();
      expect(cancel.remembered).toEqual([]);
    }));
});

it('an export is timed from when its folders are chosen, for a mod that worked and one that did not', () =>
  withDir(async (dir) => {
    const logged = vi.spyOn(console, 'info').mockImplementation(() => undefined);
    const now = vi.spyOn(Date, 'now');
    let clock = 1_000;
    now.mockImplementation(() => clock);
    const minute = async (folder: string) => {
      clock += 60_000;
      return folder;
    };
    try {
      let begun = 0;
      const { d } = deps({ pick: () => minute(dir), begun: () => void (begun = clock) });
      await runExport(d, exampleDir, await example(), 'no-art-test');
      expect(begun).toBe(61_000);
      expect((JSON.parse(String(logged.mock.calls[0]![0]).replace('[fivecam] ', '')) as { durationMs: number }).durationMs).toBe(0);
    } finally {
      logged.mockRestore();
      now.mockRestore();
    }
  }));

describe('a first export that finds something in the way', () => {
  const inTheWay = async (mods: string) => {
    const project = await example();
    await mkdir(join(mods, modFolderName(project.properties)), { recursive: true });
    await writeFile(join(mods, modFolderName(project.properties), 'mine.txt'), 'mine');
    return project;
  };
  const discard = (path: string) => rm(path, { recursive: true });

  it('goes to the folder picked for it once the user agrees, asking for no folder again, and remembers it only then', () =>
    withDir(async (dir) => {
      const project = await inTheWay(dir);
      const { d, asked, remembered } = deps({ picks: [dir, join(dir, 'elsewhere')], discard });
      const stopped = (await runExport(d, exampleDir, project, 'no-art-test')) as ExportConflictReport;
      expect(remembered).toEqual([]);
      // Changed after the question: asked about again, and that answer still means the same folder.
      await writeFile(join(stopped.conflict.items[0]!.path, 'more.txt'), 'mine too');
      const again = (await runExport(d, exampleDir, project, 'no-art-test', { replace: stopped.conflict.fingerprint })) as ExportConflictReport;
      expect(again.conflict.items).toEqual(stopped.conflict.items);
      expect(remembered).toEqual([]);
      const report = await runExport(d, exampleDir, project, 'no-art-test', { replace: again.conflict.fingerprint });
      expect((report as { modDir: string }).modDir).toBe(stopped.conflict.items[0]!.path);
      expect(asked).toHaveLength(1);
      expect(remembered).toEqual([dir]);
    }));

  it('an export started afresh after Cancel asks for the folder again', () =>
    withDir(async (dir) => {
      const project = await inTheWay(dir);
      const { d, asked, remembered } = deps({ picks: [dir, null], discard });
      await runExport(d, exampleDir, project, 'no-art-test');
      expect(await runExport(d, exampleDir, project, 'no-art-test')).toBeNull();
      expect(asked).toHaveLength(2);
      expect(remembered).toEqual([]);
    }));
});

describe('an export hands back the project with frozen identities', () => {
  it('freezes identities for the build and returns them, leaving the input alone', () =>
    withDir(async (dir) => {
      const project = await example();
      const first = project.components[0]!;
      delete (first as { dbName?: string }).dbName;
      const { d } = deps({ remembered: () => dir });
      const report = await runExport(d, exampleDir, project, 'no-art-test');
      expect((report as { project: ModProject }).project.components[0]!.dbName).toBeTruthy();
      expect((project.components[0] as { dbName?: string }).dbName).toBeUndefined();
    }));
});

const fakeResult = (folderName: string) => fakeBuildResult(folderName, 'x');

describe('export failure handling', () => {
  it.skipIf(!canChmod)('a backup that cannot be cleaned up does not fail a successful export', () =>
    withDir(async (dir) => {
      await writeModToDisk(fakeResult('Mod'), dir);
      // Make the previous export's SQL folder undeletable: it becomes the backup.
      await chmod(join(dir, 'Mod', 'SQL'), 0o555);
      try {
        const modDir = await writeModToDisk(fakeResult('Mod'), dir);
        expect(modDir).toBe(join(dir, 'Mod'));
        expect(await readFile(join(modDir, 'SQL', 'A.sql'), 'utf8')).toBe('x');
        // The next export removes the backup it left, as this mod's scratch.
        await chmod(join(dir, (await readdir(dir)).find((n) => n.startsWith('Mod.5cam-bak-'))!, 'SQL'), 0o755);
        await writeModToDisk(fakeResult('Mod'), dir);
        expect(await readdir(dir)).toEqual(['Mod']);
      } finally {
        for (const n of await readdir(dir)) await chmod(join(dir, n, 'SQL'), 0o755).catch(() => undefined);
      }
    }));

  it.skipIf(!canChmod)('a folder it may not write to is said to be that, not one in use, and keeps its error code', () =>
    withDir(async (dir) => {
      await chmod(dir, 0o555);
      const err = (await writeModToDisk(fakeResult('Mod'), dir).then(
        () => null,
        (e: unknown) => e
      )) as (Error & { code?: string }) | null;
      expect(err).toBeInstanceOf(Error);
      expect(err!.message).toMatch(/^5CAM is not allowed to write to “.*”\. .*\nThe system said: EACCES/);
      expect(err!.message.split('\n')[0]).toContain(`“${dir}”`);
      expect(err!.message).not.toMatch(/in use|Close Civilization/);
      expect(err!.code).toBe('EACCES');
    }));

  it.skipIf(!canChmod)('a folder for the zip it may not write to leads to another folder for the zip', () =>
    withDir(async (dir) => {
      await mkdir(join(dir, 'out'));
      await mkdir(join(dir, 'zips'));
      await chmod(join(dir, 'zips'), 0o555);
      const zipped = (to: string) => writeModToDisk(fakeResult('Mod'), join(dir, 'out'), { zip: new Uint8Array([1]), zipDir: to }).then(() => '', (e: Error) => e.message.split('\n')[0]);
      expect(await zipped(join(dir, 'zips'))).toBe(`5CAM is not allowed to write to “${join(dir, 'zips')}”. Check that it is not read-only and that your account may change it, or choose another folder for the zip under Export options, then export again.`);
      expect(await zipped(join(dir, 'gone'))).toMatch(/^$|^The zip could not be written to/);
      await chmod(join(dir, 'zips'), 0o755);
    }));
});
