/**
 * The project file in the main process, through the real IPC handlers against a stand-in for Electron:
 *  - a new project needs an empty folder; a person's own picture beside a real import survives first save,
 *       replacement, second save, close and recovery.
 *  - only a folder's own project.5cam.json is opened: copy.5cam.json beside it would make saves overwrite the other.
 *  - a project file another program replaced since it was opened is kept beside it, not silently overwritten,
 *       a newer-format file included.
 *  - a backup opened in place of a damaged file says what loading it upgraded, and the first save writes the
 *       project file again and keeps the old-format copy.
 *  - of two launches during startup the first is offered and the second refused in words; a damaged one says why.
 *  - records of pictures nothing uses and whose files are gone are left out of the saved file.
 */

import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import { existsSync, mkdtempSync, rmSync } from 'node:fs';
import { mkdir, readdir, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

const fake = vi.hoisted(() => ({
  handlers: new Map<string, (e: unknown, ...args: unknown[]) => Promise<unknown>>(),
  dirs: { userData: '', documents: '' },
  picks: [] as string[],
  messages: [] as string[],
}));

vi.mock('electron', () => ({
  app: { isPackaged: false, getPath: (name: string) => (name === 'userData' ? fake.dirs.userData : fake.dirs.documents) },
  ipcMain: { handle: (channel: string, fn: (e: unknown, ...args: unknown[]) => Promise<unknown>) => fake.handlers.set(channel, fn) },
  dialog: {
    showOpenDialog: () => {
      const pick = fake.picks.shift();
      return Promise.resolve(pick ? { canceled: false, filePaths: [pick] } : { canceled: true, filePaths: [] });
    },
    showMessageBox: (...args: { detail: string }[]) => {
      fake.messages.push(args.at(-1)!.detail);
      return Promise.resolve({ response: 0 });
    },
  },
  BrowserWindow: { fromWebContents: () => null },
  shell: { trashItem: async (path: string) => (await import('node:fs/promises')).rm(path) },
}));

import { registerProjectHandlers, type ProjectHandlers } from '../src/main/projectStore';
import { Session } from '../src/main/session';
import { setAppUrl } from '../src/main/ipcGuard';
import { createProjectFiles, PROJECT_FILE, removeUnreferencedAssets, writeImportedAsset, writeProjectFileAtomic } from '../src/main/projectFiles';
import { newProject, newUnit } from '../src/core/factory';
import { CURRENT_FORMAT_VERSION, type ModProject } from '../src/core/types';
import { reducer, isDirty, type AppState } from '../src/renderer/src/state';
import { changedOnDiskNotice, cleanUpStoppedNotice } from '../src/renderer/src/useProjectAutosave';

const APP = 'file:///app/index.html';
const event = { sender: { id: 7 }, senderFrame: { url: APP } };
const call = (channel: string, ...args: unknown[]) => fake.handlers.get(channel)!(event, ...args);

let root: string;
const session = new Session();
let handlers: ProjectHandlers;
/** A second launch's project, waiting for the window to ask for it. */
const queueOpen = (file: string) => handlers.offerOpen({ webContents: { id: 7, send: () => undefined } } as never, file);

beforeAll(() => {
  root = mkdtempSync(join(tmpdir(), '5cam-pid-'));
  fake.dirs.userData = join(root, 'userData');
  fake.dirs.documents = join(root, 'Documents');
  setAppUrl(APP);
  handlers = registerProjectHandlers(session);
});
afterAll(() => {
  delete process.env.FIVECAM_OPEN_PROJECT;
  rmSync(root, { recursive: true, force: true });
});

let n = 0;
const fresh = async () => {
  const dir = join(root, `p${++n}`);
  await mkdir(dir);
  return dir;
};
const read = async (dir: string, name = PROJECT_FILE) => JSON.parse(await readFile(join(dir, name), 'utf8')) as ModProject;
const image = (id: string) => ({ id, fileName: `${id}.png`, originalName: `${id}.png`, width: 256, height: 256 });

describe('the asset clean-up never takes a person\'s own pictures', () => {
  it('a new project needs an empty folder (system files aside)', async () => {
    const dir = await fresh();
    await writeFile(join(dir, '.DS_Store'), '');
    await createProjectFiles(dir, newProject('Ok', 'me'));
    const busy = await fresh();
    await mkdir(join(busy, 'assets'));
    await writeFile(join(busy, 'assets', 'holiday.png'), 'sentinel');
    await expect(createProjectFiles(busy, newProject('No', 'me'))).rejects.toThrow(/already has files in it \(assets\)/);
    // Through the app: a folder the window names itself is refused and left as it was.
    await expect(call('project:create', 'No', 'me', busy)).rejects.toThrow(/has changed since it was shown, so nothing was made/);
    expect(await readdir(busy)).toEqual(['assets']);
  });

  it('first save, replacement, second save, close and recovery keep a picture added later beside a real import', async () => {
    const { folder: dir } = (await call('project:newFolder', 'Art')) as { folder: string };
    const created = (await call('project:create', 'Art', 'me', dir)) as { project: ModProject };
    // Added by the person later, by hand.
    await writeFile(join(dir, 'assets', 'holiday.png'), 'sentinel');
    const unit = { ...newUnit('Pic'), id: 'u1' };
    // An import (as asset:import writes it), then the first save.
    await writeImportedAsset(dir, 'a1.png', Buffer.from('png1'), session.pendingAssets);
    const first: ModProject = { ...created.project, components: [{ ...unit, assets: { icon: 'a1' } }], assets: [image('a1')] };
    await call('project:save', dir, first);
    // Replaced by a second import, saved twice: the first import goes once no copy uses it.
    await writeImportedAsset(dir, 'a2.png', Buffer.from('png2'), session.pendingAssets);
    const second: ModProject = { ...first, components: [{ ...unit, assets: { icon: 'a2' } }], assets: [image('a1'), image('a2')] };
    await call('project:save', dir, second);
    await call('project:save', dir, second);
    expect((await readdir(join(dir, 'assets'))).sort()).toEqual(['a2.png', 'holiday.png']);
    // Close, then the main file goes missing: the backup is opened and saved.
    await call('project:close');
    await rm(join(dir, PROJECT_FILE));
    queueOpen(join(dir, PROJECT_FILE));
    const offered = (await call('project:initial')) as { project: ModProject; recovered?: boolean };
    expect(offered.recovered).toBe(true);
    await call('project:confirmOpen', dir);
    await call('project:save', dir, offered.project);
    expect(existsSync(join(dir, PROJECT_FILE))).toBe(true);
    expect((await readdir(join(dir, 'assets'))).sort()).toEqual(['a2.png', 'holiday.png']);
    expect(await readFile(join(dir, 'assets', 'holiday.png'), 'utf8')).toBe('sentinel');
    // A legacy record naming the person's file by a field of an older format still keeps it, and a direct clean-up
    // with nothing referencing it never deletes an unrecorded picture.
    expect(await removeUnreferencedAssets(dir, { ...offered.project, components: [] })).not.toContain('holiday.png');
    await call('project:close');
  });
});

describe('only project.5cam.json is opened', () => {
  it('a launch naming copy.5cam.json beside project.5cam.json is refused, in words', async () => {
    const dir = await fresh();
    const a = newProject('Original', 'me');
    await writeProjectFileAtomic(dir, a);
    const b = newProject('Copy', 'me');
    await writeFile(join(dir, 'copy.5cam.json'), JSON.stringify(b));
    process.env.FIVECAM_OPEN_PROJECT = join(dir, 'copy.5cam.json');
    // The startup argument is read once per handler set: register a fresh one for this launch.
    const s2 = new Session();
    registerProjectHandlers(s2);
    await expect(call('project:initial')).rejects.toThrow(/opens the file named project\.5cam\.json.*“copy\.5cam\.json” is another file/);
    delete process.env.FIVECAM_OPEN_PROJECT;
    handlers = registerProjectHandlers(session);
    // Nothing was opened, and the original is untouched.
    expect(() => s2.requireProject(7, dir)).toThrow(/No project is open/);
    expect((await read(dir)).properties.guid).toBe(a.properties.guid);
  });
});

describe('a project file replaced by another program is kept, not overwritten', () => {
  it('open A, the file is replaced with B, save A twice: B is kept beside it', async () => {
    const dir = await fresh();
    const a = newProject('A', 'me');
    await createProjectFiles(dir, a);
    // Open through the app, so the window knows the file it read.
    queueOpen(join(dir, PROJECT_FILE));
    await call('project:initial');
    await call('project:confirmOpen', dir);
    const b = newProject('B, from elsewhere', 'someone');
    await writeFile(join(dir, PROJECT_FILE), JSON.stringify(b));
    const edited = { ...a, properties: { ...a.properties, name: 'A edited' } };
    const report = (await call('project:save', dir, edited)) as { keptAside?: string };
    expect(report.keptAside).toMatch(/^project\.5cam\.json\.changed-/);
    expect((await read(dir, report.keptAside)).properties.name).toBe('B, from elsewhere');
    // The next save of this window's own file keeps nothing more.
    const again = (await call('project:save', dir, { ...edited, properties: { ...edited.properties, name: 'A twice' } })) as { keptAside?: string };
    expect(again.keptAside).toBeUndefined();
    expect((await read(dir)).properties.name).toBe('A twice');
    expect((await readdir(dir)).filter((f) => f.includes('.changed-'))).toHaveLength(1);
    await call('project:close');
    // The window says so, naming the kept file.
    const s0 = reducer({ session: 0 } as AppState, { type: 'loadProject', projectDir: dir, project: edited });
    const s1 = reducer(s0, { type: 'showNotice', text: changedOnDiskNotice(report.keptAside!), session: s0.session });
    expect(s1.notice).toContain(report.keptAside!);
  });

  it('a newer-format file put in its place is kept too', async () => {
    const dir = await fresh();
    await createProjectFiles(dir, newProject('A', 'me'));
    queueOpen(join(dir, PROJECT_FILE));
    const opened = (await call('project:initial')) as { project: ModProject };
    await call('project:confirmOpen', dir);
    const newer = { ...newProject('From a newer app', 'me'), formatVersion: CURRENT_FORMAT_VERSION + 1 };
    await writeFile(join(dir, PROJECT_FILE), JSON.stringify(newer));
    const report = (await call('project:save', dir, opened.project)) as { keptAside?: string };
    expect((await read(dir, report.keptAside)).formatVersion).toBe(CURRENT_FORMAT_VERSION + 1);
    await call('project:close');
  });
});

describe('a backup opened in place of a damaged file', () => {
  it('says what loading it upgraded, is written at once, and keeps the old-format copy', async () => {
    const dir = await fresh();
    // An old-format backup beside a damaged project file.
    const old = { ...newProject('Old', 'me'), formatVersion: 9 };
    await writeFile(join(dir, `${PROJECT_FILE}.bak`), JSON.stringify(old));
    await writeFile(join(dir, PROJECT_FILE), '{ damaged');
    queueOpen(join(dir, PROJECT_FILE));
    const opened = (await call('project:initial')) as { project: ModProject; recovered?: boolean; upgraded?: { from: number; copy: string } };
    expect(opened.recovered).toBe(true);
    expect(opened.upgraded).toEqual(expect.objectContaining({ from: 9, copy: `${PROJECT_FILE}.format9` }));
    // The window starts with a write pending: Save with no typing restores the project file.
    const s = reducer({ session: 0 } as AppState, { type: 'loadProject', projectDir: dir, project: opened.project, ifNoneOpen: true, recovered: true, upgraded: opened.upgraded! });
    expect(isDirty(s)).toBe(true);
    expect(s.notice).toMatch(/backup copy/);
    expect(s.notice).toMatch(/older version/);
    await call('project:confirmOpen', dir);
    await call('project:save', dir, opened.project);
    expect((await read(dir)).formatVersion).toBe(CURRENT_FORMAT_VERSION);
    expect((await read(dir, `${PROJECT_FILE}.format9`)).formatVersion).toBe(9);
    expect((await readdir(dir)).some((f) => f.startsWith(`${PROJECT_FILE}.damaged-`))).toBe(true);
    await call('project:close');
  });

  it('a clean open stays clean', () => {
    const s = reducer({ session: 0 } as AppState, { type: 'loadProject', projectDir: 'x', project: newProject('A', 'me') });
    expect(isDirty(s)).toBe(false);
  });
});

describe('two launches during startup', () => {
  it('the first is offered, the second refused in words; a damaged one says why', async () => {
    const one = await fresh();
    const two = await fresh();
    await createProjectFiles(one, newProject('One', 'me'));
    await createProjectFiles(two, newProject('Two', 'me'));
    queueOpen(join(one, PROJECT_FILE));
    const first = (await call('project:initial')) as { projectDir: string };
    queueOpen(join(two, PROJECT_FILE));
    // The window has not answered for the first yet: the second does not take its place, and the user is told.
    expect(await call('project:initial')).toBeNull();
    expect(fake.messages).toEqual([expect.stringContaining(join(two, PROJECT_FILE))]);
    await call('project:confirmOpen', first.projectDir);
    expect(session.requireProject(7, one)).toBe(one);
    await call('project:close');
    const damaged = await fresh();
    await writeFile(join(damaged, PROJECT_FILE), '{ no');
    queueOpen(join(damaged, PROJECT_FILE));
    await expect(call('project:initial')).rejects.toThrow(/damaged/);
  });
});

describe('a kept copy that cannot be read', () => {
  it('stops the clean-up, is named once, and the unused files go after it is deleted', async () => {
    const dir = await fresh();
    const p = newProject('A', 'me');
    await createProjectFiles(dir, p);
    queueOpen(join(dir, PROJECT_FILE));
    await call('project:initial');
    await call('project:confirmOpen', dir);
    const sound = 'studio-01234567-89ab-cdef-0123-456789abcdef.wav';
    await writeFile(join(dir, 'assets', sound), 'x');
    const damaged = `${PROJECT_FILE}.damaged-2026-01-01T00-00-00-000Z`;
    await writeFile(join(dir, damaged), '{ damaged');
    type Report = { cleanUpStoppedBy?: string[] };
    expect(((await call('project:save', dir, p)) as Report).cleanUpStoppedBy).toEqual([damaged]);
    expect((await call('project:save', dir, p)) as Report).not.toHaveProperty('cleanUpStoppedBy');
    expect(existsSync(join(dir, 'assets', sound))).toBe(true);
    await rm(join(dir, damaged));
    await call('project:save', dir, p);
    expect(existsSync(join(dir, 'assets', sound))).toBe(false);
    await call('project:close');
    expect(cleanUpStoppedNotice([damaged])).toMatch(/cannot read project\.5cam\.json\.damaged-\S+ in the project folder.*do nothing.*delete it, and 5CAM moves the unused files to the bin/);
  });
});

describe('unused picture records do not pile up', () => {
  it('a record nothing uses whose file is gone is left out of the save and reported; one still on disk stays', async () => {
    const dir = await fresh();
    await createProjectFiles(dir, newProject('Art', 'me'));
    queueOpen(join(dir, PROJECT_FILE));
    const opened = (await call('project:initial')) as { project: ModProject };
    await call('project:confirmOpen', dir);
    await writeFile(join(dir, 'assets', 'kept.png'), 'png');
    const p: ModProject = { ...opened.project, assets: [image('gone'), image('kept')] };
    const report = (await call('project:save', dir, p)) as { droppedAssets?: string[] };
    expect(report.droppedAssets).toEqual(['gone']);
    expect((await read(dir)).assets.map((a) => a.id)).toEqual(['kept']);
    // kept.png was unused, so that save's clean-up removed it; the next save leaves its record out too. A pending
    // import (its file still being written) keeps its record.
    expect(existsSync(join(dir, 'assets', 'kept.png'))).toBe(false);
    session.pendingAssets.add('coming.png');
    const r2 = (await call('project:save', dir, { ...p, assets: [image('kept'), image('coming')] })) as { droppedAssets?: string[] };
    expect(r2.droppedAssets).toEqual(['kept']);
    expect((await read(dir)).assets.map((a) => a.id)).toEqual(['coming']);
    await call('project:close');
    // In the window, the dropped records go too, without counting as an edit.
    const s0 = reducer({ session: 0 } as AppState, { type: 'loadProject', projectDir: dir, project: p });
    const s1 = reducer(s0, { type: 'dropAssets', ids: ['gone'], session: s0.session });
    expect(s1.project!.assets.map((a) => a.id)).toEqual(['kept']);
    expect(isDirty(s1)).toBe(false);
  });
});

