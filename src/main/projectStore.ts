/**
 * Project file IPC: create, open (by picking, or from the recent list), save,
 * close, and the startup auto-open. The only place that reads or writes
 * `project.5cam.json`; the file work itself is in projectFiles.ts (atomic,
 * durable writes with a kept backup). The folder a window may save into is the
 * one this process opened for it (Session), never a path the renderer sends.
 */

import { app, BrowserWindow, dialog, ipcMain, shell, type IpcMainInvokeEvent, type OpenDialogOptions } from 'electron';
import { existsSync } from 'node:fs';
import { basename, dirname, join } from 'node:path';
import { openKeptCopy } from '../core/damagedProject';
import { seemsBlank } from '../core/exportNames';
import { defaultTypePrefix, newProject } from '../core/factory';
import type { ModProject } from '../core/types';
import {
  assertSavePayload,
  clearSaveScratch,
  compactAssetRecords,
  hasProjectFile,
  PROJECT_FILE,
  readProjectAt,
  type Recovery,
  type Upgrade,
  referencedAssetIds,
  removeUnreferencedAssets,
  saveFailure,
  writeProjectFileAtomic,
} from './projectFiles';
import { assertHoldsProjects, createProjectIn, itselfPlace, newProjectPlace, projectsFolder, whyNoFolder, whyNotChosen, type FolderWishes, type NewProjectPlace, type NoProjectsFolder } from './newProjectFolder';
import { withFrozenIds } from '../core/adoptIds';
import { inTurn } from './exportedNames';
import type { Session } from './session';
import { settings } from './settings';
import { trustedSender } from './ipcGuard';
import { detectMods, documentsFolder } from './exportService';
import { sourceInfoReader } from './sourceInfo';
import { startupProjectArg } from './windowPolicy';

interface OpenedProject {
  projectDir: string;
  project: ModProject;
  /** True when the project file was missing or damaged and its backup copy was opened instead. */
  recovered?: boolean;
  /** Why the backup was opened, when it was. */
  recovery?: Recovery;
  /** The file was in an older format: saved in the current one, the old file kept once beside it. */
  upgraded?: Upgrade;
  /** What the loader dropped from a current file that it could not use, per item, in words. */
  tidied?: string[];
}

/** What registerProjectHandlers gives the app: a way to hand a second launch's project to the window. */
export interface ProjectHandlers {
  /** Open `file`, a second launch's, in the window when it has no project open or on its way; else say why it was not opened. */
  offerOpen(win: BrowserWindow, file: string): void;
  /** The window's page stopped: nothing is open there now. Gives the way to have its project opened when the page starts again, or null when there is no saved one. */
  pageStopped(windowId: number): (() => void) | null;
}

/** Tells the user a project another launch was given is not opened, and what to do. */
function sayProjectOpen(win: BrowserWindow | null, file: string): void {
  const message = {
    type: 'info' as const,
    message: 'A project is already open.',
    detail: `5CAM opens one project at a time. Close the open project, then open this one again:\n${file}`,
  };
  void (win ? dialog.showMessageBox(win, message) : dialog.showMessageBox(message));
}

/**
 * Where a project folder picker starts: beside the most recent project, else
 * where new projects go. Electron 43 and later open a picker with no starting folder in
 * Downloads and stop remembering the last one, so every picker names one.
 */
function projectPickerStart(): string | undefined {
  const recent = settings().recentProjects()[0]?.dir;
  if (recent && existsSync(dirname(recent))) return dirname(recent);
  const home = settings().projectsDir();
  return home && existsSync(home) ? home : documentsFolder();
}

async function pickFolder(e: IpcMainInvokeEvent, options: OpenDialogOptions): Promise<string | null> {
  const start = projectPickerStart();
  if (options.defaultPath === undefined && start !== undefined) options = { ...options, defaultPath: start };
  const owner = BrowserWindow.fromWebContents(e.sender);
  const picked = owner ? await dialog.showOpenDialog(owner, options) : await dialog.showOpenDialog(options);
  return picked.canceled || picked.filePaths.length === 0 ? null : picked.filePaths[0]!;
}

/** What a save tells the window. */
interface SaveReport {
  /** Another program had changed the project file since it was opened: that version is kept under this name. */
  keptAside?: string;
  /** Asset records left out of the file: nothing uses them and their files are gone (the window drops them too). */
  droppedAssets?: string[];
  /** Kept copies of the project file that cannot be read, so files nothing uses are not cleared away: each named once while the app runs. */
  cleanUpStoppedBy?: string[];
}

