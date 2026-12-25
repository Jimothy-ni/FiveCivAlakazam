/**
 * The files a save may touch besides the project file: pictures and recordings only a kept copy still uses, the
 * originals of older formats, and what is left when a save or an export goes wrong.
 */
import { afterEach, describe, expect, it, vi } from 'vitest';
import { existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, statSync, utimesSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

/** A disk that keeps no time of change apart from the time of writing. */
const plainDisk = vi.hoisted(() => ({ on: false }));
vi.mock('node:fs/promises', async (importOriginal) => {
  const real = await importOriginal<typeof import('node:fs/promises')>();
  const stat = async (path: string) => {
    const info = await real.stat(path);
    return plainDisk.on ? Object.assign(info, { ctimeMs: info.mtimeMs }) : info;
  };
  return { ...real, stat };
});

import { newBuilding, newProject } from '../src/core/factory';
import { buildMod } from '../src/core/build';
import { freezeDatabaseIds } from '../src/core/migrate';
import type { ArtAsset, ModProject } from '../src/core/types';
import { createProjectFiles, fileStamp, PROJECT_FILE, readProjectAt, removeUnreferencedAssets, writeProjectFileAtomic } from '../src/main/projectFiles';
import { runExport, type ExportDeps } from '../src/main/exportRun';
import { inspectSources } from '../src/main/inspectSources';
import { inspectModinfo } from '../src/core/inspect';
import { closeQuestionText } from '../src/main/closeGuard';
import { classifyError } from '../src/main/diagnostics';
import { workerReply } from '../src/main/workerCall';
import { dependenciesInstalled, lockfileProblem, nodeIsAtLeast } from '../scripts/ensure-deps.mjs';
import { png } from './support/media';

const made: string[] = [];
afterEach(() => made.splice(0).forEach((d) => rmSync(d, { recursive: true, force: true })));
const temp = () => {
  const d = mkdtempSync(join(tmpdir(), '5cam-kept-'));
  made.push(d);
  return d;
};
const image = (id: string, originalName = `${id}.png`): ArtAsset => ({ id, fileName: `${id}.png`, originalName, width: 64, height: 64 });
const using = (id: string): ModProject => ({ ...newProject('P', 'me'), components: [{ ...newBuilding('Hall'), id: 'b', assets: { icon: id } }], assets: [image(id)] });
const WAV = 'studio-01234567-89ab-cdef-0123-456789abcdef.wav';

describe('the clean-up after a save', () => {
  const folder = () => {
    const dir = temp();
    mkdirSync(join(dir, 'assets'));
    writeFileSync(join(dir, 'assets', 'old.png'), 'x');
    writeFileSync(join(dir, 'assets', WAV), 'x');
    return dir;
  };
  const now: ModProject = { ...newProject('P', 'me'), assets: [image('old')] };

  it('deletes what neither the project nor a kept copy uses', async () => {
    const dir = folder();
    writeFileSync(join(dir, `${PROJECT_FILE}.bak`), JSON.stringify(newProject('P', 'me')));
    expect((await removeUnreferencedAssets(dir, now)).sort()).toEqual(['old.png', WAV]);
  });

  it.each([
    ['cannot be read', (path: string) => mkdirSync(path)], // reading a folder fails as a file another program holds does
    ['is damaged', (path: string) => writeFileSync(path, `{ "assets": [{ "fileName": "${WAV}"`)],
    ['is not a whole project', (path: string) => writeFileSync(path, '{"assets":{}}')],
  ])('deletes nothing while a kept copy %s, since what it uses is not known', async (_, make) => {
    for (const suffix of ['.bak', '.damaged-2026-01-01T00-00-00-000Z', '.changed-2026-01-01T00-00-00-000Z', '.format13', '.format13-2']) {
      const dir = folder();
      make(join(dir, PROJECT_FILE + suffix));
      const stoppedBy: string[] = [];
      expect(await removeUnreferencedAssets(dir, now, undefined, stoppedBy), suffix).toEqual([]);
      // Named for the user, but for the backup, which the next save writes afresh.
      expect(stoppedBy, suffix).toEqual(suffix === '.bak' ? [] : [PROJECT_FILE + suffix]);
      expect(readdirSync(join(dir, 'assets')).sort(), suffix).toEqual(['old.png', WAV]);
    }
  });

  it('looks again at a copy changed a moment ago, though its size and time are the same: FAT counts in steps of two seconds', async () => {
    const dir = folder();
    const copy = join(dir, 'my copy.json');
    const same = (id: string) => {
      writeFileSync(copy, JSON.stringify(using(id)));
      utimesSync(copy, second, second);
    };
    const second = new Date(Math.floor(Date.now() / 1000) * 1000);
    // However long this computer takes over it.
    const clock = vi.spyOn(Date, 'now').mockReturnValue(second.getTime() + 1_500);
    plainDisk.on = true;
    try {
      same('abc');
      expect(await removeUnreferencedAssets(dir, now)).toEqual(['old.png', WAV]);
      writeFileSync(join(dir, 'assets', 'old.png'), 'x');
      same('old');
      expect(await removeUnreferencedAssets(dir, now)).toEqual([]);
    } finally {
      plainDisk.on = false;
      clock.mockRestore();
    }
  });

  it.skipIf(process.platform === 'win32')('and at one given back an older time', async () => {
    const dir = folder();
    const copy = join(dir, 'my copy.json');
    const old = new Date(Date.now() - 3_600_000);
    const later = vi.spyOn(Date, 'now');
    const same = (id: string) => {
      writeFileSync(copy, JSON.stringify(using(id)));
      utimesSync(copy, old, old);
      // A minute on: long enough ago to be remembered.
      later.mockReturnValue(statSync(copy).ctimeMs + 60_000);
    };
    try {
      same('abc');
      expect(await removeUnreferencedAssets(dir, now)).toEqual(['old.png', WAV]);
      writeFileSync(join(dir, 'assets', 'old.png'), 'x');
      same('old');
      expect(await removeUnreferencedAssets(dir, now)).toEqual([]);
    } finally {
      later.mockRestore();
    }
  });

  it('names no copy when nothing unused is kept because of it', async () => {
    const dir = folder();
    rmSync(join(dir, 'assets', WAV));
    // The user's own picture: no record names it.
    writeFileSync(join(dir, 'assets', 'mine.png'), 'x');
    writeFileSync(join(dir, `${PROJECT_FILE}.damaged-2026-01-01T00-00-00-000Z`), '{');
    const stoppedBy: string[] = [];
    expect(await removeUnreferencedAssets(dir, using('old'), undefined, stoppedBy)).toEqual([]);
    expect(stoppedBy).toEqual([]);
  });

  it('keeps a picture only the second original of a format uses', async () => {
    const dir = folder();
    writeFileSync(join(dir, `${PROJECT_FILE}.format13`), JSON.stringify(newProject('P', 'me')));
    writeFileSync(join(dir, `${PROJECT_FILE}.format13-2`), JSON.stringify(using('old')));
    expect(await removeUnreferencedAssets(dir, now)).toEqual([WAV]);
  });
});

describe('the original of an older format', () => {
  const old = (name: string) => JSON.stringify({ ...newProject(name, 'me'), formatVersion: 13 });

  it('is kept for every such file put in the folder, under the name the notice gave', async () => {
    const dir = temp();
    const file = join(dir, PROJECT_FILE);
    const copies: string[] = [];
    // The third is the first again: it is kept already.
    for (const name of ['First old', 'Second old', 'First old']) {
      const text = name === 'First old' ? (copies[0] ? readFileSync(join(dir, copies[0]), 'utf8') : old(name)) : old(name);
      writeFileSync(file, text);
      const opened = await readProjectAt(file);
      copies.push(opened.upgraded!.copy);
      const { stamp } = await writeProjectFileAtomic(dir, opened.project, { expected: opened.stamp });
      await writeProjectFileAtomic(dir, opened.project, { expected: stamp, ours: true });
      expect(readFileSync(join(dir, copies.at(-1)!), 'utf8')).toBe(text);
    }
    expect(copies).toEqual(['', '-2', ''].map((n) => `${PROJECT_FILE}.format13${n}`));
  });

  it('a file from a newer app names the latest original this version can open', async () => {
    const dir = temp();
    writeFileSync(join(dir, PROJECT_FILE), JSON.stringify({ ...newProject('New', 'me'), formatVersion: 9999 }));
    for (const n of ['.format9', '.format13', '.format13-2']) writeFileSync(join(dir, PROJECT_FILE + n), old(n));
    await expect(readProjectAt(join(dir, PROJECT_FILE))).rejects.toThrow(`kept beside it as ${PROJECT_FILE}.format13-2;`);
  });

  it('the stamp is of the bytes that were loaded, and a backup opened instead has none', async () => {
    const dir = temp();
    const file = join(dir, PROJECT_FILE);
    await createProjectFiles(dir, newProject('A', 'me'));
    expect((await readProjectAt(file)).stamp).toBe(await fileStamp(file));
    await writeProjectFileAtomic(dir, newProject('B', 'me'));
    rmSync(file);
    expect((await readProjectAt(file)).stamp).toBeNull();
  });
});

describe('a new project that could not be written', () => {
  it('leaves the folder empty, so trying again is not refused', async () => {
    const dir = temp();
    const bad = newProject('A', 'me') as ModProject & { self?: unknown };
    bad.self = bad;
    await expect(createProjectFiles(dir, bad)).rejects.toThrow();
    expect(readdirSync(dir)).toEqual([]);
    await createProjectFiles(dir, newProject('A', 'me'));
    expect(existsSync(join(dir, PROJECT_FILE))).toBe(true);
  });
});

describe('an export', () => {
  it('asks about another copy of the project whose file an editor marked with its encoding', async () => {
    const root = temp();
    const project = newProject('Twice', 'me');
    const mods = join(root, 'MODS');
    mkdirSync(mods);
    const from: Record<string, string> = {};
    const deps: ExportDeps = {
      session: { wrote: () => undefined },
      remembered: () => mods,
      pick: () => Promise.resolve(null),
      remember: () => undefined,
      exportedFrom: (modDir) => from[modDir],
      recordExport: (modDir, dir) => void (from[modDir] = dir),
    };
    const [one, two] = [join(root, 'one'), join(root, 'two')];
    for (const dir of [one, two]) await createProjectFiles(dir, project);
    writeFileSync(join(one, PROJECT_FILE), `\uFEFF${JSON.stringify(project)}`);
    await runExport(deps, one, project, 'modsFolder');
    expect(await runExport(deps, two, project, 'modsFolder')).toHaveProperty('conflict');
  });

  it('names a picture as the user knows it, and the item it is for, in warnings and errors', () => {
    const project = freezeDatabaseIds({ ...using('x1'), assets: [image('x1', 'my hall.png')] });
    const icon = Buffer.from(png(100, 60));
    expect(buildMod(project, () => icon).warnings.map((w) => w.message).join('\n')).toContain('my hall.png is 100×60, not square');
    expect(() => buildMod(project, () => Buffer.from('nothing'))).toThrow(/“my hall\.png”.*“Hall”/);
  });

  it('a permission or disk error of the worker keeps its code for the log', async () => {
    const reply = await workerReply(Promise.reject(Object.assign(new Error('no'), { code: 'EACCES' })));
    expect(classifyError(reply)).toBe('EACCES');
  });

  it('closing the window meanwhile says it is the export that is awaited', () => {
    expect(closeQuestionText('slow', true).message).toMatch(/exported/);
    expect(closeQuestionText('slow').message).toMatch(/Saving/);
  });
});

describe('looking inside a mod', () => {
  it('finds a file whose folder differs in letter case, and says when only the start of one was read', async () => {
    const dir = temp();
    mkdirSync(join(dir, 'lua'));
    writeFileSync(join(dir, 'lua', 'main.lua'), `Events.TurnStart.Add(function() end)\n${'-- x\n'.repeat(20_000)}`);
    const manifest = join(dir, 'a.modinfo');
    writeFileSync(manifest, '<Mod id="a" version="1"><Properties><Name>A</Name></Properties><Files><File md5="0" import="1">Lua/Main.lua</File></Files></Mod>');
    const report = inspectModinfo(readFileSync(manifest, 'utf8'));
    await inspectSources(manifest, report);
    expect(report.warnings.join('\n')).not.toMatch(/did not look into/);
    expect(report.notes.join('\n')).toMatch(/Only the start of 1 long file was/);
    writeFileSync(join(dir, 'lua', 'second.lua'), `Events.TurnStart.Add(function() end)\n${'-- x\n'.repeat(20_000)}`);
    const two = inspectModinfo(readFileSync(manifest, 'utf8').replace('</Files>', '<File md5="0" import="1">Lua/Second.lua</File></Files>'));
    await inspectSources(manifest, two);
    expect(two.notes.join('\n')).toMatch(/Only the start of 2 long files was looked at .* about them/);
  });
});

describe('setup', () => {
  it('sees a dependency an update added or moved on, and takes a nightly Node by its number', () => {
    const dir = temp();
    const install = (name: string, version: string) => {
      mkdirSync(join(dir, 'node_modules', name), { recursive: true });
      writeFileSync(join(dir, 'node_modules', name, 'package.json'), JSON.stringify({ version }));
    };
    const locked = (a: string) => writeFileSync(join(dir, 'package-lock.json'), JSON.stringify({ packages: { 'node_modules/a': { version: a } } }));
    writeFileSync(join(dir, 'package.json'), JSON.stringify({ dependencies: { a: '^1' }, devDependencies: { b: '^1' } }));
    locked('1.0.0');
    install('a', '1.0.0');
    expect(dependenciesInstalled(dir)).toBe(false);
    install('b', '1.0.0');
    expect(dependenciesInstalled(dir)).toBe(true);
    locked('1.1.0');
    expect(dependenciesInstalled(dir)).toBe(false);
    expect(nodeIsAtLeast('24.0.0-nightly20250101', '22.18')).toBe(true);
    expect(nodeIsAtLeast('20.0.0', '22.18')).toBe(false);
  });

  it('says that package-lock.json is damaged, and is content with a whole one or none', () => {
    const dir = temp();
    expect(lockfileProblem(dir)).toBeNull();
    const whole = JSON.stringify({ lockfileVersion: 3, packages: { '': {}, 'node_modules/a': { version: '1.0.0' } } });
    for (const [text, good] of [[whole, true], [whole.slice(0, 40), false], ['', false], ['null', false], ['{}', false]] as const) {
      writeFileSync(join(dir, 'package-lock.json'), text);
      expect(lockfileProblem(dir) === null, text).toBe(good);
    }
    expect(lockfileProblem(dir)).toMatch(/^package-lock\.json is damaged/);
  });
});
