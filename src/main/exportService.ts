/**
 * Mod export IPC: resolve the chosen profile, build the mod (text + DDS art +
 * .modinfo), write it to disk atomically, and optionally zip it. Exports either
 * into the user's Civ V MODS folder (remembered after the first successful
 * export, changed with "Change…") or the project build/; the zip to share goes
 * beside it there, or into a folder chosen for it.
 */

import { app, BrowserWindow, dialog, ipcMain, shell, type IpcMainInvokeEvent } from 'electron';
import { mkdir } from 'node:fs/promises';
import { assertProjectPayload } from './projectFiles';
import { exportFolderChoice, runExport, zipFolderChoice, type ExportChoice, type ZipPlace } from './exportRun';
import { buildInWorker } from './exportBuild';
import { detectCiv5ModsFolders } from './civ5Mods';
import { exportPlace, settleExportFolder } from './modsFolder';
import { settings } from './settings';
import { classifyError, logDiagnostic } from './diagnostics';
import { keepExportedNames } from './exportedNames';
import type { Session } from './session';
import { trustedSender } from './ipcGuard';

/** Electron's Documents folder, which the user may have moved; undefined if Electron cannot say. */
export function documentsFolder(): string | undefined {
  try {
    return app.getPath('documents');
  } catch {
    return undefined;
  }
}

/** The folder MODS-folder exports go to: the one chosen this session, else the remembered one, if it still exists. */
let folderChoice: ReturnType<typeof exportFolderChoice> | null = null;
function exportFolder() {
  folderChoice ??= exportFolderChoice(settings());
  return folderChoice;
}
const rememberedExportDir = () => exportFolder().current();

/** The folder the zip to share goes in: the one chosen this session, else the remembered one, else none (the build folder). */
let zipChoice: ReturnType<typeof zipFolderChoice> | null = null;
function zipFolder() {
  zipChoice ??= zipFolderChoice(settings());
  return zipChoice;
}

/** Ask where the zip to share goes, and remember it. Null when cancelled. */
async function pickZipFolder(e: IpcMainInvokeEvent): Promise<string | null> {
  const { dir, there } = zipFolder().current();
  const start = dir !== null && there ? dir : documentsFolder();
  const options = {
    title: 'Choose the folder the .zip goes in',
    ...(start !== undefined ? { defaultPath: start } : {}),
    properties: ['openDirectory' as const, 'createDirectory' as const],
  };
  const owner = BrowserWindow.fromWebContents(e.sender);
  const picked = owner ? await dialog.showOpenDialog(owner, options) : await dialog.showOpenDialog(options);
  const chosen = picked.canceled ? undefined : picked.filePaths[0];
  if (chosen === undefined) return null;
  zipFolder().choose(chosen);
  return chosen;
}

/** The MODS folders found on this computer. */
export const detectMods = () => detectCiv5ModsFolders(documentsFolder());

/** Where the MODS folder picker opens: the remembered folder (unless the game does not read it: modsFolder.ts), a detected MODS folder, else Documents. */
export function modsPickerStart(remembered: string | undefined, detected: readonly string[], documents: string | undefined): string | undefined {
  return remembered ?? detected[0] ?? documents;
}

/** The folder picker's title, with where the game keeps its MODS folder on this system. */
export function modsPickerTitle(platform: NodeJS.Platform): string {
  const where =
    platform === 'win32' ? "Documents/My Games/Sid Meier's Civilization 5/MODS"
    : "usually .local/share/Aspyr/Sid Meier's Civilization 5/MODS in your home folder";
  return `Choose your Civilization V MODS folder (${where})`;
}

/** Ask for the folder exports go to; one the game does not read is asked about before anything goes there. Null when cancelled. */
async function pickModsFolder(e: IpcMainInvokeEvent): Promise<string | null> {
  const owner = BrowserWindow.fromWebContents(e.sender);
  const dir = await settleExportFolder(() => showModsPicker(e), detectMods, async ({ message, detail, buttons, answers }) => {
    const box = { type: 'question' as const, message, detail, buttons, defaultId: 0, cancelId: answers.indexOf('again'), noLink: true };
    return (owner ? await dialog.showMessageBox(owner, box) : await dialog.showMessageBox(box)).response;
  });
  // The game makes its MODS folder the first time it runs; chosen before that, it is made here. If it cannot be, the export says so.
  if (dir !== null) await mkdir(dir, { recursive: true }).catch(() => undefined);
  return dir;
}

