/**
 * The types of the preload bridge, kept apart from `index.ts` so the renderer
 * can import them without importing `electron` (whose types bring in Node's:
 * `tsconfig.web.json` checks the renderer with no Node types).
 */

import type { ArtAsset, ModProject, ValidationIssue } from '../core/types';
import type { ExplainEntry } from '../core/generate';
import type { ModinfoInspection } from '../core/inspect';
import type { LeaderLinesResult } from '../core/schema/leaderDialog';
import type { FailedMeanwhile } from '../core/failureWords';
import type { OtherModSchema } from '../core/otherMods';

/** A mod read for the settings it adds (main/otherModFiles.ts). */
export interface LearnedMod {
  file: string;
  id: string | null;
  name: string;
  learned: OtherModSchema;
  /** The mods it cannot run without (`<Dependencies>` in its `.modinfo`): for a mod that adds nothing, the ones it builds on. */
  buildsOn?: string[];
  /** The mods it only loads after when they are there (`<References>`): it works without them. */
  loadsAfter?: string[];
}

export interface ExportReport {
  modDir: string;
  /** Path to the .zip when the chosen profile packages one. */
  zipPath?: string;
  /** The zip went into a folder chosen for it, not beside the mod's folder. */
  zipApart?: boolean;
  /** Label of the export profile used. */
  profile?: string;
  fileCount: number;
  warnings: ValidationIssue[];
  explain: ExplainEntry[];
  /** Folders beside the mod folder holding another version of this same mod: the game lists each. */
  otherVersions?: string[];
  /** The folder chosen for exports is not one the game reads mods from; its MODS folder, when it is known. */
  notInMods?: { modsFolder?: string };
  /**
   * The project as exported, with its database identities frozen. The
   * renderer keeps those identities, so the next save records them.
   */
  project?: ModProject;
  /** Saving those identities found the project file changed by another program: that version is kept under this name. */
  keptAside?: string;
}

/**
 * An export that stopped before writing anything, because something in the way is not this project's own unchanged
 * export (core/write.ts ExportConflict): the user decides. Agreeing sends `fingerprint` back as `replace`.
 */
export interface ExportConflictInfo {
  conflict: {
    items: { kind: 'foreign' | 'otherProject' | 'edited' | 'otherCopy'; path: string; is?: 'folder' | 'zip' | 'file'; otherName?: string; otherFolder?: string; changed?: string[] }[];
    fingerprint: string;
  };
}

/** How the app looks: `system` is as the computer is set. */
export type Theme = 'light' | 'dark' | 'system';

/** What a save tells the window (main/projectStore.ts SaveReport). */
interface SaveReport {
  keptAside?: string;
  droppedAssets?: string[];
  cleanUpStoppedBy?: string[];
}

/** Why a project's backup copy was opened instead of its file. */
export interface RecoveryInfo {
  /** Plain words: what was wrong with the project file. */
  reason: string;
  /** The technical text, shown folded away. */
  details: string;
  /** Where the damaged file was kept (moved aside, so the next save cannot replace it). */
  damagedCopy?: string;
}

/** A project opened or created through the main process. */
export interface OpenedProject {
  projectDir: string;
  project: ModProject;
  /** True when the project file was missing or damaged and its backup copy was opened instead. */
  recovered?: boolean;
  /** Why the backup was opened, when it was. */
  recovery?: RecoveryInfo;
  /** The file was in an older format: it is saved in the current one, and the old file is kept once as `copy`. */
  upgraded?: UpgradeInfo;
  /** What the loader dropped from a current file that it could not use, per item, in words. */
  tidied?: string[];
}

/** A project opened from a file an older version of the app saved. */
export interface UpgradeInfo {
  /** The format the file was in. */
  from: number;
  /** The name the old file is kept under in the project folder on the first save (`project.5cam.json.format6`). */
  copy: string;
  /** Items whose lists held the same entry twice, merged into one on the upgrade ("Atlantis": City names), in words. */
  merged?: string[];
  /** What else the upgrade changed or removed, per item ("Warrior": Combat strength is 12, …), in words. */
  changed?: string[];
}

/** The folder a new project would get (main/newProjectFolder.ts). */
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
}

/** There is no such folder now: the one chosen for new projects is not there, or cannot hold them any more. */
export interface NoProjectsFolder {
  chosen: string;
  why: string;
  /** Where 5CAM would put this project meanwhile, once the person says so. */
  instead?: string;
}

/** What the person asked for besides the mod's name: their own name for the folder, or the empty folder they chose itself. */
export interface FolderWishes {
  called?: string | undefined;
  itself?: boolean | undefined;
}

/** Where the zip to share goes: `dir` is null for the project's build folder; `there` is false for a chosen folder that is gone. */
export interface ZipPlace {
  dir: string | null;
  there: boolean;
}

/** One row of the Welcome page's recent projects. */
export interface RecentProjectInfo {
  dir: string;
  name: string;
  /** False when the folder no longer holds the project (moved or deleted). */
  available: boolean;
}

