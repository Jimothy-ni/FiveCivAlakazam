/**
 * A new project's folder is made by 5CAM from the mod's name (core/exportNames.ts projectFolderName, main/newProjectFolder.ts):
 * a name every system can have, never one that is there already, and only where the window showed it.
 */
import { afterEach, describe, expect, it, vi } from 'vitest';
import { mkdir, mkdtemp, readdir, readFile, rm, symlink, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { newProject } from '../src/core/factory';
import { projectFolderName } from '../src/core/exportNames';
import { failureWords } from '../src/core/failureWords';
import { segmentProblem } from '../src/core/vendor/modules/safe-path';
import { assertHoldsProjects, createProjectIn, itselfPlace, newProjectPlace, projectsFolder, whyNoFolder, whyNotChosen, whyNotHere } from '../src/main/newProjectFolder';
import { createProjectFiles, hasProjectFile, PROJECT_FILE } from '../src/main/projectFiles';
import { SettingsStore } from '../src/main/settingsStore';

// The writer itself, whose failures a test can name.
vi.mock('../src/main/projectFiles', async (original) => {
  const real = await original<typeof import('../src/main/projectFiles')>();
  return { ...real, createProjectFiles: vi.fn(real.createProjectFiles) };
});

/** What marks a project's file, however little of it is left. */
const REAL = '{\n  "formatVersion": 15,\n  "prop';
let root = '';
const fresh = async () => (root = await mkdtemp(join(tmpdir(), '5cam-place-')));
afterEach(async () => {
  if (root) await rm(root, { recursive: true, force: true });
  root = '';
});

describe('the folder name made from a mod’s name', () => {
  it.each([
    ['My first mod', 'My first mod'],
    ['A/B: "C"?', 'A_B_ _C__'],
    ['  Too   much room\n', 'Too much room'],
    ['Ends in dots...', 'Ends in dots'],
    ['.hidden', '_hidden'],
    ['CON', 'CON_'],
    ['nul.txt', 'nul_.txt'],
    ['COM¹', 'COM¹_'],
    ['...', 'New mod'],
    ['\u200b\u200b', 'New mod'],
    ['\u3164\u2800 \u200d', 'New mod'],
    ['Ti\u200bde', 'Tide'],
    ['', 'New mod'],
    ['e\u0301poque', '\u00e9poque'],
    ['a\u202egnp.exe', 'a gnp.exe'],
    ['project.5cam.json', 'project_5cam.json'],
    ['Project.5CAM.json.bak', 'Project_5CAM.json.bak'],
    ['half \ud83c', 'half'],
    ['Ελλάδα 🎄', 'Ελλάδα 🎄'],
  ])('%j gives %j', (name, folder) => {
    expect(projectFolderName(name)).toBe(folder);
  });

  it('is one safe name on every system, however long or odd the mod’s', () => {
    for (const name of ['x'.repeat(400), '🎄'.repeat(200), `${'y'.repeat(59)}. and more`, 'CON .txt', 'a\\..\\..\\b', '../../etc', 'lpt1', 'aux.', '\u0000\u0007']) {
      const folder = projectFolderName(name, (n) => n === projectFolderName(name));
      for (const made of [projectFolderName(name), folder]) {
        expect(segmentProblem(made), JSON.stringify(name)).toBeNull();
        expect([...made].length).toBeLessThanOrEqual(60);
      }
      expect(folder).toMatch(/ 2$/);
    }
  });
});

describe('where a new project goes', () => {
  it('gets a number when a folder or a file has the name, in any letter case; what is there is not touched', async () => {
    const dir = await fresh();
    await mkdir(join(dir, 'my mod'));
    await writeFile(join(dir, 'My Mod 2'), 'mine');
    await symlink(join(dir, 'nowhere'), join(dir, 'My Mod 3'));
    const place = await newProjectPlace(dir, 'My Mod');
    expect(place).toEqual({ parent: dir, folder: join(dir, 'My Mod 4'), taken: 'My Mod' });
    await createProjectIn(place, place.folder, newProject('My Mod', 'me'));
    expect((await readdir(dir)).sort()).toEqual(['My Mod 2', 'My Mod 3', 'My Mod 4', 'my mod']);
    expect(await readdir(join(dir, 'my mod'))).toEqual([]);
    expect(await readFile(join(dir, 'My Mod 2'), 'utf8')).toBe('mine');
    expect((await readdir(join(dir, 'My Mod 4'))).sort()).toEqual(['assets', PROJECT_FILE]);
  });

  it('makes nothing when the folder is not the one shown, or something took it meanwhile', async () => {
    const dir = await fresh();
    const place = await newProjectPlace(dir, 'Wave');
    await expect(createProjectIn(place, join(dir, 'Other'), newProject('Wave', 'me'))).rejects.toThrow(/has changed since it was shown, so nothing was made/);
    await expect(createProjectIn(place, '/', newProject('Wave', 'me'))).rejects.toThrow(/nothing was made/);
    expect(await readdir(dir)).toEqual([]);
    await mkdir(join(dir, 'Wave'));
    await expect(createProjectIn(place, place.folder, newProject('Wave', 'me'))).rejects.toThrow(/nothing was made/);
    expect(await readdir(join(dir, 'Wave'))).toEqual([]);
  });

  it('makes a Documents folder that is not there yet, and says in words when it may not write', async () => {
    const dir = await fresh();
    const place = await newProjectPlace(join(dir, 'Documents'), 'Wave');
    await createProjectIn(place, place.folder, newProject('Wave', 'me'));
    expect(await readdir(join(dir, 'Documents'))).toEqual(['Wave']);
    // A file where the folder should be: refused, whoever runs the test.
    await writeFile(join(dir, 'file'), '');
    const failed = await newProjectPlace(join(dir, 'file'), 'Wave').then(() => null, (e: unknown) => failureWords(e));
    expect(failed!.said).toMatch(/could not make a folder in “.*file”\. Choose another place with “Change place…”, then create the project again\.$/);
    expect(failed!.technical).toContain('ENOTDIR');
  });

  it('a chosen folder that has gone is never made again', async () => {
    const dir = await fresh();
    await expect(newProjectPlace(join(dir, 'usb'), 'Wave', true)).rejects.toThrow(/could not make a folder/);
    await mkdir(join(dir, 'usb'));
    const place = await newProjectPlace(join(dir, 'usb'), 'Wave', true);
    await rm(join(dir, 'usb'), { recursive: true });
    await expect(createProjectIn(place, place.folder, newProject('Wave', 'me'))).rejects.toThrow(/could not make a folder/);
    expect(await readdir(dir)).toEqual([]);
  });

  it('an empty folder of the person’s own can be the project’s itself, while it is empty; it is never taken away', async () => {
    const dir = await fresh();
    await mkdir(join(dir, 'mine'));
    await writeFile(join(dir, 'mine', '.DS_Store'), '');
    const place = (await itselfPlace(join(dir, 'mine')))!;
    expect(place).toMatchObject({ folder: join(dir, 'mine'), itself: true });
    vi.mocked(createProjectFiles).mockRejectedValueOnce(Object.assign(new Error('EIO: no'), { code: 'EIO' }));
    const { said } = failureWords(await createProjectIn(place, place.folder, newProject('Wave', 'me')).catch((e: unknown) => e));
    expect(said).toMatch(/could not write the project file/);
    expect(said).not.toMatch(/5CAM made that folder/);
    expect(await readdir(join(dir, 'mine'))).toEqual(['.DS_Store']);
    // Something came into it since it was shown: nothing is made.
    await writeFile(join(dir, 'mine', 'notes.txt'), 'mine');
    await expect(createProjectIn(place, place.folder, newProject('Wave', 'me'))).rejects.toThrow(/nothing was made/);
    expect(await itselfPlace(join(dir, 'mine'))).toBeNull();
    await rm(join(dir, 'mine', 'notes.txt'));
    await createProjectIn(place, place.folder, newProject('Wave', 'me'));
    expect((await readdir(join(dir, 'mine'))).sort()).toEqual(['.DS_Store', 'assets', PROJECT_FILE]);
    expect(await itselfPlace(join(dir, 'gone'))).toBeNull();
    // Nor one in another project.
    await mkdir(join(dir, 'mine', 'in'));
    const within = (await itselfPlace(join(dir, 'mine', 'in')))!;
    await expect(createProjectIn(within, within.folder, newProject('Two', 'me'))).rejects.toThrow(/inside the project/);
  });

  it('while none is chosen it is beside the last project, else Documents; never inside a project', async () => {
    const dir = await fresh();
    for (const d of ['chosen', 'mods/Old', 'inside/Nested']) await mkdir(join(dir, d), { recursive: true });
    await writeFile(join(dir, 'inside', PROJECT_FILE), REAL);
    const recent = [{ dir: join(dir, 'inside/Nested') }, { dir: join(dir, 'gone/Away') }, { dir: join(dir, 'mods/Old') }];
    expect(await projectsFolder(recent, '/docs')).toBe(join(dir, 'mods'));
    expect(await projectsFolder(recent.slice(0, 2), '/docs')).toBe('/docs');
    expect(await whyNotChosen(join(dir, 'chosen'))).toBeNull();
    expect(await whyNotChosen(join(dir, 'unplugged'))).toMatch(/^The folder chosen for new projects, “.*unplugged”, is not there now\./);
    expect(await whyNotChosen(join(dir, 'inside'))).toMatch(/is the folder of a project/);
    await expect(assertHoldsProjects(join(dir, 'inside'))).rejects.toThrow(/is the folder of a project\. Choose the folder it lies in/);
    await assertHoldsProjects(join(dir, 'mods'));
  });

  describe('never in what is not a folder for projects', () => {
    const GAME = "Sid Meier's Civilization 5";
    async function places() {
      const dir = await fresh();
      for (const d of ['One/assets/deep/er', 'Mods/Saga (v 1)/SQL', 'Mods/Shared (v 2)/Art', `My Games/${GAME}/MODS/x`, `My Games/${GAME}/Saves`, "lib/steamapps/common/Sid Meier's Civilization V/Assets", 'far/MODS/in', 'plain/below'])
        await mkdir(join(dir, d), { recursive: true });
      await writeFile(join(dir, 'One', PROJECT_FILE), REAL);
      await writeFile(join(dir, 'Mods/Saga (v 1)/FiveCivAlakazam.audit.json'), '{}');
      await writeFile(join(dir, 'Mods/Shared (v 2)/Shared.modinfo'), '');
      // Another mod's description lying about does not make its folder a mod.
      await writeFile(join(dir, 'plain/Other.modinfo'), '');
      return dir;
    }

    it('not in a project, an exported mod or the game’s own folders, at any depth', async () => {
      const dir = await places();
      const why = (d: string) => whyNotHere(join(dir, d), [join(dir, 'far/MODS')]);
      expect(await why('One')).toMatch(/is the folder of a project/);
      for (const d of ['One/assets', 'One/assets/deep/er', 'One/assets/not/there/yet']) expect(await why(d), d).toMatch(/is inside the project “.*One”/);
      for (const d of ['Mods/Saga (v 1)', 'Mods/Saga (v 1)/SQL', 'Mods/Shared (v 2)', 'Mods/Shared (v 2)/Art']) expect(await why(d), d).toMatch(/the folder of an exported mod/);
      for (const d of [`My Games/${GAME}`, `My Games/${GAME}/MODS/x`, `My Games/${GAME}/Saves`, "lib/steamapps/common/Sid Meier's Civilization V/Assets", 'far/MODS', 'far/MODS/in']) expect(await why(d), d).toMatch(/one of Civilization V’s own folders/);
      for (const d of ['.', 'Mods', 'My Games', 'lib', 'far', 'plain', 'plain/below']) expect(await why(d), d).toBeNull();
    });

    it('nor by a link, whichever end lies in one', async () => {
      const dir = await places();
      await symlink(join(dir, 'One/assets'), join(dir, 'plain/link'));
      await symlink(join(dir, 'plain'), join(dir, 'One/out'));
      await symlink(join(dir, 'far/MODS'), join(dir, 'plain/mods'));
      expect(await whyNotHere(join(dir, 'plain/link'))).toMatch(/inside the project/);
      expect(await whyNotHere(join(dir, 'plain/link/deep'))).toMatch(/inside the project/);
      expect(await whyNotHere(join(dir, 'plain/link/not/yet'))).toMatch(/inside the project/);
      expect(await whyNotHere(join(dir, 'One/out/below'))).toMatch(/inside the project/);
      expect(await whyNotHere(join(dir, 'plain/mods/in'), [join(dir, 'far/MODS')])).toMatch(/own folders/);
    });

    it('is not proposed either, and nothing is made there', async () => {
      const dir = await places();
      const inside = join(dir, 'One/assets');
      expect(await projectsFolder([{ dir: join(inside, 'deep') }, { dir: join(dir, 'plain/Old') }], '/docs')).toBe(join(dir, 'plain'));
      expect(await projectsFolder([], join(dir, 'One'))).toBeUndefined();
      const place = await newProjectPlace(inside, 'Two');
      await expect(createProjectIn(place, place.folder, newProject('Two', 'me'))).rejects.toThrow(/inside the project/);
      expect(await readdir(inside)).toEqual(['deep']);
    });
  });

  it('only a real project’s file marks a project, and Documents passed over for one says so', async () => {
    const dir = await fresh();
    const docs = join(dir, 'Documents');
    await mkdir(join(docs, PROJECT_FILE), { recursive: true });
    const free = async (what: string) => expect([await whyNotHere(docs), await projectsFolder([], docs), hasProjectFile(docs)], what).toEqual([null, docs, false]);
    await free('a folder of that name');
    await rm(join(docs, PROJECT_FILE), { recursive: true });
    for (const other of ['', '{}', '{ "name": "a package of another program" }']) {
      await writeFile(join(docs, PROJECT_FILE), other);
      expect([await whyNotHere(docs), await projectsFolder([], docs)], other).toEqual([null, docs]);
    }
    const kinds: [string, string | Buffer][] = [[PROJECT_FILE, REAL], [`${PROJECT_FILE}.bak`, REAL], [PROJECT_FILE, Buffer.from('\ufeff' + REAL, 'utf16le')]];
    for (const [name, text] of kinds) {
      await rm(docs, { recursive: true });
      await mkdir(docs);
      await writeFile(join(docs, name), text);
      expect(await projectsFolder([], docs), name).toBeUndefined();
      expect(await whyNoFolder(docs)).toBe(`The file of a project, project.5cam.json, lies in “${docs}” itself, so 5CAM does not put other projects there. Move it, with the “assets” folder beside it if there is one, into a folder of its own; or choose another place with “Change place…”.`);
    }
    expect(await whyNoFolder(undefined)).toBe('5CAM found no folder to keep projects in. Choose one with “Change place…”.');
  });

  it('made to be filled first, it is no project until its first save', async () => {
    const dir = await fresh();
    const place = await newProjectPlace(dir, 'Pole');
    expect(await createProjectIn(place, place.folder, newProject('Pole', 'me'), [], true)).toEqual({ stamp: null });
    expect(await readdir(place.folder)).toEqual(['assets']);
  });

  it('a project file that cannot be written is said as that, not as a folder that could not be made', async () => {
    const dir = await fresh();
    const place = await newProjectPlace(dir, 'Wave');
    for (const [code, words] of [['EACCES', /^5CAM is not allowed to write the project file in “.*Wave”\./], ['ENOSPC', /^The project file could not be written in “.*Wave”, because the disk is full\. Make some room/], ['EIO', /^5CAM could not write the project file in “.*Wave”\./]] as const) {
      vi.mocked(createProjectFiles).mockRejectedValueOnce(Object.assign(new Error(`${code}: no`), { code, syscall: 'open' }));
      const { said, technical } = failureWords(await createProjectIn(place, place.folder, newProject('Wave', 'me')).catch((e: unknown) => e));
      expect(said).toMatch(words);
      expect(said).not.toMatch(/make a folder/);
      expect(technical).toContain(code);
      // Taken away again, so the same name can be tried again.
      expect(await readdir(dir)).toEqual([]);
    }
    await createProjectIn(place, place.folder, newProject('Wave', 'me'));
  });

  it('the folder chosen, and the one for the zip, are remembered, also out of a damaged settings file', async () => {
    const file = join(await fresh(), 'settings.json');
    const store = new SettingsStore(file, () => undefined);
    store.setProjectsDir('/home/me/Mods');
    store.setZipDir('/home/me/Desktop');
    store.setLastExportDir('/MODS');
    expect([new SettingsStore(file).projectsDir(), new SettingsStore(file).zipDir()]).toEqual(['/home/me/Mods', '/home/me/Desktop']);
    await writeFile(file, (await readFile(file, 'utf8')).replace(/\}\s*$/, ', "recen'));
    expect([store.projectsDir(), store.zipDir(), store.getLastExportDir()]).toEqual(['/home/me/Mods', '/home/me/Desktop', '/MODS']);
    store.setZipDir(undefined);
    expect([store.zipDir(), store.projectsDir()]).toEqual([undefined, '/home/me/Mods']);
  });
});
