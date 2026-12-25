/**
 * Electron main process: window lifecycle and the IPC wiring point. The actual
 * filesystem work lives in focused services (project/asset/export/inspect); the
 * renderer never touches the disk directly.
 *
 * Security: one instance at a time (a second launch focuses the first, so two
 * processes never write one project); the window may show only the app's own
 * page; IPC answers only that page (ipcGuard); a packaged build ignores the
 * development environment variables and has no developer tools in its menu.
 */

import { app, BrowserWindow, dialog, ipcMain, Menu, nativeTheme, shell } from 'electron';
import { writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';
import linuxIcon from '../../build/icons/128.png?asset';
import { detectCiv5ModsFolders } from './civ5Mods';
import { leaderLinesForApp } from './leaderLinesService';
import { isFailedMeanwhile, type FailedMeanwhile } from '../core/failureWords';
import type { Theme } from '../preload/api';
import { settings } from './settings';
import { registerProjectHandlers, type ProjectHandlers } from './projectStore';
import { closeQuestionText, createCloseGuard } from './closeGuard';
import { createPageStopped } from './pageStopped';
import { registerAssetHandlers } from './assetStore';
import { documentsFolder, exportRunning, registerExportHandlers } from './exportService';
import { registerInspectHandlers } from './inspectService';
import { Session } from './session';
import { setAppUrl, trustedSender } from './ipcGuard';
import { outliveClosedOutput } from './closedOutput';
import { drawnScript, takeSmokeShot } from './smokeShot';
import { devRendererUrl, isAppUrl, menuTemplate, secondLaunchFile, smokeShotPath, startupProjectArg, windowBackground } from './windowPolicy';

// Before anything is printed.
outliveClosedOutput();

const session = new Session();
/** How long a closing window waits for the renderer to save before asking what to do. */
const FLUSH_TIMEOUT_MS = 10_000;

/** Each window's handler for the renderer's "saved, you may close" answer, by webContents id. */
const pendingClose = new Map<number, (ok: boolean | FailedMeanwhile, request: number) => void>();
/** Set by before-quit: a window that closes after saving then quits the app. */
let quitting = false;
let projectHandlers: ProjectHandlers | null = null;

async function createWindow(): Promise<void> {
  const win = new BrowserWindow({
    width: 1440,
    height: 920,
    minWidth: 1100,
    minHeight: 700,
    title: 'FiveCivAlakazam: Civilization V Mod Maker',
    // Windows takes the icon from the packaged app; a Linux window has only what it is given.
    ...(process.platform === 'linux' ? { icon: linuxIcon } : {}),
    // The page's own colour, so a dark-mode window is not white before the CSS loads.
    backgroundColor: windowBackground(nativeTheme.shouldUseDarkColors),
    webPreferences: {
      preload: join(__dirname, '../preload/index.js'),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true,
    },
  });

  const devUrl = devRendererUrl(app.isPackaged, process.env);
  const indexFile = join(__dirname, '../renderer/index.html');
  const appUrl = devUrl ?? pathToFileURL(indexFile).href;
  setAppUrl(appUrl);

  // The window shows the app and nothing else: no navigation away, no new windows.
  win.webContents.on('will-navigate', (event, url) => {
    if (!isAppUrl(url, appUrl)) event.preventDefault();
  });
  win.webContents.setWindowOpenHandler(() => ({ action: 'deny' }));
  win.webContents.on('will-attach-webview', (event) => event.preventDefault());

  // Closing: ask the renderer to save what is pending first.
  // The rules (slow save, failed save, quitting) are in closeGuard.ts.
  const contentsId = win.webContents.id;
  const guard = createCloseGuard({
    timeoutMs: FLUSH_TIMEOUT_MS,
    requestFlush: (request) => win.webContents.send('app:flushBeforeClose', request),
    ask: async (question, failed, withdrawn) => {
      const { message, detail, buttons } = closeQuestionText(question, exportRunning(), failed);
      const { response } = await dialog.showMessageBox(win, { type: 'warning', buttons, defaultId: 0, cancelId: 0, message, detail, signal: withdrawn });
      if (response === 1) return 'close';
      return question === 'slow' ? 'wait' : 'stay';
    },
    askFailed: (err) => console.error('[fivecam] the question at closing could not be shown', err),
    close: () => {
      pendingClose.delete(contentsId);
      win.close();
    },
    quitting: () => quitting,
    quit: () => app.quit(),
    cancelQuit: () => {
      quitting = false;
    },
  });
  pendingClose.set(contentsId, (ok, request) => guard.flushed(ok, request));
  const page = createPageStopped({
    forget: () => {
      const clear = guard.forget();
      return { reopen: projectHandlers?.pageStopped(contentsId) ?? null, clear };
    },
    ask: async (question) => (await dialog.showMessageBox(win, { type: 'error', ...question, defaultId: 0, cancelId: 0 })).response,
    // The window can be closed while the question stands.
    restart: () => win.isDestroyed() || win.webContents.reload(),
    close: () => win.isDestroyed() || win.close(),
  });
  win.webContents.on('render-process-gone', (_event, { reason }) => void page.stopped(reason));
  win.on('close', (event) => {
    if (!page.gone() && !guard.onClose()) event.preventDefault();
  });
  win.on('closed', () => {
    pendingClose.delete(contentsId);
    session.close(contentsId);
  });

  const loaded = devUrl ? win.loadURL(devUrl) : win.loadFile(indexFile);

  // Headless smoke test (development runs only): render, screenshot, exit.
  const shot = smokeShotPath(app.isPackaged, process.env);
  if (!shot) return loaded;
  app.exit(await takeSmokeShot({
    loaded,
    drawn: () => win.webContents.executeJavaScript(drawnScript(startupProjectArg(app.isPackaged, process.env, process.argv.slice(1)) !== undefined)),
    picture: async () => {
      const image = await win.webContents.capturePage();
      return { png: image.toPNG(), pixels: image.toBitmap() };
    },
    save: (picture) => writeFile(shot, picture),
    say: (line) => console.error(`[fivecam] ${line}`),
  }));
}

/** Single wiring point for every renderer→main channel, grouped by service. */
function registerIpcHandlers(): void {
  projectHandlers = registerProjectHandlers(session);
  registerAssetHandlers(session);
  registerExportHandlers(session);
  registerInspectHandlers();

  // The Civ V MODS folders detected on this machine (most-likely first), for the
  // renderer to show as a hint. Suggestions only — the user still picks the folder.
  ipcMain.handle('civ5:detectModsFolders', async (e) => {
    trustedSender(e);
    return detectCiv5ModsFolders(documentsFolder());
  });

  // The game leaders' own words, read from the user's own Civilization V install in a worker thread with a memory cap
  // and a time limit (never shipped with 5CAM; read-only, bounded: src/main/civ5Game.ts). `found: false` with why.
  ipcMain.handle('civ5:leaderLines', async (e) => {
    trustedSender(e);
    return leaderLinesForApp();
  });

  // "Open folder": only the open project or a folder an export wrote this
  // session, and shown in the file manager (never opened or run).
  ipcMain.handle('shell:showFolder', async (e, path: unknown) => {
    const windowId = trustedSender(e);
    if (!session.mayShow(windowId, path)) throw new Error('That folder cannot be shown.');
    shell.showItemInFolder(path);
  });

  // The renderer's answer to app:flushBeforeClose, naming the request it answers.
  // Light, dark, or as the computer. Electron passes it to the page as the system setting, which the style's theme.js follows.
  ipcMain.handle('app:theme', async (e): Promise<Theme> => {
    trustedSender(e);
    return nativeTheme.themeSource;
  });
  ipcMain.handle('app:setTheme', async (e, theme: unknown): Promise<void> => {
    trustedSender(e);
    if (theme !== 'light' && theme !== 'dark' && theme !== 'system') return;
    nativeTheme.themeSource = theme;
    settings().setTheme(theme);
  });
  ipcMain.handle('app:flushed', async (e, ok: unknown, request: unknown) => {
    const id = trustedSender(e);
    if (typeof request === 'number') pendingClose.get(id)?.(isFailedMeanwhile(ok) ? ok : ok === true, request);
  });
}

// One instance at a time: a second launch hands over to the first window.
if (!app.requestSingleInstanceLock()) {
  app.quit();
} else {
  app.on('second-instance', (_event, argv, workingDirectory) => {
    const win = BrowserWindow.getAllWindows()[0];
    if (!win) return;
    if (win.isMinimized()) win.restore();
    win.focus();
    // A project file the second launch was given: open it here when this
    // window has none open, else say why it was not opened.
    const file = secondLaunchFile(argv, workingDirectory);
    if (file) projectHandlers?.offerOpen(win, file);
  });
  app.on('before-quit', () => {
    quitting = true;
  });

  app.whenReady().then(() => {
    Menu.setApplicationMenu(Menu.buildFromTemplate(menuTemplate(app.isPackaged, (what) => (BrowserWindow.getFocusedWindow() ?? BrowserWindow.getAllWindows()[0])?.webContents.send('app:history', what))));
    nativeTheme.themeSource = settings().theme();
    registerIpcHandlers();
    void createWindow();
    app.on('activate', () => {
      if (BrowserWindow.getAllWindows().length === 0) void createWindow();
    });
  });

  app.on('window-all-closed', () => {
    app.quit();
  });
}
