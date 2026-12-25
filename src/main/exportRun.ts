/**
 * One mod export, free of Electron: build the mod from the frozen project,
 * zip it if the profile says so, write it atomically, and report. The folder
 * picker and the settings are passed in (see exportService.ts), so the rules
 * (export to the remembered folder; remember a picked one only after the
 * export worked) are unit-tested.
 */

import { existsSync } from 'node:fs';
import { realpath } from 'node:fs/promises';
import { join, resolve } from 'node:path';
import { getExportProfile } from '../core/exportProfiles';
import { modFolderName } from '../core/exportNames';
import { addSentence } from '../core/failureWords';
import { freezeDatabaseIds } from '../core/migrate';
import { ExportConflictError, exportFolderOwnership, normalModId, writeModToDisk, zipPathOf, type ExportConflict } from '../core/write';
import type { BuiltFile, ModProject, ValidationIssue } from '../core/types';
import { WINDOWS_LONGEST_PATH } from '../core/validate/fileNameLengths';
import { buildForExport, type ExportBuildInput, type ExportBuildOutput } from './exportBuild';
import { logDiagnostic } from './diagnostics';
import { jsonText } from './jsonText';
import { otherVersionsBeside } from './otherVersions';
import { PROJECT_FILE } from './projectFiles';
import { readRegularFile } from './regularFile';
import type { Session } from './session';
import type { ExportPlace } from './modsFolder';

function totalBytes(files: BuiltFile[]): number {
  return files.reduce((n, f) => n + (typeof f.content === 'string' ? Buffer.byteLength(f.content) : f.content.length), 0);
}

/**
 * The folder MODS-folder exports go to. A folder the user chose is used from then on even when the settings file
 * cannot be written: the side panel shows it, and the next export goes there, not to the folder the file still
 * names. The settings log a folder they could not remember.
 */
export function exportFolderChoice(store: { getLastExportDir(): string | undefined; setLastExportDir(dir: string): unknown }, exists: (dir: string) => boolean = existsSync) {
  let chosen: string | undefined;
  return {
    /** The folder exports go to without asking, if it still exists. */
    current(): string | undefined {
      const dir = chosen ?? store.getLastExportDir();
      return dir && exists(dir) ? dir : undefined;
    },
    choose(dir: string): void {
      chosen = dir;
      store.setLastExportDir(dir);
    },
  };
}

/** Where the zip to share goes: a folder chosen for it, and whether that is there now; `dir` is null for the project's build folder. */
export interface ZipPlace {
  dir: string | null;
  there: boolean;
}

/** The folder the zip to share goes in, kept as {@link exportFolderChoice} keeps the export folder. */
export function zipFolderChoice(store: { zipDir(): string | undefined; setZipDir(dir: string | undefined): unknown }, exists: (dir: string) => boolean = existsSync) {
  // Null: none this run, whatever the settings file still names.
  let chosen: string | null | undefined;
  return {
    current(): ZipPlace {
      const dir = chosen === undefined ? store.zipDir() : (chosen ?? undefined);
      return dir ? { dir, there: exists(dir) } : { dir: null, there: true };
    },
    /** Null: the project's build folder again. */
    choose(dir: string | null): void {
      chosen = dir;
      store.setZipDir(dir ?? undefined);
    },
  };
}

/**
 * On Windows, a file whose whole path there is longer than the game may read. The checks before the export count a usual
 * MODS folder; this one may be deeper (a long account name, Documents kept in OneDrive).
 */
export function longPathWarnings(modDir: string, files: readonly string[], platform: NodeJS.Platform = process.platform): ValidationIssue[] {
  if (platform !== 'win32') return [];
  const over = files.map((f) => ({ f, length: modDir.length + 1 + f.length })).filter((x) => x.length > WINDOWS_LONGEST_PATH);
  const longest = over.sort((a, b) => b.length - a.length)[0];
  if (!longest) return [];
  return [{
    severity: 'warning', componentId: null, field: 'name',
    message: `${over.length === 1 ? 'A file of the mod has' : `${over.length} files of the mod have`} too long a path here: “${longest.f}” is ${longest.length} characters with its folder. The game on Windows may not read one over ${WINDOWS_LONGEST_PATH}. Shorten the mod’s name, or the name of the item in the file’s name, by about ${longest.length - WINDOWS_LONGEST_PATH}.`,
  }];
}

