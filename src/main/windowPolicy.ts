/**
 * Window security and appearance decisions, as pure functions so they can be
 * unit-tested without Electron: which environment variables a build obeys,
 * which URLs the window may show, which IPC senders are trusted, the menu, and
 * the background colour shown before the stylesheet loads.
 */

import type { MenuItemConstructorOptions } from 'electron';
import { join, resolve } from 'node:path';
import { hasProjectFile, PROJECT_FILE } from './projectFiles';

/**
 * The dev server URL to load instead of the built files. Only a development
 * run obeys it: a packaged app given ELECTRON_RENDERER_URL would otherwise load
 * any web page with the preload bridge (and so the filesystem) attached.
 */
export function devRendererUrl(isPackaged: boolean, env: NodeJS.ProcessEnv): string | undefined {
  return !isPackaged && env.ELECTRON_RENDERER_URL ? env.ELECTRON_RENDERER_URL : undefined;
}

/** Where the headless smoke test writes its screenshot; development runs only. */
export function smokeShotPath(isPackaged: boolean, env: NodeJS.ProcessEnv): string | undefined {
  return !isPackaged && env.FIVECAM_SMOKE_SHOT ? env.FIVECAM_SMOKE_SHOT : undefined;
}

/**
 * The project a command line names, as the whole path of its file: the file itself (the OS passes it when the file is
 * opened with the app), or a folder that holds one, or its backup copy. A relative path is meant from `cwd`. Anything
 * else (a switch, a folder of something else) is not for the app and is passed over.
 */
function projectFileArg(argv: readonly string[], cwd: string): string | undefined {
  for (const arg of argv) {
    if (!arg || arg.startsWith('-')) continue;
    const path = resolve(cwd, arg);
    // First, since a folder can be named as a project's file is.
    if (hasProjectFile(path)) return join(path, PROJECT_FILE);
    if (arg.endsWith('.5cam.json')) return path;
  }
  return undefined;
}

/**
 * The project file a second launch was given (itself or by its folder), as a whole path: a relative one is meant from the folder that launch was
 * started in (`workingDirectory`), not from the first one's. `argv` is the second launch's own, its program first.
 */
export function secondLaunchFile(argv: readonly string[], workingDirectory: string): string | undefined {
  return projectFileArg(argv.slice(1), workingDirectory);
}

/**
 * The project to open at startup: one named on the command line, or (development
 * runs only, like the other test variables) FIVECAM_OPEN_PROJECT, a project
 * file or folder. A packaged app ignores the variable, so nothing in the
 * environment can make it open a project the user did not pick.
 */
export function startupProjectArg(isPackaged: boolean, env: NodeJS.ProcessEnv, argv: readonly string[], cwd = process.cwd()): string | undefined {
  const fromEnv = !isPackaged && env.FIVECAM_OPEN_PROJECT ? env.FIVECAM_OPEN_PROJECT : undefined;
  return fromEnv ?? projectFileArg(argv, cwd);
}

/**
 * Whether `url` is the app's own page (`appUrl`, the URL the window loaded):
 * the same origin for the dev server, the same file for the built app. Used
 * to refuse navigation away from the app and IPC from any other frame.
 */
export function isAppUrl(url: string | undefined | null, appUrl: string): boolean {
  if (!url) return false;
  let u: URL;
  let app: URL;
  try {
    u = new URL(url);
    app = new URL(appUrl);
  } catch {
    return false;
  }
  if (u.protocol !== app.protocol) return false;
  if (u.protocol === 'file:') {
    try {
      return decodeURIComponent(u.pathname) === decodeURIComponent(app.pathname);
    } catch {
      return false; // a broken %-code names no file
    }
  }
  return u.origin === app.origin;
}

/** The page background (`--bg` in tokens.css) for each theme, shown before the CSS loads. */
export const WINDOW_BACKGROUND = { light: '#f6f5f2', dark: '#141413' } as const;

export function windowBackground(dark: boolean): string {
  return dark ? WINDOW_BACKGROUND.dark : WINDOW_BACKGROUND.light;
}

/**
 * The application menu. A packaged app gets no developer tools and no reload
 * (a reload would drop unsaved edits); a development run keeps Electron's
 * standard View menu with both. Undo and Redo in the Edit menu ask the window (`history`): Electron's own take back
 * typing in whichever box had it last, not the project's last change.
 */
export function menuTemplate(isPackaged: boolean, history: (what: 'undo' | 'redo') => void): MenuItemConstructorOptions[] {
  const view: MenuItemConstructorOptions = isPackaged
    ? {
        label: 'View',
        submenu: [{ role: 'resetZoom' }, { role: 'zoomIn' }, { role: 'zoomOut' }, { type: 'separator' }, { role: 'togglefullscreen' }],
      }
    : { role: 'viewMenu' };
  return [
    { role: 'fileMenu' },
    {
      label: 'Edit',
      submenu: [
        { label: 'Undo', accelerator: 'Ctrl+Z', click: () => history('undo') },
        { label: 'Redo', accelerator: 'Ctrl+Y', click: () => history('redo') },
        { type: 'separator' },
        { role: 'cut' }, { role: 'copy' }, { role: 'paste' }, { role: 'delete' }, { type: 'separator' }, { role: 'selectAll' },
      ],
    },
    view,
    { role: 'windowMenu' },
  ];
}