export interface FiveCamApi {
  /**
   * A project waiting to be opened (the startup one, or a second launch's).
   * It is only read: call `confirmProject` with its folder once it is taken,
   * or it never becomes the window's open project.
   */
  initialProject(): Promise<OpenedProject | null>;
  /** Take the project `initialProject` served: the main process opens it for this window. */
  confirmProject?(projectDir: string): Promise<void>;
  theme(): Promise<Theme>;
  /** At once, and remembered. */
  setTheme(theme: Theme): Promise<void>;
  /** A second launch offered a project: call `initialProject` to get it. Returns an unsubscribe. */
  onProjectOffered?(handler: () => void): () => void;
  /** The folder a new project of this name would get: shown before it is made. Nothing is written. */
  newProjectFolder(name: string, wishes?: FolderWishes): Promise<NewProjectPlace | NoProjectsFolder>;
  /** Pick (and remember) the folder new projects are made in; false when cancelled. `instead`: take the one offered while the chosen one is not there, for this run. */
  chooseProjectsHome(instead?: boolean): Promise<boolean>;
  /** Make the project in `folder`, as `newProjectFolder` gave it; refused when that is not the one it would get now. `toFill`: the project file is written by the first save, once an example's parts and pictures are in it. */
  createProject(name: string, authors: string, folder: string, toFill?: boolean, wishes?: FolderWishes): Promise<OpenedProject | null>;
  openProject(): Promise<OpenedProject | null>;
  /** Projects opened recently, newest first. */
  recentProjects(): Promise<RecentProjectInfo[]>;
  /** Open a project from the recent list (only listed folders are accepted). */
  openRecentProject(dir: string): Promise<OpenedProject>;
  /** Take a project off the recent list. Its files are not touched. */
  forgetRecentProject(dir: string): Promise<void>;
  /** Tell the main process the window's project is closed. */
  closeProject(): Promise<void>;
  /**
   * Save the project. The report (optional, so an older bridge or a test's fake may resolve nothing) says when another
   * program had replaced the file and where that version was kept, and which unused picture records were left out.
   * `keepFiles`: files in assets/ the project no longer uses but an Undo of a delete still needs; the clean-up leaves them.
   */
  saveProject(projectDir: string, project: ModProject, keepFiles?: string[]): Promise<SaveReport | void>;
  saveMedia(projectDir: string, name: string, bytes: Uint8Array, kind: 'png' | 'wav' | 'pack'): Promise<ArtAsset>;
  importAsset(projectDir: string): Promise<ArtAsset | null>;
  readAssetDataUrl(projectDir: string, fileName: string): Promise<string>;
  /**
   * Export the mod. Null when the folder picker was cancelled; a conflict when something in the way needs the user's
   * choice (call again with `{ replace: fingerprint }` once they agree: it goes to the bin).
   */
  exportMod(projectDir: string, project: ModProject, profileId: string, choice?: { replace?: string }): Promise<ExportReport | ExportConflictInfo | null>;
  /** The MODS folder exports go to without asking, or null until one has been chosen. */
  exportFolder(): Promise<string | null>;
  /**
   * Whether the game reads mods from that folder, and if not, its MODS folder when it is known; null when none is chosen.
   * Optional so an older bridge (and a test's fake) without it says nothing.
   */
  exportFolderPlace?(): Promise<{ isMods: boolean; modsFolder?: string } | null>;
  /** Pick (and remember) the MODS folder exports go to; null when cancelled. */
  chooseExportFolder(): Promise<string | null>;
  /** Where the zip to share goes. */
  zipFolder(): Promise<ZipPlace>;
  /** Pick (and remember) the folder the zip goes in, or with `toBuild` go back to the project's build folder; gives the place after it. */
  chooseZipFolder(toBuild?: boolean): Promise<ZipPlace>;
  /** Civ V MODS folders detected on this machine (most-likely first); a hint, not forced. */
  detectModsFolders(): Promise<string[]>;
  /**
   * The game leaders' own words, read once a session from the user's own Civilization V install (read-only); `found:
   * false` when it is not found. Optional so an older bridge (and a test's fake) without it means "not found".
   */
  leaderLines?(): Promise<LeaderLinesResult>;
  /**
   * Pick the .modinfo of a mod this one needs and read what its database files add: its id, name and the
   * settings it adds. Read-only. Optional so an older bridge (and a test's fake) without it falls back to inspectMod.
   */
  learnMod?(): Promise<LearnedMod | null>;
  /** Inspect-only: pick an existing mod's .modinfo and report its contents. Read-only. */
  inspectMod(checkSources?: boolean): Promise<{ file: string; inspection: ModinfoInspection } | null>;
  /** Show a folder in the file manager: the open project, or a folder an export wrote. */
  showFolder(path: string): Promise<void>;
  /**
   * Register what to do when the window is closing: save, and resolve true
   * when nothing is left unsaved, or with what failed when all is saved but a file
   * could not be added or an export was not made. Returns a function that unregisters it.
   */
  onCloseRequest(handler: () => Promise<boolean | FailedMeanwhile>): () => void;
  /** Register what Undo and Redo in the Edit menu do while a project is open. Returns a function that unregisters it. */
  onHistoryRequest(handler: (what: 'undo' | 'redo') => void): () => void;
}