/**
 * Only a folder's own `project.5cam.json` is opened: a save writes that name, so opening `copy.5cam.json` would let
 * the next save overwrite the project beside it, and list it as recent under its folder.
 */
function assertProjectFileName(file: string): void {
  const name = basename(file);
  // Windows file names ignore letter case.
  const ok = process.platform === 'linux' ? name === PROJECT_FILE : name.toLowerCase() === PROJECT_FILE;
  if (!ok) {
    throw new Error(
      `5CAM opens the file named ${PROJECT_FILE} in a project’s folder, and “${name}” is another file. ${openKeptCopy(name, PROJECT_FILE)}`
    );
  }
}

export function registerProjectHandlers(session: Session): ProjectHandlers {
  /** The kept copies the user was told stop the clean-up of unused files (SaveReport.cleanUpStoppedBy), by path. */
  const toldOfCopies = new Set<string>();
  /** Folders made for a project whose first save is still to come: listed as recent with it. */
  const unlisted = new Set<string>();
  /** The project's map scripts and model files: a large one in a worker, so the window never freezes. */
  const readSource = sourceInfoReader(__dirname);
  /** Read the project in `file`, with the stamp of the file as read; nothing is opened yet. */
  const readFor = async (file: string): Promise<{ opened: OpenedProject; stamp: string | null }> => {
    assertProjectFileName(file);
    const { project, recovered, recovery, upgraded, tidied, stamp } = await readProjectAt(file, readSource);
    const projectDir = dirname(file);
    const upgrade = { ...(upgraded ? { upgraded } : {}), ...(tidied ? { tidied } : {}) };
    const opened = recovered ? { projectDir, project, recovered, ...(recovery ? { recovery } : {}), ...upgrade } : { projectDir, project, ...upgrade };
    return { opened, stamp };
  };
  /** Open the project in `file` for the asking window, and list it as recent. */
  const openFor = async (windowId: number, file: string): Promise<OpenedProject> => {
    const { opened, stamp } = await readFor(file);
    session.open(windowId, opened.projectDir, stamp);
    settings().addRecent(opened.projectDir, opened.project.properties.name);
    return opened;
  };
  const asFile = (arg: string) => (arg.endsWith('.json') && !hasProjectFile(arg) ? arg : join(arg, PROJECT_FILE));

  // A project waiting to be opened: the one passed on the command line (or
  // FIVECAM_OPEN_PROJECT, development runs only) at startup, then one a second
  // launch passed. The renderer asks once at startup and after each second
  // launch; each is served once, so a reload cannot replace the project the
  // user has open since. It is only read here: the renderer may ignore it (a
  // project was opened meanwhile), so the window's open project changes only
  // when the renderer confirms it took this one (project:confirmOpen).
  // One waiting while another is served is never dropped in silence: it is opened if that one cannot be read, else the
  // user is told, as when a project was open already.
  let initialServed = false;
  let startup: Promise<unknown> | null = null;
  let queued: string | null = null;
  const offer = async (windowId: number, arg: string): Promise<OpenedProject> => {
    const { opened, stamp } = await readFor(asFile(arg));
    session.offer(windowId, opened.projectDir, opened.project.properties.name, stamp);
    return opened;
  };
  ipcMain.handle('project:initial', async (e) => {
    const windowId = trustedSender(e);
    const refuseQueued = () => {
      if (queued !== null) sayProjectOpen(BrowserWindow.fromWebContents(e.sender), queued);
      queued = null;
    };
    const arg = initialServed ? undefined : startupProjectArg(app.isPackaged, process.env, process.argv.slice(1));
    initialServed = true;
    if (arg) {
      const reading = offer(windowId, arg);
      startup = reading.catch(() => undefined);
      try {
        const opened = await reading;
        refuseQueued();
        return opened;
      } catch (err) {
        // The renderer shows why, and asks again for the one waiting.
        if (queued !== null) e.sender.send('project:offered');
        throw err;
      }
    }
    await startup;
    if (queued === null) return null;
    if (session.isTaken(windowId)) {
      refuseQueued();
      return null;
    }
    const file = queued;
    queued = null;
    return offer(windowId, file);
  });

  // The renderer took the project project:initial served: open it for the window.
  ipcMain.handle('project:confirmOpen', async (e, projectDir: unknown) => {
    const windowId = trustedSender(e);
    const taken = session.takeOffer(windowId, projectDir);
    if (!taken) throw new Error('That project was not offered to this window.');
    settings().addRecent(taken.dir, taken.name);
  });

  /** The folder chosen for new projects this run, used even when the settings file cannot be written. */
  let chosenHome: string | undefined;
  /** The person agreed to use another folder while the chosen one cannot be: for this run only, and never remembered. */
  let insteadAgreed = false;
  const placeFor = async (name: unknown, wishes?: unknown): Promise<NewProjectPlace | NoProjectsFolder> => {
    const { called, itself } = (wishes && typeof wishes === 'object' ? wishes : {}) as Record<keyof FolderWishes, unknown>;
    const folderName = typeof called === 'string' && !seemsBlank(called) ? called : String(name);
    const mods = await detectMods();
    const chosen = chosenHome ?? settings().projectsDir();
    const why = chosen === undefined ? null : await whyNotChosen(chosen, mods);
    if (chosen !== undefined && why === null) {
      const own = await itselfPlace(chosen);
      if (own && itself === true) return own;
      return { ...(await newProjectPlace(chosen, folderName, true)), ...(own ? { empty: true } : {}) };
    }
    const parent = await projectsFolder(settings().recentProjects(), documentsFolder(), mods);
    if (chosen !== undefined && why !== null && !insteadAgreed) return { chosen, why, ...(parent !== undefined ? { instead: parent } : {}) };
    if (parent === undefined) throw new Error(await whyNoFolder(documentsFolder(), mods));
    return newProjectPlace(parent, folderName);
  };

  // The folder a new project of this name would get, for the window to show before anything is made.
  ipcMain.handle('project:newFolder', async (e, name: unknown, wishes: unknown): Promise<NewProjectPlace | NoProjectsFolder> => {
    trustedSender(e);
    return placeFor(name, wishes);
  });

  // "Change place…" beside it: where new projects go from now on. False when the picker was cancelled. `instead`: while
  // the folder chosen cannot be used, the one offered in its place, which is not remembered.
  ipcMain.handle('project:chooseHome', async (e, instead: unknown): Promise<boolean> => {
    trustedSender(e);
    if (instead === true) return (insteadAgreed = true);
    const now = await placeFor('').catch(() => undefined);
    const start = now && ('parent' in now ? now.parent : now.instead);
    const dir = await pickFolder(e, { title: 'Choose where new projects go', ...(start !== undefined ? { defaultPath: start } : {}), properties: ['openDirectory', 'createDirectory'] });
    if (!dir) return false;
    await assertHoldsProjects(dir, await detectMods());
    chosenHome = dir;
    insteadAgreed = false;
    settings().setProjectsDir(dir);
    return true;
  });

  // `shown`: the folder the window showed. Another than the one worked out now is refused, so the window names no path.
  // `toFill`: made from an example, whose parts and pictures the window adds first; its first save makes it a project.
  // `wishes`: as for project:newFolder.
  ipcMain.handle('project:create', async (e, name: string, authors: string, shown: unknown, toFill: unknown, wishes: unknown) => {
    const windowId = trustedSender(e);
    // The identifier prefix is filled in from the name, so a new item named like a game one never clashes with it.
    const project = newProject(String(name), String(authors), { typePrefix: defaultTypePrefix(String(name)) });
    const place = await placeFor(name, wishes);
    if ('chosen' in place) throw new Error('Nothing was made: the folder chosen for new projects cannot be used now. “Its folder” says why, and what you can do.');
    const dir = place.folder;
    const { stamp } = await createProjectIn(place, String(shown), project, await detectMods(), toFill === true);
    if (place.itself) {
      // It is a project now, and holds no others: the next one goes beside it.
      chosenHome = undefined;
      settings().setProjectsDir(undefined);
    }
    session.open(windowId, dir, stamp, true);
    if (toFill === true) unlisted.add(dir);
    else settings().addRecent(dir, project.properties.name);
    return { projectDir: dir, project };
  });

  ipcMain.handle('project:open', async (e) => {
    const windowId = trustedSender(e);
    // Select the project folder, not the JSON file
    // directly: if a cut-off save left only project.5cam.json.bak, the file
    // itself can't be picked, but readProjectAt opens the backup from the folder.
    const dir = await pickFolder(e, { title: 'Open a 5CAM project folder', properties: ['openDirectory'] });
    if (!dir) return null;
    return openFor(windowId, join(dir, PROJECT_FILE));
  });

  // Recent projects for the Welcome page. Only folders on this list can be
  // opened by path, so the renderer cannot name an arbitrary folder.
  ipcMain.handle('project:recent', async (e) => {
    trustedSender(e);
    return settings()
      .recentProjects()
      .map((p) => ({ ...p, available: hasProjectFile(p.dir) }));
  });

  ipcMain.handle('project:openRecent', async (e, dir: string) => {
    const windowId = trustedSender(e);
    if (typeof dir !== 'string' || !settings().isRecent(dir)) throw new Error('That folder is not in the list of recent projects any more. Choose “Open project folder…” to open it.');
    return openFor(windowId, join(dir, PROJECT_FILE));
  });

  ipcMain.handle('project:forgetRecent', async (e, dir: string) => {
    trustedSender(e);
    if (typeof dir === 'string') settings().removeRecent(dir);
  });

  ipcMain.handle('project:close', async (e) => {
    session.close(trustedSender(e));
  });

  ipcMain.handle('project:save', async (e, projectDir: string, payload: unknown, keepFiles?: unknown): Promise<SaveReport> => {
    const windowId = trustedSender(e);
    const dir = session.requireProject(windowId, projectDir);
    // Check the payload before writing: a malformed one would replace a good
    // file with one that cannot be opened again.
    assertSavePayload(payload);
    // Records of pictures nothing uses and whose files are gone are not saved again.
    // Nor are the files of a part deleted in this window lost while its Undo is offered: the window names them. A name
    // can only spare a file from the clean-up, never reach one.
    const undoable = Array.isArray(keepFiles) ? keepFiles.filter((f): f is string => typeof f === 'string') : [];
    const { project, dropped, written } = await inTurn(dir, async () => {
      // Sent before the window took the names an export has fixed meanwhile: they are not lost from the file again.
      const names = session.exportedNames(windowId);
      const named = names ? withFrozenIds(payload, names) : payload;
      const compact = await compactAssetRecords(dir, named, new Set([...session.pendingAssets, ...undoable]));
      // A file another program put there since this window read or wrote it is kept beside it, not lost.
      const written = await writeProjectFileAtomic(dir, compact.project, { expected: session.stamp(windowId), ours: session.wroteStamp(windowId) }).catch(async (err: unknown) => {
        throw await saveFailure(dir, err);
      });
      session.setStamp(windowId, written.stamp);
      if (names && named === payload) session.setExportedNames(windowId, undefined);
      return { ...compact, written };
    });
    // With that state safely on disk, images no component uses any more can go.
    // Imports this session that the saved project now uses stop being protected.
    const referenced = referencedAssetIds(project);
    const used = new Set(project.assets.filter((a) => referenced.has(a.id)).map((a) => a.fileName));
    for (const f of [...session.pendingAssets]) if (used.has(f)) session.pendingAssets.delete(f);
    const stoppedBy: string[] = [];
    // To the bin, never deleted: a copy of the project kept in another folder may still use them.
    const toBin = (path: string) => shell.trashItem(path);
    await clearSaveScratch(dir, toBin);
    await removeUnreferencedAssets(dir, project, new Set([...session.pendingAssets, ...undoable]), stoppedBy, toBin);
    const untold = stoppedBy.filter((name) => !toldOfCopies.has(join(dir, name)));
    for (const name of untold) toldOfCopies.add(join(dir, name));
    if (unlisted.delete(dir)) settings().addRecent(dir, project.properties.name);
    else settings().renameRecent(dir, project.properties.name);
    return { ...(written.keptAside ? { keptAside: written.keptAside } : {}), ...(dropped.length ? { droppedAssets: dropped } : {}), ...(untold.length ? { cleanUpStoppedBy: untold } : {}) };
  });

  return {
    offerOpen: (win, file) => {
      // Another launch's may be waiting still: one of the two can open, and the first came first.
      if (session.isTaken(win.webContents.id) || (queued !== null && queued !== file)) {
        sayProjectOpen(win, file);
        return;
      }
      queued = file;
      win.webContents.send('project:offered');
    },
    pageStopped: (windowId) => {
      const dir = session.folder(windowId);
      session.close(windowId);
      return dir !== undefined && hasProjectFile(dir) ? () => { queued = join(dir, PROJECT_FILE); } : null;
    },
  };
}
