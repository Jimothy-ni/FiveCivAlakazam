/**
 * The main-process IPC handlers, run against a stand-in for Electron (no
 * window is opened): the startup project is only read until the renderer
 * confirms it, mod:export checks its payload like a save, the MODS
 * picker falls back to Documents and the inspect picker has an owner
 * window.
 */

import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import { mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { execFileSync } from 'node:child_process';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

const fake = vi.hoisted(() => ({
  handlers: new Map<string, (e: unknown, ...args: unknown[]) => Promise<unknown>>(),
  dirs: { userData: '', documents: '' },
  owner: { owner: true },
  dialogCalls: [] as unknown[][],
  /** Folders the next pickers return, in order (none: the picker is cancelled). */
  picks: [] as string[],
  /** Which button the next message boxes answer, and what they said. */
  answers: [] as number[],
  asked: [] as { detail: string }[],
}));

vi.mock('electron', () => ({
  app: { isPackaged: false, getPath: (name: string) => (name === 'userData' ? fake.dirs.userData : fake.dirs.documents) },
  ipcMain: { handle: (channel: string, fn: (e: unknown, ...args: unknown[]) => Promise<unknown>) => fake.handlers.set(channel, fn) },
  dialog: {
    showOpenDialog: (...args: unknown[]) => {
      fake.dialogCalls.push(args);
      const pick = fake.picks.shift();
      return Promise.resolve(pick ? { canceled: false, filePaths: [pick] } : { canceled: true, filePaths: [] });
    },
    showMessageBox: (...args: unknown[]) => {
      fake.asked.push(args.at(-1) as { detail: string });
      return Promise.resolve({ response: fake.answers.shift() ?? 0 });
    },
  },
  BrowserWindow: { fromWebContents: () => fake.owner },
}));

import { PNG } from 'pngjs';
import { registerAssetHandlers } from '../src/main/assetStore';
import { registerProjectHandlers } from '../src/main/projectStore';
import { modsPickerStart, modsPickerTitle, registerExportHandlers } from '../src/main/exportService';
import { registerInspectHandlers } from '../src/main/inspectService';
import { Session } from '../src/main/session';
import { setAppUrl } from '../src/main/ipcGuard';
import { createProjectFiles } from '../src/main/projectFiles';
import { newProject, newUnit } from '../src/core/factory';
import type { ModProject } from '../src/core/types';

const APP = 'file:///app/index.html';
const event = { sender: { id: 1 }, senderFrame: { url: APP } };
const call = (channel: string, ...args: unknown[]) => fake.handlers.get(channel)!(event, ...args);

let root: string;
const session = new Session();

beforeAll(() => {
  root = mkdtempSync(join(tmpdir(), '5cam-ipc-'));
  fake.dirs.userData = join(root, 'userData');
  fake.dirs.documents = join(root, 'Documents');
  setAppUrl(APP);
  registerProjectHandlers(session);
  registerExportHandlers(session);
  registerInspectHandlers();
  registerAssetHandlers(session);
});
afterAll(() => {
  delete process.env.FIVECAM_OPEN_PROJECT;
  rmSync(root, { recursive: true, force: true });
});

describe('the startup project is opened only when the renderer takes it', () => {
  it('project:initial reads the project without opening it; project:confirmOpen opens it', async () => {
    const dir = join(root, 'startup');
    await createProjectFiles(dir, newProject('Startup', 'me'));
    process.env.FIVECAM_OPEN_PROJECT = dir;
    const offered = (await call('project:initial')) as { projectDir: string };
    expect(offered.projectDir).toBe(dir);
    // Not open yet: a renderer that ignored it keeps whatever it had.
    expect(() => session.requireProject(1, dir)).toThrow(/No project is open/);
    await expect(call('project:confirmOpen', join(root, 'elsewhere'))).rejects.toThrow(/not offered/);
    await call('project:confirmOpen', dir);
    expect(session.requireProject(1, dir)).toBe(dir);
    // Served once.
    expect(await call('project:initial')).toBeNull();
  });
});

describe('mod:export checks the project it is sent', () => {
  it('refuses a payload that is not a whole project, before building anything', async () => {
    const dir = join(root, 'startup');
    await expect(call('mod:export', dir, { hello: 1 }, 'modsFolder')).rejects.toThrow(/not exported/);
  });
});

describe('pickers start somewhere sensible and belong to the window', () => {
  it('the MODS picker opens in Documents when no MODS folder is remembered or detected', () => {
    expect(modsPickerStart(undefined, [], '/home/me/Documents')).toBe('/home/me/Documents');
    expect(modsPickerStart(undefined, ['/mods'], '/home/me/Documents')).toBe('/mods');
    expect(modsPickerStart('/kept', ['/mods'], '/home/me/Documents')).toBe('/kept');
  });

  it('a folder that is not the MODS folder is asked about, and the one in it used; chosen all the same, the window is told', async () => {
    const settingsFolder = join(root, 'game', "Sid Meier's Civilization 5");
    const mods = join(settingsFolder, 'MODS');
    mkdirSync(mods, { recursive: true });
    expect(await call('mod:exportFolderPlace')).toBeNull();
    fake.picks.push(settingsFolder);
    fake.answers.push(0);
    expect(await call('mod:chooseExportFolder')).toBe(mods);
    expect(fake.asked.pop()!.detail).toContain(mods);
    expect(await call('mod:exportFolderPlace')).toEqual({ isMods: true });
    fake.picks.push(settingsFolder);
    fake.answers.push(2);
    expect(await call('mod:chooseExportFolder')).toBe(settingsFolder);
    expect(await call('mod:exportFolderPlace')).toEqual({ isMods: false, modsFolder: mods });
    expect(fake.asked).toHaveLength(1);
  });

  it('its title names the folder of the system the app runs on', () => {
    expect(modsPickerTitle('win32')).toContain('Documents/My Games');
    expect(modsPickerTitle('linux')).toContain('.local/share/Aspyr');
  });

  it('the inspect picker is owned by the asking window', async () => {
    fake.dialogCalls.length = 0;
    expect(await call('mod:inspect')).toBeNull();
    expect(fake.dialogCalls[0]![0]).toBe(fake.owner);
  });

  it('mod:learn reads the chosen mod and what its database files add, from a picker owned by the window', async () => {
    fake.dialogCalls.length = 0;
    expect(await call('mod:learn')).toBeNull();
    expect(fake.dialogCalls[0]![0]).toBe(fake.owner);
    fake.picks.push(join(__dirname, 'fixtures/other-mod/Fixture Speeds (v 3)/Fixture Speeds.modinfo'));
    const read = (await call('mod:learn')) as { id: string; name: string; learned: { version: number; columns: unknown[]; tables: unknown[] } };
    // Its own spelling, kept.
    expect(read.id).toBe('f1f1f1f1-2222-4333-8444-555555555555');
    expect(read.name).toBe('Fixture Speeds');
    expect(read.learned.version).toBe(3);
    expect(read.learned.columns).toHaveLength(4);
    expect(read.learned.tables).toHaveLength(3);
  });
});

describe('a file picker starts where the last one of its kind was picked', () => {
  const startOf = (i: number) => (fake.dialogCalls[i]![1] as { defaultPath?: string }).defaultPath;

  it('a picture: Pictures first, then the folder of the last one', async () => {
    const { folder: dir } = (await call('project:newFolder', 'Pictures')) as { folder: string };
    await call('project:create', 'Pictures', 'me', dir);
    const art = join(root, 'my art');
    mkdirSync(art);
    const png = new PNG({ width: 8, height: 8 });
    writeFileSync(join(art, 'icon.png'), PNG.sync.write(png));
    fake.dialogCalls.length = 0;
    fake.picks.push(join(art, 'icon.png'));
    expect(await call('asset:import', dir)).toMatchObject({ originalName: 'icon.png' });
    expect(await call('asset:import', dir)).toBeNull();
    expect(startOf(0)).toBe(fake.dirs.documents); // the stand-in's Pictures
    expect(startOf(1)).toBe(art);
  });

  // Where Linux keeps the MODS folder.
  it.skipIf(process.platform !== 'linux')('the mod another needs: the MODS folder, as its hint says, wherever the last mod was read from', async () => {
    const mods = join(root, 'data', 'Aspyr', "Sid Meier's Civilization 5", 'MODS');
    mkdirSync(mods, { recursive: true });
    vi.stubEnv('XDG_DATA_HOME', join(root, 'data'));
    try {
      fake.dialogCalls.length = 0;
      fake.picks.push(join(__dirname, 'fixtures/other-mod/Fixture Speeds (v 3)/Fixture Speeds.modinfo'));
      await call('mod:learn');
      await call('mod:learn');
      await call('mod:inspect');
      expect([startOf(0), startOf(1)]).toEqual([mods, mods]);
      expect(startOf(2)).toBe(join(__dirname, 'fixtures/other-mod/Fixture Speeds (v 3)'));
    } finally {
      vi.unstubAllEnvs();
    }
  });

  it.skipIf(process.platform === 'win32')('a pipe picked as a picture is refused, not waited for', async () => {
    const dir = join(root, 'piped');
    await createProjectFiles(dir, newProject('Piped', 'me'));
    session.open(1, dir);
    execFileSync('mkfifo', [join(root, 'pipe.png')]);
    fake.picks.push(join(root, 'pipe.png'));
    await expect(call('asset:import', dir)).rejects.toThrow(/not an ordinary file/);
  });

  it('another mod’s file: the folder of the last one', async () => {
    fake.dialogCalls.length = 0;
    fake.picks.push(join(__dirname, 'fixtures/other-mod/Fixture Speeds (v 3)/Fixture Speeds.modinfo'));
    await call('mod:inspect');
    await call('mod:inspect');
    expect(startOf(1)).toBe(join(__dirname, 'fixtures/other-mod/Fixture Speeds (v 3)'));
  });
});

describe('a new project starts fresh, whatever was open before', () => {
  it('project:create after another project gives new properties and a new Mod id', async () => {
    const before = join(root, 'atlantis-like');
    const old = newProject('Atlantis', 'me');
    old.properties.description = 'Atlantis rises from the sea.';
    await createProjectFiles(before, old);
    const { folder } = (await call('project:newFolder', 'Second Mod')) as { folder: string };
    const created = (await call('project:create', 'Second Mod', 'me', folder)) as { projectDir: string; project: ReturnType<typeof newProject> };
    expect(created.projectDir).toBe(folder);
    expect(created.project.components).toEqual([]);
    expect(created.project.properties.name).toBe('Second Mod');
    expect(created.project.properties.description).toBe('');
    expect(created.project.properties.teaser).toBe('');
    expect(created.project.properties.guid).not.toBe(old.properties.guid);
    expect(created.project.properties.typePrefix).toBe('SM');
  });
});

describe('a picture shown in the window', () => {
  it('is not handed over when it was put in the folder by hand and is too large to unpack', async () => {
    const dir = join(root, 'pictures');
    mkdirSync(join(dir, 'assets'), { recursive: true });
    const png = PNG.sync.write(new PNG({ width: 4, height: 4 }));
    writeFileSync(join(dir, 'assets/good.png'), png);
    png.writeUInt32BE(60_000, 16);
    writeFileSync(join(dir, 'assets/huge.png'), png);
    session.open(1, dir);
    expect(await call('asset:readDataUrl', dir, 'good.png')).toMatch(/^data:image\/png;base64,/);
    await expect(call('asset:readDataUrl', dir, 'huge.png')).rejects.toThrow(/60000×4 pixels.*at most 8192/);
  });
});

describe('the folders a person chooses once', () => {
  it('new projects go where “Change place…” says from then on, and a project made there is open', async () => {
    const home = join(root, 'my mods');
    mkdirSync(home);
    fake.picks.push(home);
    expect(await call('project:chooseHome')).toBe(true);
    const place = (await call('project:newFolder', 'Tide?')) as { folder: string };
    expect(place).toEqual({ parent: home, folder: join(home, 'Tide_'), empty: true });
    // A path of the window's own is refused, even one inside the chosen folder.
    await expect(call('project:create', 'Tide?', 'me', join(home, 'Elsewhere'))).rejects.toThrow(/nothing was made/);
    await call('project:create', 'Tide?', 'me', place.folder);
    expect(session.requireProject(1, place.folder)).toBe(place.folder);
    expect(await call('project:newFolder', 'Tide?')).toEqual({ parent: home, folder: join(home, 'Tide_ 2'), taken: 'Tide_' });
    // A project's own folder is no place for others; cancelled, nothing changes.
    fake.picks.push(place.folder);
    await expect(call('project:chooseHome')).rejects.toThrow(/is the folder of a project/);
    expect(await call('project:chooseHome')).toBe(false);
    expect(await call('project:newFolder', 'Next')).toMatchObject({ parent: home });
  });

  it('a chosen folder that has gone is said, and only the person takes another, for this run; back again, it is used', async () => {
    const usb = join(root, 'usb');
    mkdirSync(join(usb, 'Old'), { recursive: true });
    fake.picks.push(usb);
    await call('project:chooseHome');
    rmSync(usb, { recursive: true });
    const gone = (await call('project:newFolder', 'Wave')) as { chosen: string; why: string; instead: string };
    expect(gone).toMatchObject({ chosen: usb, why: expect.stringMatching(/is not there now/) as string });
    await expect(call('project:create', 'Wave', 'me', join(gone.instead, 'Wave'))).rejects.toThrow(/^Nothing was made: the folder chosen for new projects/);
    expect(readdirSync(root)).not.toContain('usb');
    expect(await call('project:chooseHome', true)).toBe(true);
    const place = (await call('project:newFolder', 'Wave')) as { folder: string };
    expect(place).toEqual({ parent: gone.instead, folder: join(gone.instead, 'Wave') });
    expect((JSON.parse(readFileSync(join(fake.dirs.userData, 'settings.json'), 'utf8')) as { projectsDir: string }).projectsDir).toBe(usb);
    // Connected again before “Create project” was pressed: the path shown is not the one now, so nothing is made.
    mkdirSync(join(usb, 'Old'), { recursive: true });
    await expect(call('project:create', 'Wave', 'me', place.folder)).rejects.toThrow(/nothing was made/);
    expect(await call('project:newFolder', 'Wave', { called: '../Up' })).toEqual({ parent: usb, folder: join(usb, '_._Up') });
  });

  it('an empty chosen folder can be the project’s itself; the next project goes beside it', async () => {
    const own = join(root, 'own', 'Tide project');
    mkdirSync(own, { recursive: true });
    fake.picks.push(own);
    await call('project:chooseHome');
    expect(await call('project:newFolder', 'Tide')).toEqual({ parent: own, folder: join(own, 'Tide'), empty: true });
    const shown = (await call('project:newFolder', 'Tide', { itself: true })) as { folder: string };
    expect(shown).toEqual({ parent: own, folder: own, empty: true, itself: true });
    // What is made is what was shown, in both ways.
    await expect(call('project:create', 'Tide', 'me', own)).rejects.toThrow(/nothing was made/);
    await call('project:create', 'Tide', 'me', own, false, { itself: true });
    expect(readdirSync(own).sort()).toEqual(['assets', 'project.5cam.json']);
    expect(await call('project:newFolder', 'Next')).toEqual({ parent: join(root, 'own'), folder: join(root, 'own', 'Next') });
    await call('project:close');
  });

  it('the zip to share goes into the project’s build folder until a folder is chosen, and again when asked', async () => {
    expect(await call('mod:zipFolder')).toEqual({ dir: null, there: true });
    const desk = join(root, 'desk');
    mkdirSync(desk);
    fake.picks.push(desk);
    expect(await call('mod:chooseZipFolder')).toEqual({ dir: desk, there: true });
    // Cancelled: as it was.
    expect(await call('mod:chooseZipFolder')).toEqual({ dir: desk, there: true });
    rmSync(desk, { recursive: true });
    expect(await call('mod:zipFolder')).toEqual({ dir: desk, there: false });
    expect(await call('mod:chooseZipFolder', true)).toEqual({ dir: null, there: true });
  });
});

describe('a project made to be filled first (from an example)', () => {
  it('is no project and in no list until its first save, which makes both', async () => {
    const { folder } = (await call('project:newFolder', 'The Pole')) as { folder: string };
    const { projectDir, project } = (await call('project:create', 'The Pole', 'me', folder, true)) as { projectDir: string; project: unknown };
    const listed = async () => ((await call('project:recent')) as { dir: string }[]).some((p) => p.dir === projectDir);
    expect(readdirSync(projectDir)).toEqual(['assets']);
    expect(await listed()).toBe(false);
    expect(await call('project:save', projectDir, project)).toEqual({});
    expect(readdirSync(projectDir).sort()).toEqual(['assets', 'project.5cam.json']);
    expect(await listed()).toBe(true);
    await call('project:close');
  });
});

describe('the names an export fixes are in the project file before the mod is written', () => {
  const nameOnDisk = (dir: string) => (JSON.parse(readFileSync(join(dir, 'project.5cam.json'), 'utf8')) as ModProject).components[0]?.dbName;
  const typesIn = (modDir: string) => readdirSync(modDir, { recursive: true, encoding: 'utf8' }).filter((n) => /\.(xml|sql)$/i.test(n)).map((n) => readFileSync(join(modDir, n), 'utf8')).join('\n');
  /** A project with one unit, saved, as the window has it: the unit has no fixed name yet. */
  const opened = async (name: string) => {
    fake.picks.push(join(root, `for-${name}`));
    mkdirSync(join(root, `for-${name}`));
    await call('project:chooseHome');
    const { folder } = (await call('project:newFolder', name)) as { folder: string };
    const { projectDir, project } = (await call('project:create', name, 'me', folder)) as { projectDir: string; project: ModProject };
    project.components.push({ ...newUnit('Sabre Rider'), id: 'u1' });
    await call('project:save', projectDir, project);
    expect(nameOnDisk(projectDir)).toBeUndefined();
    return { projectDir, project };
  };
  const exportIt = (dir: string, project: ModProject) => call('mod:export', dir, project, 'build') as Promise<{ modDir: string; keptAside?: string; project: ModProject }>;

  it('also when the window can save nothing after it: opened again and renamed, the item keeps its name in the game', async () => {
    const { projectDir, project } = await opened('Names One');
    const { modDir } = await exportIt(projectDir, project);
    const type = /UNIT_\w*SABRE_RIDER/.exec(typesIn(modDir))![0];
    // The window is closed without having saved the names itself.
    await call('project:close');
    const again = ((await call('project:openRecent', projectDir)) as { project: ModProject }).project;
    again.components[0]!.name = 'Lancer';
    expect(typesIn((await exportIt(projectDir, again)).modDir)).toContain(type);
  });

  it('a save sent before the window took the names does not lose them again, and one after a change of name is not held to the old', async () => {
    const { projectDir, project } = await opened('Names Two');
    const [report] = await Promise.all([exportIt(projectDir, project), call('project:save', projectDir, { ...project, properties: { ...project.properties, description: 'typed meanwhile' } })]);
    const name = report.project.components[0]!.dbName!;
    expect(nameOnDisk(projectDir)).toBe(name);
    // Its own save on the way: the other version was not taken for another program's.
    expect(readdirSync(projectDir).filter((n) => n.includes('.changed-'))).toEqual([]);
    expect(await call('project:save', projectDir, project)).toEqual({});
    expect(nameOnDisk(projectDir)).toBe(name);
    // Taken: what the window says from now on is what is saved.
    await call('project:save', projectDir, report.project);
    await call('project:save', projectDir, project);
    expect(nameOnDisk(projectDir)).toBeUndefined();
  });

  it('a project that cannot be saved is not exported, with why; the mod before stays, and later saves are as ever', async () => {
    const { projectDir, project } = await opened('Names Three');
    const { modDir } = await exportIt(projectDir, project);
    const before = typesIn(modDir);
    const file = join(projectDir, 'project.5cam.json');
    project.components.push({ ...newUnit('Archer Two'), id: 'u2' });
    await call('project:save', projectDir, project);
    // A folder where the backup goes: no save can be made, whoever runs this.
    rmSync(`${file}.bak`, { force: true });
    mkdirSync(join(`${file}.bak`, 'x'), { recursive: true });
    await expect(exportIt(projectDir, project)).rejects.toThrow(/^Nothing was exported, because your project could not be saved first: .*, then export again\.(?:\nThe system said: |$)/);
    expect(typesIn(modDir)).toBe(before);
    expect(readdirSync(join(projectDir, 'build'))).toHaveLength(1);
    rmSync(`${file}.bak`, { recursive: true });
    await call('project:save', projectDir, project);
    expect((JSON.parse(readFileSync(file, 'utf8')) as ModProject).components.map((c) => c.dbName)).toEqual([undefined, undefined]);
    // Nothing new to fix: an export needs no save.
    const all = await exportIt(projectDir, project);
    rmSync(`${file}.bak`, { force: true });
    mkdirSync(join(`${file}.bak`, 'x'), { recursive: true });
    await exportIt(projectDir, all.project);
    rmSync(`${file}.bak`, { recursive: true });
  });

  it('the file has the names the mod has, also where an export that failed had left another', async () => {
    const { projectDir, project } = await opened('Names Five');
    const file = join(projectDir, 'project.5cam.json');
    writeFileSync(file, JSON.stringify({ ...project, components: [{ ...project.components[0], dbName: 'BEFORE' }] }));
    const report = await exportIt(projectDir, project);
    expect(report.project.components[0]!.dbName).not.toBe('BEFORE');
    expect(nameOnDisk(projectDir)).toBe(report.project.components[0]!.dbName);
  });

  it('another program’s version gets the names and is kept aside by the next save; a file that is gone is saved whole', async () => {
    const { projectDir, project } = await opened('Names Four');
    const file = join(projectDir, 'project.5cam.json');
    writeFileSync(file, JSON.stringify({ ...project, properties: { ...project.properties, description: 'theirs' } }));
    const report = await exportIt(projectDir, project);
    expect(report.keptAside).toBeUndefined();
    expect(JSON.parse(readFileSync(file, 'utf8'))).toMatchObject({ properties: { description: 'theirs' }, components: [{ dbName: report.project.components[0]!.dbName }] });
    const { keptAside } = (await call('project:save', projectDir, report.project)) as { keptAside?: string };
    expect(JSON.parse(readFileSync(join(projectDir, keptAside!), 'utf8'))).toMatchObject({ properties: { description: 'theirs' } });
    rmSync(file);
    await exportIt(projectDir, { ...project, components: [...project.components, { ...newUnit('Archer Two'), id: 'u2' }] });
    expect((JSON.parse(readFileSync(file, 'utf8')) as ModProject).components).toHaveLength(2);
    // A damaged one is kept, and the window is told where.
    writeFileSync(file, '{ "formatVersion": ');
    const told = await exportIt(projectDir, project);
    expect(readFileSync(join(projectDir, told.keptAside!), 'utf8')).toBe('{ "formatVersion": ');
  });
});
