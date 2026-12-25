/**
 * Existing-mod inspection IPC: read a chosen `.modinfo` and report what's in it.
 * Strictly read-only — it never writes, converts, or loads a project. The reading runs in a worker (otherModRead.ts).
 */

import { BrowserWindow, dialog, ipcMain, type IpcMainInvokeEvent, type OpenDialogOptions } from 'electron';
import { dirname } from 'node:path';
import { trustedSender } from './ipcGuard';
import { documentsFolder } from './exportService';
import { detectCiv5ModsFolders } from './civ5Mods';
import { settings } from './settings';

/**
 * Pick a mod's `.modinfo`, owned by the asking window; null when cancelled. `from` is where it starts: the MODS folder,
 * as the editor's hint says, or the folder the last mod was read from; the other when that one is not known.
 */
async function pickModinfo(e: IpcMainInvokeEvent, title: string, from: 'mods' | 'last'): Promise<string | null> {
  // Electron 43+ opens a picker with no starting folder in Downloads, so one is always named.
  const last = settings().importDir('modinfo');
  const mods = async () => (await detectCiv5ModsFolders(documentsFolder()))[0];
  const start = (from === 'mods' ? ((await mods()) ?? last) : (last ?? (await mods()))) ?? documentsFolder();
  const options: OpenDialogOptions = {
    title,
    ...(start ? { defaultPath: start } : {}),
    properties: ['openFile'],
    filters: [{ name: 'Mod description file', extensions: ['modinfo'] }],
  };
  // Owned by the asking window, so the picker is modal to it like the others.
  const owner = BrowserWindow.fromWebContents(e.sender);
  const picked = owner ? await dialog.showOpenDialog(owner, options) : await dialog.showOpenDialog(options);
  if (picked.canceled || picked.filePaths.length === 0) return null;
  settings().setImportDir('modinfo', dirname(picked.filePaths[0]!));
  return picked.filePaths[0]!;
}

export function registerInspectHandlers(): void {
  // Another mod this one builds on: its id and name, and the settings its database files add.
  ipcMain.handle('mod:learn', async (e) => {
    trustedSender(e);
    const file = await pickModinfo(e, 'Choose the mod this one needs: the description file in its folder', 'mods');
    if (!file) return null;
    const { readOtherModInWorker } = await import('./otherModRead');
    return readOtherModInWorker(__dirname, { read: 'learn', file });
  });
  ipcMain.handle('mod:inspect', async (e, checkSources: unknown) => {
    trustedSender(e);
    const file = await pickModinfo(e, 'Look inside a mod: choose the description file in its folder', 'last');
    if (!file) return null;
    const { readOtherModInWorker } = await import('./otherModRead');
    return readOtherModInWorker(__dirname, { read: 'inspect', file, sources: checkSources === true });
  });
}
