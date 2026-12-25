/**
 * Preload bridge: the narrow, typed API the GUI uses to reach the filesystem
 * through the main process.
 */

import { contextBridge, ipcRenderer } from 'electron';
import type { FiveCamApi } from './api';
import { cleanIpcError } from './ipcError';

/** `ipcRenderer.invoke`, with Electron's "Error invoking remote method" wrapper taken off failures. */
function call<T>(channel: string, ...args: unknown[]): Promise<T> {
  return ipcRenderer.invoke(channel, ...args).catch((err: unknown) => {
    throw cleanIpcError(err);
  });
}

type HistoryHandler = Parameters<FiveCamApi['onHistoryRequest']>[0];
let historyHandler: HistoryHandler | null = null;
// With no project open there are only the boxes of the start page: the browser's own undo is theirs.
ipcRenderer.on('app:history', (_event, what: 'undo' | 'redo') => void (historyHandler ? historyHandler(what) : document.execCommand(what)));

type CloseHandler = Parameters<FiveCamApi['onCloseRequest']>[0];
let closeHandler: CloseHandler | null = null;
// The main process asks before the window closes; answer once pending edits are saved.
// The answer names the request, so a late answer to an earlier close cannot satisfy a later one.
ipcRenderer.on('app:flushBeforeClose', (_event, request: unknown) => {
  const run: CloseHandler = closeHandler ?? (() => Promise.resolve(true));
  run()
    .catch(() => false)
    .then((ok) => ipcRenderer.invoke('app:flushed', ok, request));
});

const offeredHandlers = new Set<() => void>();
// A second launch passed a project file and this window has none open.
ipcRenderer.on('project:offered', () => {
  for (const h of offeredHandlers) h();
});

const api: FiveCamApi = {
  initialProject: () => call('project:initial'),
  confirmProject: (projectDir) => call('project:confirmOpen', projectDir),
  onProjectOffered: (handler) => {
    offeredHandlers.add(handler);
    return () => void offeredHandlers.delete(handler);
  },
  theme: () => call('app:theme'),
  setTheme: (theme) => call('app:setTheme', theme),
  newProjectFolder: (name, wishes) => call('project:newFolder', name, wishes),
  chooseProjectsHome: (instead) => call('project:chooseHome', instead),
  createProject: (name, authors, folder, toFill, wishes) => call('project:create', name, authors, folder, toFill, wishes),
  openProject: () => call('project:open'),
  recentProjects: () => call('project:recent'),
  openRecentProject: (dir) => call('project:openRecent', dir),
  forgetRecentProject: (dir) => call('project:forgetRecent', dir),
  closeProject: () => call('project:close'),
  saveProject: (projectDir, project, keepFiles) => call('project:save', projectDir, project, keepFiles),
  saveMedia: (dir, name, bytes, kind) => call('asset:saveMedia', dir, name, bytes, kind),
  importAsset: (projectDir) => call('asset:import', projectDir),
  readAssetDataUrl: (projectDir, fileName) => call('asset:readDataUrl', projectDir, fileName),
  exportMod: (projectDir, project, profileId, choice) => call('mod:export', projectDir, project, profileId, choice),
  exportFolder: () => call('mod:exportFolder'),
  exportFolderPlace: () => call('mod:exportFolderPlace'),
  chooseExportFolder: () => call('mod:chooseExportFolder'),
  zipFolder: () => call('mod:zipFolder'),
  chooseZipFolder: (toBuild) => call('mod:chooseZipFolder', toBuild),
  detectModsFolders: () => call('civ5:detectModsFolders'),
  leaderLines: () => call('civ5:leaderLines'),
  inspectMod: (checkSources) => call('mod:inspect', checkSources),
  learnMod: () => call('mod:learn'),
  showFolder: (path) => call('shell:showFolder', path),
  onCloseRequest: (handler) => {
    closeHandler = handler;
    return () => {
      if (closeHandler === handler) closeHandler = null;
    };
  },
  onHistoryRequest: (handler) => {
    historyHandler = handler;
    return () => {
      if (historyHandler === handler) historyHandler = null;
    };
  },
};

contextBridge.exposeInMainWorld('fiveCam', api);