/** What an export needs from the app around it; tests pass fakes. */
export interface ExportDeps {
  session: Pick<Session, 'wrote'>;
  /** The remembered MODS folder, if it still exists. */
  remembered: () => string | undefined;
  /** Ask the user for a MODS folder; null when they cancel. */
  pick: () => Promise<string | null>;
  /** Remember a folder for next time. */
  remember: (dir: string) => void;
  /** Whether the game reads mods from a folder (modsFolder.ts), said in the report when it does not. */
  place?: (dir: string) => Promise<ExportPlace>;
  /** The folder chosen for the zip to share. Without it, and with none chosen, the zip lies beside the mod's folder. */
  zipPlace?: () => ZipPlace;
  /** Ask for another folder for the zip, when the chosen one is gone (an unplugged drive); null when they cancel. */
  pickZip?: () => Promise<string | null>;
  /** Move something in the way of the export to the bin, once the user agreed. Without it nothing is replaced. */
  discard?: (path: string) => Promise<void>;
  /** Which project folder a mod folder, or a zip, was last exported from, and remembering it (the app's settings). */
  exportedFrom?: (path: string) => string | undefined;
  recordExport?: (path: string, projectDir: string) => void;
  /** Save the names this export fixes in the project file, before the mod takes its place (exportedNames.ts). */
  keepNames?: (project: ModProject, frozen: ModProject) => Promise<{ keptAside?: string }>;
  /** The folders are known and the work starts: what is timed for the log. */
  begun?: () => void;
  /** Build the mod: in a worker thread in the app, here by default. */
  build?: (input: ExportBuildInput) => Promise<ExportBuildOutput>;
}

/** What the user chose about something in the way of an earlier attempt. */
export interface ExportChoice {
  /** The fingerprint of the conflict they agreed to replace (its contents go to the bin). */
  replace?: string;
}

/** An export that stopped before writing, for the user to decide. */
export interface ExportConflictReport {
  conflict: ExportConflict;
}

/**
 * The folder picked for an export that then stopped at something in the way, by the fingerprint of that question. The
 * answer is about that folder, so it goes there without the picker being shown again; it is not the export folder until
 * an export into it has worked.
 */
let pickedBefore: { fingerprint: string; dir: string } | null = null;

/**
 * The other copy of this project a mod folder was last exported from: a copied project folder keeps its mod id, so one's
 * export would replace the other's without a word. Undefined when it was this project, or the folder it was in no longer
 * holds it (the project was moved or renamed, not copied).
 */
async function otherCopyOf(projectDir: string, modId: string, from: string | undefined): Promise<string | undefined> {
  if (from === undefined) return undefined;
  try {
    if ((await realpath(from)) === (await realpath(projectDir))) return undefined;
    const there = JSON.parse(jsonText(await readRegularFile(join(from, PROJECT_FILE)))) as { properties?: { guid?: unknown } } | null;
    const id = there?.properties?.guid;
    return typeof id === 'string' && normalModId(id) === normalModId(modId) ? from : undefined;
  } catch {
    return undefined;
  }
}

/**
 * Run one export. Returns null when the user cancels the folder picker, and the conflict when something 5CAM did not
 * make for this project is in the way. Electron-free: the dialog and the settings come in through `deps`.
 */
