/**
 * Media IPC: import pictures and recordings into the project's assets/ folder, and read one
 * back as a data URL for previews. The project folder must be
 * the one open in the asking window (Session), and every path is containment-
 * checked on its real path (`realAssetPath`) so neither a crafted file name nor
 * a link can reach outside the project.
 */

import { MAX_WAV_BYTES, checkWav } from '../core/art/wav';
import { saveMedia, writeMedia } from './saveMedia';
import { BrowserWindow, dialog, ipcMain, app } from 'electron';
import { readFile, stat } from 'node:fs/promises';
import { readRegularFile } from './regularFile';
import { dirname } from 'node:path';
import { newLocalId } from '../core/ids';
import type { ArtAsset } from '../core/types';
import { realAssetPath } from './projectFiles';
import { checkImportablePng, MAX_IMAGE_BYTES, MAX_IMAGE_SIDE, readPngSize } from './pngInfo';
import type { Session } from './session';
import { settings } from './settings';
import { trustedSender } from './ipcGuard';

export function registerAssetHandlers(session: Session): void {
  ipcMain.handle('asset:saveMedia', (e, dir: string, name: string, bytes: Uint8Array, kind: 'png' | 'wav' | 'pack') =>
    saveMedia(session.requireProject(trustedSender(e), dir), name, bytes, kind, session.pendingAssets));

  ipcMain.handle('asset:import', async (e, projectDir: string): Promise<ArtAsset | null> => {
    const windowId = trustedSender(e);
    const dir = session.requireProject(windowId, projectDir);
    const owner = BrowserWindow.fromWebContents(e.sender);
    // Electron 43+ opens a picker with no starting folder in Downloads: start where the last picture came from, else in Pictures.
    const options = {
      title: 'Import a PNG image',
      defaultPath: settings().importDir('picture') ?? app.getPath('pictures'),
      properties: ['openFile' as const],
      filters: [{ name: 'PNG images', extensions: ['png'] }],
    };
    const picked = owner ? await dialog.showOpenDialog(owner, options) : await dialog.showOpenDialog(options);
    if (picked.canceled || picked.filePaths.length === 0) return null;
    const source = picked.filePaths[0]!;
    settings().setImportDir('picture', dirname(source));
    if ((await stat(source)).size > MAX_IMAGE_BYTES) {
      throw new Error(`That image file is too large. Use a PNG under ${MAX_IMAGE_BYTES / 1024 / 1024} MB.`);
    }
    // Read once, check that buffer, and write that same buffer: the file on
    // disk could change between a check and a second read.
    const buffer = await readRegularFile(source);
    const { width, height } = await checkImportablePng(buffer);
    const id = newLocalId();
    const fileName = `${id}.png`;
    // Protected from the clean-up before the file exists (see writeImportedAsset).
    await writeMedia(dir, fileName, buffer, session.pendingAssets);
    return {
      id,
      fileName,
      originalName: source.split(/[\\/]/).pop() ?? fileName,
      width,
      height,
    };
  });

  ipcMain.handle('asset:readDataUrl', async (e, projectDir: string, fileName: string) => {
    const dir = session.requireProject(trustedSender(e), projectDir);
    const path = realAssetPath(dir, fileName);
    const info = await stat(path);
    const audio = fileName.endsWith('.wav');
    if (!info.isFile() || info.size > (audio ? MAX_WAV_BYTES : MAX_IMAGE_BYTES)) throw new Error('The media file is missing or too large.');
    const buffer = await readFile(path);
    if (audio) checkWav(buffer);
    else {
      // The import refuses a picture this large, so this one was put in the folder by hand: the window would unpack it whole.
      const size = readPngSize(buffer);
      if (size && Math.max(size.width, size.height) > MAX_IMAGE_SIDE) throw new Error(`The picture is ${size.width}×${size.height} pixels. Pictures can be at most ${MAX_IMAGE_SIDE} pixels on a side.`);
    }
    return `data:${audio ? 'audio/wav' : 'image/png'};base64,${buffer.toString('base64')}`;
  });
}