async function showModsPicker(e: IpcMainInvokeEvent): Promise<string | null> {
  // Open the picker at the remembered folder, else a detected MODS folder, so
  // the user usually only has to confirm; else Documents (Electron 43+ opens a
  // picker with no starting folder in Downloads).
  const detected = await detectMods();
  const remembered = rememberedExportDir();
  const kept = remembered !== undefined && (!detected.length || (await exportPlace(remembered, detected)).isMods) ? remembered : undefined;
  const defaultPath = modsPickerStart(kept, detected, documentsFolder());
  const options = {
    title: modsPickerTitle(process.platform),
    ...(defaultPath !== undefined ? { defaultPath } : {}),
    properties: ['openDirectory' as const, 'createDirectory' as const],
  };
  const owner = BrowserWindow.fromWebContents(e.sender);
  const picked = owner ? await dialog.showOpenDialog(owner, options) : await dialog.showOpenDialog(options);
  return picked.canceled || picked.filePaths.length === 0 ? null : picked.filePaths[0]!;
}

/** The renderer's answer to a conflict, kept to its one known field. */
function exportChoice(value: unknown): ExportChoice {
  const replace = (value as { replace?: unknown } | null)?.replace;
  return typeof replace === 'string' && /^[0-9a-f]{64}$/.test(replace) ? { replace } : {};
}

/** Exports being made now, so closing the window meanwhile says what it waits for. */
let running = 0;
export function exportRunning(): boolean {
  return running > 0;
}

export function registerExportHandlers(session: Session): void {
  // Exports run one at a time per destination (core/write.ts); the build runs in a worker thread (exportBuild.ts).
  const build = buildInWorker(__dirname);
  ipcMain.handle('mod:export', async (e, projectDir: string, project: unknown, profileId: string, choice: unknown) => {
    const windowId = trustedSender(e);
    const dir = session.requireProject(windowId, projectDir);
    // The same check as a save: the export's frozen copy comes back to be kept.
    assertProjectPayload(project, 'exported');
    // Counted from when the folders are chosen: a person thinking in a picker is no part of it.
    let started = Date.now();
    running++;
    try {
      return await runExport(
        {
          session,
          remembered: rememberedExportDir,
          pick: () => pickModsFolder(e),
          remember: (folder) => exportFolder().choose(folder),
          place: async (folder) => exportPlace(folder, await detectMods()),
          zipPlace: () => zipFolder().current(),
          pickZip: () => pickZipFolder(e),
          // Something in the way that the user agreed to replace goes to the bin, never deleted.
          discard: (path) => shell.trashItem(path),
          exportedFrom: (modDir) => settings().exportedFrom(modDir),
          recordExport: (modDir, from) => settings().recordExport(modDir, from),
          keepNames: (asSent, frozen) => keepExportedNames(session, windowId, dir, asSent, frozen),
          begun: () => {
            started = Date.now();
          },
          build,
        },
        dir,
        project,
        profileId,
        exportChoice(choice)
      );
    } catch (err) {
      // No mod holds the names it was to fix: the window's saves are its own again.
      session.setExportedNames(windowId, undefined);
      // Structured, secret-free failure diagnostic: a sanitized error category,
      // never the raw message (which can carry export/asset paths).
      logDiagnostic({
        stage: 'export',
        ok: false,
        durationMs: Date.now() - started,
        components: project.components.length,
        error: classifyError(err),
      });
      throw err;
    } finally {
      running--;
    }
  });

  // The folder MODS-folder exports go to without asking, or null until one is chosen.
  ipcMain.handle('mod:exportFolder', async (e) => {
    trustedSender(e);
    return rememberedExportDir() ?? null;
  });

  // Whether the game reads mods from it: said beside it when it does not.
  ipcMain.handle('mod:exportFolderPlace', async (e) => {
    trustedSender(e);
    const dir = rememberedExportDir();
    return dir === undefined ? null : exportPlace(dir, await detectMods());
  });

  // "Change…": pick a new MODS folder and remember it.
  ipcMain.handle('mod:chooseExportFolder', async (e) => {
    trustedSender(e);
    const dir = await pickModsFolder(e);
    // Used from now on even if the settings file cannot be written: what the panel shows is where exports go.
    if (dir) exportFolder().choose(dir);
    return dir;
  });

  // Where the zip to share goes: a chosen folder, or null for the project's build folder.
  ipcMain.handle('mod:zipFolder', async (e): Promise<ZipPlace> => {
    trustedSender(e);
    return zipFolder().current();
  });

  // "Change…" beside it, and back to the build folder (`toBuild`). Gives the place as it is after.
  ipcMain.handle('mod:chooseZipFolder', async (e, toBuild: unknown): Promise<ZipPlace> => {
    trustedSender(e);
    if (toBuild === true) zipFolder().choose(null);
    else await pickZipFolder(e);
    return zipFolder().current();
  });
}
