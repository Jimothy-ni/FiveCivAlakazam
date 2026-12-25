/** "Zip to share" into a folder of the person's choice: the zip goes there, the mod stays in the build folder, both or neither. */
import { afterEach, describe, expect, it, vi } from 'vitest';
import { cp, mkdir, mkdtemp, readdir, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { newProject, newUnit } from '../src/core/factory';
import { exportFolderNote, firstStepAfterExport, getExportProfile } from '../src/core/exportProfiles';
import { zipArchive } from '../src/core/vendor/modules/zip';
import { ExportConflictError, writeModToDisk } from '../src/core/write';
import { runExport, zipFolderChoice, type ExportConflictReport, type ExportDeps } from '../src/main/exportRun';
import { createProjectFiles } from '../src/main/projectFiles';
import { Session } from '../src/main/session';
import { SettingsStore } from '../src/main/settingsStore';
import { FAKE_MOD_ID, fakeBuildResult } from './support/fakeBuild';

const full = vi.hoisted(() => ({ at: '' }));
vi.mock('node:fs/promises', async (original) => {
  const real = await original<typeof import('node:fs/promises')>();
  const { openThrough } = await import('./support/powerCut');
  return { ...real, open: openThrough(real, (path, data) => (full.at && String(path).includes(full.at)
    ? Promise.reject(Object.assign(new Error('ENOSPC: no space left on device, write'), { code: 'ENOSPC', syscall: 'write' }))
    : real.writeFile(path, data))) };
});

const FOLDER = 'My Mod (v 1)';
const ZIP = `${FOLDER}.zip`;
let root = '';
async function folders() {
  root = await mkdtemp(join(tmpdir(), '5cam-zip-'));
  const [build, desk] = [join(root, 'build'), join(root, 'desk')];
  await mkdir(build);
  await mkdir(desk);
  return { build, desk };
}
afterEach(async () => {
  if (root) await rm(root, { recursive: true, force: true });
  root = '';
});
const zipOf = (body: string) => zipArchive(fakeBuildResult(FOLDER, body).files, FOLDER);
const write = (build: string, desk: string, body: string) => writeModToDisk(fakeBuildResult(FOLDER, body), build, { zip: zipOf(body), zipDir: desk, modId: FAKE_MOD_ID });

describe('the zip in a folder of its own', () => {
  it('goes there and nowhere else, and a second export replaces it, leaving no scratch', async () => {
    const { build, desk } = await folders();
    await write(build, desk, 'old');
    const old = await readFile(join(desk, ZIP));
    // What a cut-off export left there of this mod goes; a file of the person's own stays.
    await writeFile(join(desk, `${ZIP}.5cam-tmp-0123abcd`), old);
    await writeFile(join(desk, 'holiday.zip'), 'mine');
    await write(build, desk, 'new');
    expect(await readdir(build)).toEqual([FOLDER]);
    expect((await readdir(desk)).sort()).toEqual([ZIP, 'holiday.zip']);
    expect(await readFile(join(desk, ZIP))).not.toEqual(old);
  });

  it('stops at another file of that name there, with nothing written', async () => {
    const { build, desk } = await folders();
    await writeFile(join(desk, ZIP), 'my own archive');
    const err: unknown = await write(build, desk, 'new').catch((e: unknown) => e);
    expect(err).toBeInstanceOf(ExportConflictError);
    expect((err as ExportConflictError).conflict.items).toEqual([{ kind: 'foreign', path: join(desk, ZIP) }]);
    expect(await readdir(build)).toEqual([]);
  });

  it('a full disk there is said of that place, not of the mod’s folder', async () => {
    const { build, desk } = await folders();
    await write(build, desk, 'old');
    // As a full disk gives it: no path.
    full.at = ZIP;
    const err = (await write(build, desk, 'new').catch((e: unknown) => e)) as Error;
    full.at = '';
    expect(err.message).toMatch(new RegExp(`^The zip could not be written to “.*[\\\\/]desk[\\\\/]${ZIP.replace(/[().]/g, '\\$&')}”, because the disk is full\\. Make some room on it, or choose another folder for the zip`));
    expect(await readFile(join(build, FOLDER, 'SQL/A.sql'), 'utf8')).toBe('old');
    expect(await readdir(desk)).toEqual([ZIP]);
  });

  it('is refused inside the mod’s own folder, which the export replaces', async () => {
    const { build } = await folders();
    await write(build, build, 'old');
    await expect(write(build, join(build, FOLDER, 'SQL'), 'new')).rejects.toThrow(/^The zip would go into the mod’s own folder .* Nothing was written\. Choose another folder/);
    expect(await readFile(join(build, FOLDER, 'SQL/A.sql'), 'utf8')).toBe('old');
  });

  it('a folder that is gone while it is written leaves the previous mod, and names the zip', async () => {
    const { build, desk } = await folders();
    await write(build, desk, 'old');
    await rm(desk, { recursive: true });
    await expect(write(build, desk, 'new')).rejects.toThrow(`could not be written to “${join(desk, ZIP)}”`);
    expect(await readFile(join(build, FOLDER, 'SQL/A.sql'), 'utf8')).toBe('old');
    expect(await readdir(build)).toEqual([FOLDER]);
  });
});

describe('an export with "Zip to share"', () => {
  const project = () => {
    const p = newProject('My Mod', 'T');
    p.components.push(newUnit('Tiger'));
    return p;
  };
  const deps = (over: Partial<ExportDeps>): ExportDeps => ({ session: new Session(), remembered: () => undefined, pick: async () => null, remember: () => undefined, ...over });

  it('writes the zip into the chosen folder, says where, and may show it', async () => {
    const { desk } = await folders();
    const session = new Session();
    const report = await runExport(deps({ session, zipPlace: () => ({ dir: desk, there: true }) }), root, project(), 'zip-release');
    expect(report).toMatchObject({ zipPath: join(desk, ZIP), zipApart: true, modDir: join(root, 'build', FOLDER) });
    expect(await readdir(desk)).toEqual([ZIP]);
    expect(session.mayShow(1, join(desk, ZIP))).toBe(true);
    expect(session.mayShow(1, desk)).toBe(false);
  });

  it('asks before the zip of another copy of the project is replaced, as in MODS, and only then', async () => {
    const { desk } = await folders();
    const store = new SettingsStore(join(root, 'settings.json'));
    const [first, copy] = [join(root, 'first'), join(root, 'copy')];
    const p = project();
    await mkdir(first);
    await createProjectFiles(first, p);
    await cp(first, copy, { recursive: true });
    const run = (dir: string, replace?: string) =>
      runExport(deps({ zipPlace: () => ({ dir: desk, there: true }), exportedFrom: (d) => store.exportedFrom(d), recordExport: (d, from) => store.recordExport(d, from), discard: (path) => rm(path, { recursive: true }) }), dir, p, 'zip-release', replace ? { replace } : {});
    expect(await run(first)).toHaveProperty('zipPath');
    expect(await run(first)).toHaveProperty('zipPath');
    const before = await readFile(join(desk, ZIP));
    const asked = (await run(copy)) as ExportConflictReport;
    expect(asked.conflict.items).toEqual([{ kind: 'otherCopy', path: join(desk, ZIP), otherFolder: first }]);
    expect(await readFile(join(desk, ZIP))).toEqual(before);
    expect(await run(copy, asked.conflict.fingerprint)).toHaveProperty('zipPath');
    expect(await run(copy)).toHaveProperty('zipPath');
    expect(((await run(first)) as ExportConflictReport).conflict.items[0]!.kind).toBe('otherCopy');
  });

  it('a folder in the place of the zip is said to be one', async () => {
    const { build, desk } = await folders();
    await mkdir(join(desk, ZIP));
    const err: unknown = await write(build, desk, 'new').catch((e: unknown) => e);
    expect((err as ExportConflictError).conflict.items).toEqual([{ kind: 'foreign', path: join(desk, ZIP), is: 'folder' }]);
  });

  it('goes beside the mod while none is chosen', async () => {
    await folders();
    const report = await runExport(deps({ zipPlace: () => ({ dir: null, there: true }) }), root, project(), 'zip-release');
    expect(report).toMatchObject({ zipPath: join(root, 'build', ZIP) });
    expect(report).not.toHaveProperty('zipApart');
  });

  it('asks when the chosen folder is gone, and exports nothing when that is cancelled', async () => {
    const { desk } = await folders();
    const gone = { dir: join(root, 'usb'), there: false };
    expect(await runExport(deps({ zipPlace: () => gone, pickZip: async () => null }), root, project(), 'zip-release')).toBeNull();
    expect(await readdir(join(root, 'build'))).toEqual([]);
    expect(await runExport(deps({ zipPlace: () => gone, pickZip: async () => desk }), root, project(), 'zip-release')).toMatchObject({ zipPath: join(desk, ZIP) });
    // Another way to export never asks for it.
    const pickZip = vi.fn(async () => null);
    expect(await runExport(deps({ zipPlace: () => gone, pickZip }), root, project(), 'build')).not.toBeNull();
    expect(pickZip).not.toHaveBeenCalled();
  });

  it('uses the folder chosen this run though the settings cannot be written, and goes back to the build folder', () => {
    const kept: (string | undefined)[] = [];
    const choice = zipFolderChoice({ zipDir: () => '/old', setZipDir: (dir) => kept.push(dir) }, (dir) => dir !== '/old');
    expect(choice.current()).toEqual({ dir: '/old', there: false });
    choice.choose('/new');
    expect(choice.current()).toEqual({ dir: '/new', there: true });
    choice.choose(null);
    expect(choice.current()).toEqual({ dir: null, there: true });
    expect(kept).toEqual(['/new', undefined]);
  });

  it('its message leads with the zip and says where it lies', () => {
    const { label } = getExportProfile('zip-release');
    expect(firstStepAfterExport({ profile: label, modName: 'My Mod', modDir: 'C:\\p\\build\\My Mod (v 1)', zipPath: `C:\\Users\\me\\Desktop\\${ZIP}` })).toBe(`Send “${ZIP}” to whoever should have the mod. What to tell them is under Details.`);
    expect(exportFolderNote(label)).toContain('The .zip file beside it is for other people.');
    expect(exportFolderNote(label, true)).toContain('The .zip file in the folder you chose for it is for other people.');
  });
});
