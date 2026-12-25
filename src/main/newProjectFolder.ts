/**
 * Where a new project goes: a folder 5CAM makes, named after the mod or as the person says, in the folder they keep
 * projects in; or an empty folder they chose, itself. The window shows the whole path first and sends it back, and the
 * project is made only where that path still is the one worked out here, so nothing is made that was not shown, and
 * nothing that is there is written into. Electron-free.
 */

import { existsSync, statSync } from 'node:fs';
import { mkdir, readdir, realpath, rmdir } from 'node:fs/promises';
import { basename, dirname, join, relative, resolve } from 'node:path';
import { BUILD_AUDIT_FILE } from '../core/build';
import { PROJECT_FILE, projectFolderName } from '../core/exportNames';
import { withSystemWords } from '../core/failureWords';
import { failureKind } from '../core/failureKind';
import type { ModProject } from '../core/types';
import { CIV5_FOLDER } from './civ5Game';
import { sameFolder } from './folderNames';
import { isModsFolder, isSettingsFolder } from './modsFolder';
import { createProjectFiles, isFreeFolder, isProjectFolder, type WrittenProject } from './projectFiles';

/** The folder a new project would get. */
export interface NewProjectPlace {
  /** The folder it is made in; the project's own with `itself`. */
  parent: string;
  /** The project's own folder, not there yet but with `itself`. */
  folder: string;
  /** The name something in `parent` has already, when the folder has a number for that. */
  taken?: string;
  /** `parent` was chosen by the person and is empty, so the project may go into it itself. */
  empty?: true;
  /** It does. */
  itself?: true;
  /** `parent` is Documents and not there yet: it is made with the project. Any other parent that has gone is not made again. */
  makeParent?: true;
}

/** There is no such folder now: the one chosen for new projects is not there, or cannot hold them any more. */
export interface NoProjectsFolder {
  chosen: string;
  why: string;
  /** Where 5CAM would put this project meanwhile, once the person says so. */
  instead?: string;
}

/** What the person asked for besides the mod's name. */
export interface FolderWishes {
  /** Their own name for the folder. */
  called?: string | undefined;
  /** The project goes into the empty folder they chose, not into one made there. */
  itself?: boolean | undefined;
}

const isFolder = (path: string): boolean => {
  try {
    return statSync(path).isDirectory();
  } catch {
    return false;
  }
};

/**
 * The folder new projects go in while none is chosen: the one the last project lies in; else Documents. Never one
 * {@link whyNotHere} refuses. `mods`: the game's MODS folders found on this computer.
 */
export async function projectsFolder(recent: readonly { dir: string }[], documents: string | undefined, mods: readonly string[] = []): Promise<string | undefined> {
  for (const dir of recent.map((r) => dirname(r.dir))) if (isFolder(dir) && !(await whyNotHere(dir, mods))) return dir;
  // Documents may not have been made yet.
  return documents !== undefined && !(await whyNotHere(documents, mods)) ? documents : undefined;
}

/** Why the folder chosen for new projects cannot be used now, in words, or null when it can. */
export async function whyNotChosen(chosen: string, mods: readonly string[] = []): Promise<string | null> {
  return isFolder(chosen) ? whyNotHere(chosen, mods) : `The folder chosen for new projects, “${chosen}”, is not there now. If it is on a drive that is not connected, connect it and choose “Look again”, or choose another place.`;
}

/** `dir` and every folder around it, the nearest first. */
function around(dir: string): string[] {
  const out = [resolve(dir)];
  for (let up = dirname(out[0]!); up !== out.at(-1); up = dirname(up)) out.push(up);
  return out;
}

/** Where `dir` really is, links followed; the part of it that is not there yet stays as written. */
async function realPlace(dir: string): Promise<string> {
  for (const at of around(dir)) {
    const real = await realpath(at).catch(() => undefined);
    if (real !== undefined) return join(real, relative(at, resolve(dir)));
  }
  return resolve(dir);
}

/** Whether a folder is a mod as an export writes it: it has the export's own list of files, or the .modinfo named as the folder is. */
async function isMod(dir: string): Promise<boolean> {
  const names = await readdir(dir).catch((): string[] => []);
  const own = [basename(dir), basename(dir).replace(/ \(v \d+\)$/, '')].map((n) => `${n}.modinfo`.toLowerCase());
  return names.some((n) => n === BUILD_AUDIT_FILE || own.includes(n.toLowerCase()));
}

/** Whether a folder is where the game itself is installed, by its name under Steam's or by its program in it. */
async function isGameInstall(dir: string): Promise<boolean> {
  if (basename(dir).toLowerCase() === CIV5_FOLDER.toLowerCase() && basename(dirname(dir)).toLowerCase() === 'common') return true;
  return (await readdir(dir).catch((): string[] => [])).some((n) => /^civilizationv(_dx11|_tablet)?\.exe$/i.test(n));
}

/**
 * Why new projects cannot go in `dir`, in words, or null when they can: it is, or lies at any depth in, another project
 * (whose copy or removal would take the new one along), a mod an export makes again, or a folder of the game's (which
 * would find the new project's own exports there). Asked of the path as it is written and of the place its links lead to.
 */
export async function whyNotHere(dir: string, mods: readonly string[] = []): Promise<string | null> {
  const self = resolve(dir);
  const real = await realPlace(dir);
  for (const at of new Set([...around(self), ...around(real)])) {
    const itself = at === self || at === real;
    if (await isProjectFolder(at))
      return itself
        ? `“${dir}” is the folder of a project. Choose the folder it lies in: 5CAM makes a folder for the new project there.`
        : `“${dir}” is inside the project “${at}”. Copying or deleting that project would take the new one with it. Choose a folder outside it.`;
    if ((await isModsFolder(at, mods)) || (await isSettingsFolder(at)) || (await isGameInstall(at)))
      return `“${dir}” is ${itself ? '' : 'inside '}one of Civilization V’s own folders. Choose a folder of your own for your projects, such as Documents. 5CAM puts the finished mod where the game looks for it when you export.`;
    if (await isMod(at))
      return `“${dir}” is ${itself ? '' : 'inside '}the folder of an exported mod${itself ? '' : `, “${at}”`}. Exporting that mod again replaces everything in it. Choose a folder outside it.`;
  }
  return null;
}