export async function runExport(deps: ExportDeps, projectDir: string, project: ModProject, profileId: string, choice: ExportChoice = {}) {
  const profile = getExportProfile(profileId);
  let baseDir: string;
  let picked = false;
  if (profile.target === 'modsFolder') {
    // Export straight to the remembered folder; ask only the first time (or
    // when it has gone). "Change…" in the side panel picks another.
    const remembered = deps.remembered();
    const answered = choice.replace !== undefined && pickedBefore?.fingerprint === choice.replace ? pickedBefore.dir : undefined;
    pickedBefore = null;
    if (answered !== undefined) {
      baseDir = answered;
      picked = !remembered;
    } else if (remembered) {
      baseDir = remembered;
    } else {
      const chosen = await deps.pick();
      if (!chosen) return null; // cancelled — no diagnostic
      baseDir = chosen;
      picked = true;
    }
  } else {
    baseDir = join(projectDir, 'build');
  }
  let zipDir: string | undefined;
  if (profile.zip) {
    const place = deps.zipPlace?.() ?? { dir: null, there: true };
    // Never quietly somewhere else: a chosen folder that is gone is asked about.
    const dir = place.there ? place.dir : ((await deps.pickZip?.()) ?? undefined);
    if (dir === undefined) return null; // cancelled
    if (dir !== null) zipDir = dir;
  }
  deps.begun?.();
  const started = Date.now();

  // Identities are frozen at export (not while typing): the build uses this
  // frozen copy, and the renderer keeps it so later saves record those Types.
  const frozen = freezeDatabaseIds(project);
  // A quick export carries over art from the export already there only when that export is this project's own and
  // its art is as it was made: with only a text of it edited, leaving the art behind would blank the mod's pictures.
  const target = join(baseDir, modFolderName(frozen.properties));
  const there = profile.includeArt ? null : await exportFolderOwnership(target, frozen.properties.guid).catch(() => null);
  const ownTarget = there?.state === 'ours' || (there?.state === 'conflict' && there.kind === 'edited' && !there.changed?.some((path) => /^Art\//i.test(path)));
  const input: ExportBuildInput = { projectDir, project: frozen, profileId, baseDir, readExistingArt: ownTarget };
  const { result, zip } = await (deps.build ?? buildForExport)(input);

  const otherCopy = await otherCopyOf(projectDir, frozen.properties.guid, deps.exportedFrom?.(target));
  const zipPath = zip ? zipPathOf(zipDir ?? baseDir, result.folderName) : undefined;
  const otherCopyOfZip = zipPath === undefined ? undefined : await otherCopyOf(projectDir, frozen.properties.guid, deps.exportedFrom?.(zipPath));
  let modDir: string;
  let keptAside: string | undefined;
  try {
    modDir = await writeModToDisk(result, baseDir, {
      zip,
      ...(zipDir !== undefined ? { zipDir } : {}),
      modId: frozen.properties.guid,
      protect: [projectDir],
      ...(otherCopy !== undefined ? { otherCopy } : {}),
      ...(otherCopyOfZip !== undefined ? { otherCopyOfZip } : {}),
      ...(choice.replace !== undefined ? { replace: choice.replace } : {}),
      ...(deps.discard ? { discard: deps.discard } : {}),
      beforeSwap: async () => {
        keptAside = (await deps.keepNames?.(project, frozen))?.keptAside;
      },
    });
  } catch (err) {
    if (err instanceof ExportConflictError) {
      if (profile.target === 'modsFolder' && baseDir !== deps.remembered()) pickedBefore = { fingerprint: err.conflict.fingerprint, dir: baseDir };
      return { conflict: err.conflict } satisfies ExportConflictReport;
    }
    // Said here or nowhere: the window's next save finds its own version there.
    if (keptAside !== undefined && err instanceof Error) {
      err.message = addSentence(err.message, ` Your project was saved before this. Another program had changed its file: that version is kept beside it as ${keptAside}.`);
    }
    throw err;
  }
  // Recorded only once the folder and its zip are both in place.
  deps.session.wrote(modDir);
  deps.recordExport?.(modDir, projectDir);
  if (zipPath !== undefined) {
    deps.session.wrote(zipPath);
    deps.recordExport?.(zipPath, projectDir);
  }

  const place = profile.target === 'modsFolder' ? await deps.place?.(baseDir).catch(() => undefined) : undefined;
  const notInMods = place && !place.isMods ? { ...(place.modsFolder !== undefined ? { modsFolder: place.modsFolder } : {}) } : undefined;

  // Only where the game looks: the project's own build folder, or one the person chose for another use, may well keep each version.
  const otherVersions = profile.target === 'modsFolder' && !notInMods ? await otherVersionsBeside(modDir, frozen.properties.guid) : [];

  // Remember a newly picked folder only now the export has worked.
  if (picked) deps.remember(baseDir);

  logDiagnostic({
    stage: 'export',
    ok: true,
    durationMs: Date.now() - started,
    components: project.components.length,
    files: result.files.length,
    bytes: totalBytes(result.files),
    warnings: result.warnings.length,
  });

  return {
    modDir,
    ...(zipPath !== undefined ? { zipPath } : {}),
    // Said in the report: the zip lies apart from the mod's folder.
    ...(zipDir !== undefined && resolve(zipDir) !== resolve(baseDir) ? { zipApart: true } : {}),
    profile: profile.label,
    fileCount: result.files.length,
    warnings: [...result.warnings, ...longPathWarnings(modDir, result.files.map((f) => f.path))],
    explain: result.explain,
    ...(otherVersions.length ? { otherVersions } : {}),
    ...(notInMods ? { notInMods } : {}),
    ...(keptAside !== undefined ? { keptAside } : {}),
    project: frozen,
  };
}