/** What is said when {@link projectsFolder} finds none: why Documents, where most people's would be, is passed over. */
export async function whyNoFolder(documents: string | undefined, mods: readonly string[] = []): Promise<string> {
  if (documents !== undefined && (await isProjectFolder(documents)))
    return `The file of a project, ${PROJECT_FILE}, lies in “${documents}” itself, so 5CAM does not put other projects there. Move it, with the “assets” folder beside it if there is one, into a folder of its own; or choose another place with “Change place…”.`;
  const why = documents === undefined ? null : await whyNotHere(documents, mods);
  return why ? `5CAM keeps new projects in Documents, but cannot now. ${why}` : '5CAM found no folder to keep projects in. Choose one with “Change place…”.';
}

/** Refuse a folder chosen for new projects that cannot hold them ({@link whyNotHere}). */
export async function assertHoldsProjects(dir: string, mods: readonly string[] = []): Promise<void> {
  const why = await whyNotHere(dir, mods);
  if (why) throw new Error(why);
}

/**
 * The folder a project called `name` would get in `parent`. Whatever has the name already, a file or a folder, keeps it.
 * `chosen`: the person chose `parent`, so it is there or nothing is made.
 */
export async function newProjectPlace(parent: string, name: string, chosen = false): Promise<NewProjectPlace> {
  let there: string[];
  let makeParent = false;
  try {
    there = await readdir(parent);
  } catch (err) {
    // Documents may not have been made yet.
    if (chosen || (err as NodeJS.ErrnoException).code !== 'ENOENT') throw notMade(parent, err);
    there = [];
    makeParent = true;
  }
  // Disks that ignore letter case, or how an accent is written, see one name in two spellings.
  const fold = (n: string) => n.normalize('NFC').toLowerCase();
  const names = new Set(there.map(fold));
  const wanted = projectFolderName(name);
  const folder = projectFolderName(name, (n) => names.has(fold(n)));
  return { parent, folder: join(parent, folder), ...(folder !== wanted ? { taken: wanted } : {}), ...(makeParent ? { makeParent } : {}) };
}

/** The empty folder the person chose, for the project itself; null when it is not empty now. */
export async function itselfPlace(chosen: string): Promise<NewProjectPlace | null> {
  return (await isFreeFolder(chosen)) ? { parent: chosen, folder: chosen, empty: true, itself: true } : null;
}

/** What a folder that could not be made is said as. */
function notMade(where: string, err: unknown): Error {
  const code = (err as NodeJS.ErrnoException | null)?.code;
  const why = failureKind(err, process.platform)
    ? `5CAM is not allowed to make a folder in “${where}”.`
    : code === 'ENOSPC' || code === 'EDQUOT'
      ? `The disk that holds “${where}” is full.`
      : `5CAM could not make a folder in “${where}”.`;
  return new Error(withSystemWords(`${why} Choose another place with “Change place…”, then create the project again.`, err), { cause: err });
}

/** What a project file that could not be written into its new folder is said as. */
function notWritten({ folder, itself }: NewProjectPlace, err: unknown): Error {
  const { code } = (err ?? {}) as { code?: unknown };
  const kind = failureKind(err, process.platform);
  const why =
    kind === 'refused'
      ? `5CAM is not allowed to write the project file in “${folder}”.`
      : kind
        ? `Another program kept 5CAM from writing the project file in “${folder}”.`
        : code === 'ENOSPC' || code === 'EDQUOT'
          ? `The project file could not be written in “${folder}”, because the disk is full.`
          : `5CAM could not write the project file in “${folder}”.`;
  const cure = code === 'ENOSPC' || code === 'EDQUOT' ? 'Make some room on it, or choose another place with “Change place…”' : 'Choose another place with “Change place…”';
  return new Error(withSystemWords(`${why} ${cure}, then create the project again.${!itself && existsSync(folder) ? ' 5CAM made that folder and could not take it away again: you can delete it.' : ''}`, err), { cause: err });
}

/** Make the folder the person was shown, unless it is an empty one of theirs, and the project in it. `mods` as for {@link projectsFolder}, `toFill` as for createProjectFiles. */
export async function createProjectIn(place: NewProjectPlace, shown: string, project: ModProject, mods: readonly string[] = [], toFill = false): Promise<WrittenProject | { stamp: null }> {
  const changed = () => new Error('The folder this project was to go in has changed since it was shown, so nothing was made. Check the folder shown now, then create the project again.');
  if (!sameFolder(shown, place.folder)) throw changed();
  await assertHoldsProjects(place.parent, mods);
  if (place.itself && !(await isFreeFolder(place.folder))) throw changed();
  try {
    if (!place.itself) {
      if (place.makeParent) await mkdir(place.parent, { recursive: true });
      // Not `recursive`: a folder made by something else in this moment is an error, never the project's.
      await mkdir(place.folder);
    }
  } catch (err) {
    if ((err as NodeJS.ErrnoException).code === 'EEXIST') throw changed();
    throw notMade(place.parent, err);
  }
  try {
    return await createProjectFiles(place.folder, project, toFill);
  } catch (err) {
    // Only the one made here, and only while it is empty.
    if (!place.itself) await rmdir(place.folder).catch(() => undefined);
    throw notWritten(place, err);
  }
}
