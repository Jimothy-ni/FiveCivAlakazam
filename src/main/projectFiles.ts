/**
 * Pure project-file and asset-path helpers for the main process, kept free of
 * any Electron imports so they can be unit-tested directly (importing the main
 * entrypoint would run app.whenReady and require a real Electron runtime).
 */

import { KEPT_OPEN } from '../core/stoppedWords';
import { PROJECT_FILE } from '../core/exportNames';
import { createHash, randomBytes } from 'node:crypto';
import { lstatSync, realpathSync, statSync } from 'node:fs';
import { access, constants, lstat, mkdir, open, readdir, readlink, realpath, rm, rmdir, stat } from 'node:fs/promises';
import { basename, dirname, join, resolve, sep } from 'node:path';
import { CURRENT_FORMAT_VERSION, type ModProject } from '../core/types';
import { assertProjectEnvelope, loadProject, NewerProjectError } from '../core/migrate';
import { failureWords, withSystemWords } from '../core/failureWords';
import { letterNote, readText } from '../core/fileText';
import { jsonText } from './jsonText';
import { copiesInFolder } from './projectCopies';
import { NOT_A_FILE, readRegularFile } from './regularFile';
import { readSourceInfo, type ReadSource } from './sourceInfo';
import { failureKind } from '../core/failureKind';
import { syncFolder, writeDurably } from '../core/durableWrite';
import { renameWithRetry } from '../core/renameWithRetry';
import { DamagedProjectError, openKeptCopy, UNREADABLE_PROJECT } from '../core/damagedProject';

export { PROJECT_FILE };
/** The last good copy of the project file, kept beside it after every save. */
export const BAK_SUFFIX = '.bak';
/** Scratch files end with this; each writer uses its own unique name (see {@link uniqueTemp}). */
const TMP_SUFFIX = '.tmp';

async function exists(path: string): Promise<boolean> {
  try {
    await access(path);
    return true;
  } catch {
    return false;
  }
}

function errnoCode(err: unknown): string | undefined {
  const code = (err as { code?: unknown } | null)?.code;
  return typeof code === 'string' ? code : undefined;
}

/**
 * A scratch name next to `path` that no other writer uses: two windows or two
 * app instances saving the same project at once each stage their own file, so
 * neither can rename the other's half-written data into place.
 */
function uniqueTemp(path: string): string {
  return `${path}.${process.pid}-${randomBytes(4).toString('hex')}${TMP_SUFFIX}`;
}

/** A file's bytes, or null when there is none. */
export async function readIfThere(path: string): Promise<Uint8Array | null> {
  try {
    return await readRegularFile(path);
  } catch (err) {
    if (errnoCode(err) === 'ENOENT') return null;
    throw err;
  }
}

/** Whether a folder has a project's file in it, or the copy a cut-off save left: a file, not a folder of that name. */
export const hasProjectFile = (dir: string): boolean => [PROJECT_FILE, PROJECT_FILE + BAK_SUFFIX].some((name) => isFile(join(dir, name)));

function isFile(path: string): boolean {
  try {
    return statSync(path).isFile();
  } catch {
    return false;
  }
}

/** How far into a project's file its format is looked for: it is the first thing in it, and a damaged one may start with a little else. */
const FORMAT_WITHIN = 64 * 1024;
const SAYS_FORMAT = /"formatVersion"/;

/**
 * Whether a folder is a project's: its file, or the copy a cut-off save left, says it is one. A damaged file still does,
 * and one that cannot be read counts, since it may be somebody's work; another program's file of that name, an empty one
 * or a folder does not.
 */
export async function isProjectFolder(dir: string): Promise<boolean> {
  for (const name of [PROJECT_FILE, PROJECT_FILE + BAK_SUFFIX]) {
    const path = join(dir, name);
    try {
      if (!(await stat(path)).isFile()) continue;
      const file = await open(path, 'r');
      try {
        const { buffer, bytesRead } = await file.read(Buffer.alloc(FORMAT_WITHIN), 0, FORMAT_WITHIN, 0);
        // Saved again by an editor as UTF-16, each letter is followed by an empty byte.
        if (buffer.toString('latin1', 0, bytesRead).replaceAll('\0', '').search(SAYS_FORMAT) >= 0) return true;
      } finally {
        await file.close();
      }
    } catch (err) {
      if (!['ENOENT', 'ENOTDIR', 'ELOOP'].includes(errnoCode(err) ?? '')) return true;
    }
  }
  return false;
}

/** Whether `file` holds a project this app could open (parses, and has a sound envelope). */
function isLoadable(file: Uint8Array): boolean {
  try {
    assertProjectEnvelope(JSON.parse(jsonText(file)));
    return true;
  } catch {
    return false;
  }
}

/** The project file is a link into a folder that is not there. `why`: that and its cure, as {@link whyNotSaved} says it. */
class LinkToNowhere extends Error {
  constructor(readonly why: string) {
    super(`${why}.`);
  }
}

/**
 * Where the project file's bytes are: the file itself, or, when it is a link (into a synced folder, say), the file the
 * link leads to. A save writes there, so the link stays a link and the synced file gets the work. A link to a file that
 * is not there leads to where it would be; one into a folder that is not there cannot be saved through, and says so.
 */
async function behindLink(path: string): Promise<string> {
  let at = path;
  // As many links in a row as Linux itself follows.
  for (let n = 0; n < 40; n++) {
    let link: string;
    try {
      if (!(await lstat(at)).isSymbolicLink()) return at;
      link = await readlink(at);
    } catch (err) {
      if (errnoCode(err) === 'ENOENT' && (at === path || (await exists(dirname(at))))) return at;
      if (errnoCode(err) === 'ENOENT') {
        throw new LinkToNowhere(`${PROJECT_FILE} in the project folder is a link to “${at}”, and the folder that is in is not there. Put it back or connect its drive, or delete the link so that 5CAM saves the project in its own folder`);
      }
      throw err;
    }
    at = resolve(await realpath(dirname(at)), link);
  }
  return at;
}

/**
 * The permissions of the project file, for the file that takes its place and for the copies kept of it: a project only
 * its owner may read stays so. With no file there, its backup's; undefined for neither. A file set read-only is not
 * replaced, though its folder would let it be: that fails here, before anything is written.
 */
async function permissionsToKeep(finalPath: string): Promise<number | undefined> {
  const at = async (path: string) => {
    try {
      return (await stat(path)).mode & 0o777;
    } catch (err) {
      if (errnoCode(err) === 'ENOENT') return undefined;
      throw err;
    }
  };
  const mode = await at(finalPath);
  if (mode === undefined) {
    const kept = await at(finalPath + BAK_SUFFIX);
    return kept === undefined ? undefined : kept | 0o600;
  }
  await access(finalPath, constants.W_OK);
  return mode;
}

/**
 * Persist a project file so an interrupted write can never destroy the only
 * good copy:
 *
 *   1. write the JSON to a uniquely named temp file beside it and fsync it
 *   2. copy the current file to `<file>.bak`, but only if the current file is a
 *      loadable project (a damaged file never replaces a good backup)
 *   3. rename the temp over the project file (atomic on one filesystem), then
 *      sync the folder so the rename itself survives a power cut
 *
 * The new file and the copies take the permissions of the file replaced, and a read-only one is not replaced
 * ({@link permissionsToKeep}).
 * A project file that is a link is written where it leads ({@link behindLink}); the copies stay in the project folder.
 *
 * The `.bak` is kept: it is the copy {@link readProjectAt} opens when the main
 * file is missing or damaged.
 */
export async function writeProjectFileAtomic(projectDir: string, project: ModProject, options: WriteProjectOptions = {}): Promise<WrittenProject> {
  const finalPath = join(projectDir, PROJECT_FILE);
  const target = await behindLink(finalPath);
  const mode = await permissionsToKeep(finalPath);
  const tmpPath = uniqueTemp(target);
  const text = JSON.stringify(project, null, 2);
  let keptAside: string | undefined;
  try {
    await writeDurably(tmpPath, text, mode);
    // A file another program put in place since this window last read or wrote it (a copy, a sync, another app):
    // kept beside it before this save replaces it, so both versions survive.
    const current = await readIfThere(finalPath);
    const stamp = current && stampOf(current);
    if (current && options.expected !== undefined && stamp !== options.expected) keptAside = await keepChangedCopy(finalPath, current, mode);
    // What this app wrote itself is whole and in the current format: only a file from elsewhere is loaded to see what
    // opening it changed (the slow part of saving a large project).
    const ours = options.ours === true && current !== null && stamp === options.expected;
    if (!ours) await keepFormatCopy(finalPath, current, mode);
    if (current && (ours || isLoadable(current))) await keepBackup(finalPath, current, mode);
    await renameWithRetry(tmpPath, target);
  } catch (err) {
    await rm(tmpPath, { force: true });
    throw err;
  }
  await syncFolder(dirname(target));
  return { stamp: stampOf(text), ...(keptAside ? { keptAside } : {}) };
}

/**
 * Why a save failed, in words for the window (its "Not saved" line shows a message starting so), for the failures a
 * person can put right; any other as the system gave it.
 */
export async function saveFailure(projectDir: string, err: unknown): Promise<Error> {
  const why = await whyNotSaved(projectDir, err);
  if (why === undefined) return err instanceof Error ? err : new Error(String(err));
  const code = errnoCode(err);
  return Object.assign(new Error(`Not saved: ${why}, then try again. ${KEPT_OPEN}`, { cause: err }), code ? { code } : {});
}

/** What kept the project from being saved, and its cure, as the middle of a sentence; undefined for a failure no person can put right. */
export async function whyNotSaved(projectDir: string, err: unknown): Promise<string | undefined> {
  const code = errnoCode(err);
  const kind = failureKind(err, process.platform);
  return !(await exists(projectDir))
    ? `the project folder “${projectDir}” is not there any more. It may have been moved, renamed or deleted, or its drive unplugged. Put it back`
    : err instanceof LinkToNowhere
      ? err.why
    : code === 'EROFS'
      ? `the project folder “${projectDir}” is on a disk that can only be read. Copy the folder to another place and open the project there`
    : code === 'ENOSPC' || code === 'EDQUOT'
      ? 'the disk is full. Make some room on it'
      : kind === 'held'
        ? `another program is using the project file in “${projectDir}”. Close that program`
        : kind === 'refused'
          ? `5CAM is not allowed to write to the project folder “${projectDir}”. Check that the folder and the project file are not read-only and that your account may change them`
          : kind
            ? `the project folder “${projectDir}” cannot be written to. Check that it is not read-only and that no other program holds the project file`
            : undefined;
}

/** What a save is told about the file it replaces. */
interface WriteProjectOptions {
  /**
   * The stamp ({@link fileStamp}) of the project file as this window last read or wrote it, or null when there was
   * none. A file with another stamp is kept aside before it is replaced. Undefined: not checked.
   */
  expected?: string | null;
  /** The file with that stamp is one this window saved, not one it only read. */
  ours?: boolean;
}

/** What a save did. */
export interface WrittenProject {
  /** The stamp of the file as written, for the next save's check. */
  stamp: string;
  /** The name a project file changed by another program was kept under, in the project folder, when there was one. */
  keptAside?: string;
}

/** A fingerprint of a file's bytes; null when there is no file. */
export async function fileStamp(path: string): Promise<string | null> {
  const bytes = await readIfThere(path);
  return bytes && stampOf(bytes);
}

export function stampOf(bytes: string | Uint8Array): string {
  return createHash('sha256').update(bytes).digest('hex');
}

/** The name a project file changed by another program is kept under: `project.5cam.json.changed-2027-01-02T10-30-00-000Z`. */
function changedCopyName(file: string, now = new Date()): string {
  return `${file}.changed-${now.toISOString().replace(/[:.]/g, '-')}`;
}

/** Put `bytes` at `path` durably, whole or not at all. */
async function putInPlace(path: string, bytes: Uint8Array, mode?: number): Promise<void> {
  const tmp = uniqueTemp(path);
  try {
    await writeDurably(tmp, bytes, mode);
    await renameWithRetry(tmp, path);
  } catch (err) {
    await rm(tmp, { force: true });
    throw err;
  }
}

/**
 * Keep the project file's bytes under a name of their own; returns that name (without the folder). A copy that already
 * holds them (a save that failed after keeping it, tried again) is the one: they are not kept twice.
 */
async function keepChangedCopy(finalPath: string, current: Uint8Array, mode: number | undefined): Promise<string> {
  const dir = dirname(finalPath);
  const names = await readdir(dir).catch((): string[] => []);
  for (const name of names.filter((n) => n.startsWith(`${basename(finalPath)}.changed-`) && !n.endsWith(TMP_SUFFIX))) {
    // One that cannot be read is not taken for these bytes.
    const there = await readIfThere(join(dir, name)).catch(() => null);
    if (there && stampOf(there) === stampOf(current)) return name;
  }
  const first = changedCopyName(finalPath);
  let copy = first;
  for (let n = 2; await exists(copy); n++) copy = `${first}-${n}`;
  await putInPlace(copy, current, mode);
  return basename(copy);
}

/**
 * The copy of a project before upgrading or resolving legacy rows: `project.5cam.json.format6`, and
 * `project.5cam.json.format6-2` for another original of that format in the same folder.
 */
function formatCopyName(file: string, version: number, nth = 1): string {
  return `${file}.format${version}${nth > 1 ? `-${nth}` : ''}`;
}

/** The format and number in the name of a {@link formatCopyName} copy of `file` (no folders), or undefined for any other name. */
function formatCopyParts(file: string, name: string): { version: number; nth: number } | undefined {
  const m = name.startsWith(`${file}.format`) ? /^(\d+)(?:-(\d+))?$/.exec(name.slice(`${file}.format`.length)) : null;
  return m ? { version: Number(m[1]), nth: Number(m[2] ?? 1) } : undefined;
}

/** Where the original `bytes` are kept, or will be: the copy that already holds them, else the first free name. */
async function formatCopyFor(file: string, version: number, bytes: Uint8Array): Promise<{ copy: string; kept: boolean }> {
  for (let nth = 1; ; nth++) {
    const copy = formatCopyName(file, version, nth);
    try {
      const there = await readIfThere(copy);
      if (there === null) return { copy, kept: false };
      if (stampOf(there) === stampOf(bytes)) return { copy, kept: true };
    } catch (err) {
      // A copy that is there but cannot be read is not taken for this original. With none there, the folder itself
      // cannot be read, and no name in it is free.
      if (!(await exists(copy))) throw err;
    }
  }
}

/**
 * The format to keep the saved file under before this save replaces it: an older format's, or the format of a file the
 * loader changed when it opened it (letters that are not certain, core/fileText.ts; a format 13 or 14 file whose effects became table edits, a format 12
 * table edit set aside: migrate.ts says each in the opening notice), so what it changed can be read back.
 */
function copyVersion(file: Uint8Array): number | undefined {
  try {
    const { text, doubt } = readText(file);
    const saved = JSON.parse(text) as ModProject;
    assertProjectEnvelope(saved);
    // Letters read as best they could be: the original has them as they were.
    if (doubt) return saved.formatVersion;
    if (saved.formatVersion !== CURRENT_FORMAT_VERSION) return saved.formatVersion;
    const changed: string[] = [];
    loadProject(saved, [], changed);
    if (changed.length) return saved.formatVersion;
  } catch {
    // Never keep a damaged file as the permanent recovery copy.
  }
  return undefined;
}

/** Keep the original once, before the rolling backup can lose it on the next save. Byte for byte, whatever encoding an editor saved it in. */
async function keepFormatCopy(finalPath: string, current: Uint8Array | null, mode: number | undefined): Promise<void> {
  // After recovery the main file is absent and the original lives only in .bak.
  const original = current ?? (await readIfThere(finalPath + BAK_SUFFIX));
  const version = original ? copyVersion(original) : undefined;
  if (!original || version === undefined) return;
  const { copy, kept } = await formatCopyFor(finalPath, version, original);
  if (!kept) await putInPlace(copy, original, mode);
}

/** Step 2 of {@link writeProjectFileAtomic}: `<file>.bak` becomes the project file as it was, `current`. */
async function keepBackup(finalPath: string, current: Uint8Array, mode: number | undefined): Promise<void> {
  await putInPlace(finalPath + BAK_SUFFIX, current, mode);
}

/** Why a project file could not be opened, so the backup is tried only when it can help. */
type ReadFailure = { kind: 'missing' | 'damaged' | 'unreadable' | 'refused'; error: unknown };

/** A project file read and loaded: the project, the bytes it came from, and what loading it changed. */
interface Loaded {
  project: ModProject;
  bytes: Uint8Array;
  from?: number;
  merged?: string[];
  changed?: string[];
}

async function tryLoad(file: string): Promise<Loaded | ReadFailure> {
  let bytes: Uint8Array;
  try {
    bytes = await readRegularFile(file);
  } catch (error) {
    return { kind: errnoCode(error) === 'ENOENT' ? 'missing' : 'unreadable', error };
  }
  let parsed: unknown;
  const { text, doubt } = readText(bytes);
  try {
    parsed = JSON.parse(text);
  } catch (error) {
    return { kind: 'damaged', error };
  }
  // A file from a newer app is not damaged: opening an older backup instead
  // would silently throw away the newer work.
  const version = (parsed as { formatVersion?: unknown } | null)?.formatVersion;
  try {
    const merged: string[] = [];
    const changed: string[] = [];
    const project = loadProject(parsed, merged, changed);
    const letters = letterNote(doubt);
    if (letters) changed.unshift(letters);
    return { project, bytes, ...(typeof version === 'number' ? { from: version } : {}), ...(merged.length ? { merged } : {}), ...(changed.length ? { changed } : {}) };
  } catch (error) {
    return { kind: (typeof version === 'number' && version > CURRENT_FORMAT_VERSION) || error instanceof NewerProjectError ? 'refused' : 'damaged', error };
  }
}

/** Why the backup copy was opened, for the notice the user sees. */
export interface Recovery {
  /** Plain words: what was wrong with the project file. */
  reason: string;
  /** The technical text (the loader's error), shown folded away. */
  details: string;
  /** Where the damaged file was moved, so it is kept and the next save cannot replace it. */
  damagedCopy?: string;
}

/** A project opened from a file of an older format: it is saved in the current one, and the old file is kept once. */
export interface Upgrade {
  /** The format the file was in. */
  from: number;
  /** The file name the old file is kept under on the first save (`project.5cam.json.format6`), in the project folder. */
  copy: string;
  /** Items whose lists held the same entry twice, merged into one on the upgrade ("Atlantis": City names), in words. */
  merged?: string[];
  /** What else the upgrade changed or removed, per item ("Warrior": Combat strength is 12, …), in words. */
  changed?: string[];
}

/** The name a damaged project file is kept under: `project.5cam.json.damaged-2027-01-02T10-30-00-000Z`. */
function damagedCopyName(file: string, now = new Date()): string {
  return `${file}.damaged-${now.toISOString().replace(/[:.]/g, '-')}`;
}

/**
 * What 5CAM records of a map script, a trigger file or a model file, read again from the file's own text each time a
 * project opens (sourceInfo.ts; a script is never run): an older 5CAM may have read it wrongly, or
 * not at all. A file that cannot be read keeps what was recorded: its checks run at export.
 */
export async function fillMapInfo(projectDir: string, project: ModProject, readSource: ReadSource = readSourceInfo): Promise<void> {
  for (const f of project.pack?.files ?? []) {
    if (!/\.(?:lua|\w*xml)$/i.test(f.name)) continue;
    const asset = project.assets.find((a) => a.id === f.sourceAssetId);
    if (!asset) continue;
    try {
      const read = await readSource({ name: f.name, path: realAssetPath(projectDir, asset.fileName) });
      delete f.mapInfo;
      delete f.sounds;
      delete f.references;
      Object.assign(f, read);
    } catch {
      // Missing or unreadable: export says "Import this file again".
    }
  }
}

/** Move a damaged project file to `copy`. Where it is a link, the file it leads to: its bytes are kept here first, then that file goes, and the link stays for the next save. */
async function setAside(file: string, copy: string): Promise<void> {
  const target = await behindLink(file);
  if (target === file) return renameWithRetry(file, copy);
  await putInPlace(copy, await readRegularFile(target), (await stat(target)).mode & 0o777);
  await rm(target);
}

/** What {@link readProjectAt} opened. */
interface ReadProject {
  project: ModProject;
  recovered: boolean;
  recovery?: Recovery;
  upgraded?: Upgrade;
  tidied?: string[];
  /** The stamp of the project file exactly as it was read; null when its backup was opened instead, so no file is in its place. */
  stamp: string | null;
}

/**
 * Read and load a project file. When the file is missing or damaged and a
 * loadable `.bak` sits beside it, that backup is opened instead and
 * `recovered` is true, with the reason in `recovery`. A damaged file is first
 * moved aside to `<file>.damaged-<time>` (it may hold the latest work, for
 * instance valid JSON the loader refused), so the next save, which writes the
 * project file afresh, cannot overwrite it; and with no current file that save
 * keeps the good backup as it is.
 */
export async function readProjectAt(file: string, readSource?: ReadSource): Promise<ReadProject> {
  const read = await readProjectAtUnfilled(file);
  await fillMapInfo(dirname(file), read.project, readSource);
  return read;
}

async function readProjectAtUnfilled(file: string): Promise<ReadProject> {
  const primary = await tryLoad(file);
  if ('project' in primary) {
    return { project: primary.project, recovered: false, stamp: stampOf(primary.bytes), ...(await loadNotes(file, primary)) };
  }
  if (primary.kind === 'refused') {
    // A file from a newer app: name a copy this version can open, if a newer app kept one when it upgraded the file.
    const older = await olderFormatCopy(file);
    const why = primary.error instanceof Error ? primary.error.message : String(primary.error);
    throw new Error(older ? `${why} A copy from before it was upgraded is kept beside it as ${older}; this version can open that copy. ${openKeptCopy(older, PROJECT_FILE)}` : why);
  }
  if (primary.kind === 'missing' || primary.kind === 'damaged') {
    const backup = await tryLoad(file + BAK_SUFFIX);
    if ('project' in backup) {
      const details = primary.error instanceof Error ? primary.error.message : String(primary.error);
      // What loading the backup upgraded or tidied is said as for the file itself: the format copy is kept from
      // the backup at the first save, under the project file's name.
      const notes = { stamp: null, ...(await loadNotes(file, backup)) };
      if (primary.kind === 'missing') {
        return { project: backup.project, recovered: true, recovery: { reason: 'The project file was missing.', details }, ...notes };
      }
      const damagedCopy = damagedCopyName(file);
      // If it cannot be moved aside, do not open the backup: a save would replace the damaged file.
      try {
        await setAside(file, damagedCopy);
      } catch (err) {
        throw new Error(
          withSystemWords(
            'The project file could not be opened, and it could not be set aside to open its backup copy instead, so nothing was changed. Close any program that may be using the project folder, then try again.',
            `${details} ${err instanceof Error ? err.message : String(err)}`
          )
        );
      }
      const reason =
        primary.error instanceof SyntaxError
          ? 'The project file was damaged: its text cannot be read as a project.'
          : 'The project file could not be loaded: it is not a project 5CAM can open as it is.';
      return { project: backup.project, recovered: true, recovery: { reason, details, damagedCopy }, ...notes };
    }
  }
  throw new Error(openFailureMessage(primary));
}

/** What loading changed, for the opening notice: an upgrade from an older format, or a current file tidied. */
async function loadNotes(file: string, loaded: Loaded): Promise<{ upgraded?: Upgrade; tidied?: string[] }> {
  const from = loaded.from;
  // A format 14 file, read as 13, is upgraded like an older one.
  if (from !== undefined && from !== CURRENT_FORMAT_VERSION) {
    const { copy } = await formatCopyFor(file, from, loaded.bytes);
    return { upgraded: { from, copy: basename(copy), ...(loaded.merged ? { merged: loaded.merged } : {}), ...(loaded.changed ? { changed: loaded.changed } : {}) } };
  }
  // A current file the loader tidied (a picture's fit it could not use, dropped): said in the opening notice.
  return loaded.changed?.length ? { tidied: loaded.changed } : {};
}

/** The newest {@link formatCopyName} copy beside a project file that this version can open, by name. */
async function olderFormatCopy(file: string): Promise<string | undefined> {
  const name = basename(file);
  let names: string[];
  try {
    names = await readdir(dirname(file));
  } catch {
    return undefined;
  }
  const copies = names
    .flatMap((n) => formatCopyParts(name, n) ?? [])
    .filter(({ version }) => version >= 1 && version <= CURRENT_FORMAT_VERSION)
    .sort((a, b) => b.version - a.version || b.nth - a.nth);
  return copies[0] && formatCopyName(name, copies[0].version, copies[0].nth);
}

/** A plain message for each way opening can fail (not "invalid JSON" for all of them). */
function openFailureMessage({ kind, error }: ReadFailure): string {
  const code = errnoCode(error);
  switch (kind) {
    case 'missing':
      return 'No 5CAM project (project.5cam.json) was found in that folder.';
    case 'unreadable':
      if (code === 'EACCES' || code === 'EPERM') return 'The project file could not be read: this account does not have permission to open it.';
      if (code === 'EBUSY') return 'The project file could not be read: another program is using it. Close that program and try again.';
      if (code === NOT_A_FILE) return 'project.5cam.json in that folder is not an ordinary file, so 5CAM did not read it. Move it out of the folder: 5CAM then opens the backup copy, if there is one.';
      if (code === 'EISDIR') return 'project.5cam.json in that folder is a folder, not a project file.';
      return withSystemWords('The project file could not be read. Check that the disk or drive it is on is connected, then try again.', error);
    case 'damaged':
      if (error instanceof SyntaxError) return UNREADABLE_PROJECT;
      if (error instanceof DamagedProjectError) return error.withNextStep;
      return error instanceof Error ? error.message : String(error);
    case 'refused':
      return error instanceof Error ? error.message : String(error);
  }
}

/**
 * Refuse a folder for a new project when it already holds one, or holds the
 * backup a cut-off save left behind: the new project's first save would
 * otherwise replace that backup, the only copy of the earlier work.
 */
export async function assertFolderFreeForNewProject(dir: string): Promise<void> {
  const file = join(dir, PROJECT_FILE);
  if (isFile(file)) {
    throw new Error('That folder already contains a 5CAM project. Open it instead.');
  }
  if (isFile(file + BAK_SUFFIX)) {
    throw new Error(
      'That folder holds the backup copy of a 5CAM project. Open the folder to recover that project, or choose an empty folder for the new one.'
    );
  }
  // The picker asks for an empty folder: a project in a folder of other files mixes the user's files with its
  // own. Files the system puts in any folder do not count.
  let entries: string[] = [];
  try {
    entries = await readdir(dir);
  } catch (err) {
    if (errnoCode(err) !== 'ENOENT') throw err;
  }
  const own = entries.filter((n) => !SYSTEM_FILES.has(n.toLowerCase()));
  if (own.length) {
    throw new Error(
      `That folder already has files in it (${own.slice(0, 3).join(', ')}${own.length > 3 ? ', …' : ''}). Choose an empty folder for the new project, or make one with the picker’s New Folder button, so your own files and the project’s stay apart.`
    );
  }
}

/** Files an operating system or file manager puts in folders by itself. */
const SYSTEM_FILES = new Set(['.ds_store', 'thumbs.db', 'desktop.ini', '.directory', '.localized']);

/** Whether a folder is there and has nothing in it but what a system puts in any. */
export async function isFreeFolder(dir: string): Promise<boolean> {
  try {
    return (await readdir(dir)).every((n) => SYSTEM_FILES.has(n.toLowerCase()));
  } catch {
    return false;
  }
}

/**
 * Create a new project in `dir`: the assets folder, then the project file through the atomic writer. With `toFill` the
 * file is left to the window's first save, made once what the project starts with (an example's pictures) is there: a
 * folder where that was cut off is no project.
 */
export async function createProjectFiles(dir: string, project: ModProject, toFill = false): Promise<WrittenProject | { stamp: null }> {
  await assertFolderFreeForNewProject(dir);
  const assets = join(dir, 'assets');
  await mkdir(assets, { recursive: true });
  try {
    return toFill ? { stamp: null } : await writeProjectFileAtomic(dir, project);
  } catch (err) {
    // Left behind, it would have the same folder refused as not empty when the user tries again. Only an empty folder goes.
    await rmdir(assets).catch(() => undefined);
    throw err;
  }
}

/**
 * Check what the renderer asked to save before it is written: a payload that
 * is not a current-format project would replace a good file with one that
 * cannot be opened again.
 */
export function assertSavePayload(value: unknown): asserts value is ModProject {
  assertProjectPayload(value, 'saved');
}

/** {@link assertSavePayload}, for any handler given a whole project (save, export); `done` names the refused action. */
export function assertProjectPayload(value: unknown, done: 'saved' | 'exported'): asserts value is ModProject {
  try {
    assertProjectEnvelope(value);
  } catch (err) {
    throw new Error(`The project was not ${done}, because a part of it is damaged in this window. ${failureWords(err).said ?? ''} Undo your last change, or close the project and open it again.`.replace('  ', ' '));
  }
  if (value.formatVersion !== CURRENT_FORMAT_VERSION) {
    throw new Error(`The project was not ${done}, because it is in another version’s format (${value.formatVersion}, not ${CURRENT_FORMAT_VERSION}). Close the project and open it again.`);
  }
}

/** A file name in the project file that leads out of the assets folder: only a changed project file or a link holds one. */
const OUTSIDE_PROJECT = 'A picture or recording of this project is not inside the project’s own assets folder, so 5CAM does not use it. Import it again where it is used.';

/**
 * Resolve the on-disk path of an asset inside a project's assets/ folder,
 * rejecting any fileName that would escape it (e.g. "../../secret"). The guard
 * is the only thing standing between a crafted project file and arbitrary
 * filesystem reads/writes, so it lives here with its own tests.
 */
export function assetPath(projectDir: string, fileName: string): string {
  const assetsDir = resolve(projectDir, 'assets');
  const path = resolve(assetsDir, fileName);
  if (!path.startsWith(assetsDir + sep)) {
    throw new Error(OUTSIDE_PROJECT);
  }
  return path;
}

function isInside(child: string, parent: string): boolean {
  return child === parent || child.startsWith(parent.endsWith(sep) ? parent : parent + sep);
}

/**
 * {@link assetPath}, then the same check on the real paths: an assets folder
 * that is a link to somewhere else, or an asset file that is a link out of the
 * folder, is refused, so a crafted project cannot read or delete outside it.
 * A file that does not exist yet (an import about to write it) passes when its
 * folder does.
 */
export function realAssetPath(projectDir: string, fileName: string): string {
  const path = assetPath(projectDir, fileName);
  const realProject = realpathSync(resolve(projectDir));
  const realAssets = realpathSync(resolve(projectDir, 'assets'));
  if (!isInside(realAssets, realProject)) throw new Error(OUTSIDE_PROJECT);
  let realFile: string;
  try {
    realFile = realpathSync(path);
  } catch (err) {
    if (errnoCode(err) === 'ENOENT') {
      // A dangling link would let a later write land wherever it points.
      let isLink = false;
      try {
        isLink = lstatSync(path).isSymbolicLink();
      } catch {
        // nothing there at all: fine
      }
      if (isLink) throw new Error(OUTSIDE_PROJECT);
      return path;
    }
    throw err;
  }
  if (!isInside(realFile, realAssets) || realFile === realAssets) throw new Error(OUTSIDE_PROJECT);
  return path;
}

/**
 * Every asset id a project's components point at: an item's images (`assets`, at any depth: a civilization's leader's
 * portrait too; format 10), and any `…AssetId` field of an older file (a backup or a `.formatN` copy is
 * read as it was saved, and an image it uses must survive).
 */
export function referencedAssetIds(project: ModProject): Set<string> {
  const ids = new Set<string>();
  const visit = (value: unknown): void => {
    if (Array.isArray(value)) {
      value.forEach(visit);
    } else if (value && typeof value === 'object') {
      for (const [key, v] of Object.entries(value)) {
        if (/AssetId$/.test(key) && typeof v === 'string' && v) ids.add(v);
        else if (key === 'assets' && v && typeof v === 'object' && !Array.isArray(v)) {
          for (const id of Object.values(v)) if (typeof id === 'string' && id) ids.add(id);
        } else visit(v);
      }
    }
  };
  visit(project.components);
  visit(project.pack?.files);
  return ids;
}

/**
 * Asset files this app writes: an imported image, `<local id>.png`, which an asset record always names;
 * and studio media, `studio-<uuid>.wav` or `.pack`, whose names no person picks. An image name alone
 * proves nothing (a user's `logo.png` has the same shape), so an image is this app's only when an asset
 * record names it (see `recordedAssetFiles`). Anything else in assets/ is the user's and is left alone.
 */
const OWN_IMAGE_FILE = /^[A-Za-z0-9_-]+\.png$/;
const OWN_STUDIO_FILE = /^studio-[a-f0-9]{8}-(?:[a-f0-9]{4}-){3}[a-f0-9]{12}\.(?:wav|pack)$/;

/** A scratch file of a save (`uniqueTemp`): of the project file, or of a copy kept beside it. */
const SAVE_SCRATCH = /^project\.5cam\.json(?:\..+)?\.\d+-[0-9a-f]{8}\.tmp$/;
/** A scratch file of a picture or recording being put into the assets folder. */
const ASSET_SCRATCH = /^[A-Za-z0-9_-]+\.(?:png|wav|pack)\.\d+-[0-9a-f]{8}\.tmp$/;
/** A scratch file this old is of a save that was cut off: a save takes seconds, on another computer sharing the folder too. */
const SCRATCH_AGE_MS = 60 * 60 * 1000;

/** Moves a file out of the way: to the system's bin in the app. */
type Discard = (path: string) => Promise<void>;

/**
 * Clear away the scratch files of saves and imports that were cut off (a crash, a power cut), after a save has worked. One may hold
 * the last seconds of work before the cut, so in the app they go to the bin. Best effort; returns the names removed.
 */
export async function clearSaveScratch(projectDir: string, discard: Discard = (path) => rm(path), now = Date.now()): Promise<string[]> {
  const cleared: string[] = [];
  const scratchIn = async (dir: string, scratch: RegExp) =>
    (await readdir(join(projectDir, dir)).catch((): string[] => [])).filter((name) => scratch.test(name)).map((name) => join(dir, name));
  for (const name of [...(await scratchIn('', SAVE_SCRATCH)), ...(await scratchIn('assets', ASSET_SCRATCH))]) {
    const path = join(projectDir, name);
    try {
      const info = await lstat(path);
      if (!info.isFile() || now - info.mtimeMs < SCRATCH_AGE_MS) continue;
      await discard(path);
      cleared.push(name);
    } catch {
      // Held by another program, or no bin here: it stays.
    }
  }
  return cleared;
}

/**
 * Clear away the image files no component uses any more (a replaced or removed
 * image), after a save has made that state the one on disk. `keep` names files
 * imported this session that the saved project may not reference yet (an
 * import whose edit is still on its way), so they are never cleared early.
 * Returns the names removed. `stoppedBy` receives the names of the copies of
 * the project file that cannot be read, when unused files stay because of them.
 * `discard` is the system's bin in the app: a copy of the project kept somewhere
 * else may still use a file, and nothing here can know of it.
 */
export async function removeUnreferencedAssets(
  projectDir: string,
  project: ModProject,
  keep: ReadonlySet<string> = new Set(),
  stoppedBy: string[] = [],
  discard: Discard = (path) => rm(path)
): Promise<string[]> {
  const inUse = assetFilesInUse(project);
  let entries: string[];
  try {
    entries = await readdir(join(projectDir, 'assets'));
  } catch {
    return [];
  }
  const ours = (n: string) => OWN_STUDIO_FILE.test(n) || OWN_IMAGE_FILE.test(n);
  const candidates = entries.filter((n) => ours(n) && !inUse.has(n) && !keep.has(n));
  if (!candidates.length) return [];
  // Images an asset record names, used or not: only these were written by this app.
  const recorded = recordedAssetFiles(project);
  // Every copy of the project in its folder, 5CAM's own or the person's: a file one of them uses must survive. When one
  // cannot be read, or the folder cannot be looked through, what is used is not known, so nothing goes.
  const { copies, unread, whole } = await copiesInFolder(projectDir, PROJECT_FILE, (path) => dirname(path) === 'assets' && ours(basename(path)));
  if (!whole) return [];
  for (const copy of copies) {
    for (const f of assetFilesInUse(copy)) inUse.add(f);
    for (const f of recordedAssetFiles(copy)) recorded.add(f);
  }
  const unused = candidates.filter((name) => !inUse.has(name) && (OWN_STUDIO_FILE.test(name) || recorded.has(name)));
  if (unread.length) {
    // The backup is written afresh by the next save, and a scratch file goes by itself: not worth a word.
    if (unused.length) stoppedBy.push(...unread.filter((name) => name !== PROJECT_FILE + BAK_SUFFIX && !SAVE_SCRATCH.test(name)));
    return [];
  }
  const removed: string[] = [];
  for (const name of unused) {
    const path = assetPath(projectDir, name);
    try {
      if (!(await lstat(path)).isFile()) continue;
      await discard(path);
      removed.push(name);
    } catch {
      // A file another program holds open, or a disk without a bin: tried again at the next save.
    }
  }
  return removed;
}

/**
 * The project without the asset records nothing uses any more and whose file is gone: a replaced or removed
 * picture's record otherwise stays in every later save. A record stays while anything could still need it: a
 * component or pack file names it, its file is still in assets/ (the clean-up removes it only once no backup or
 * kept copy uses it, and its record is what shows the file is 5CAM's), or it is an import of this session (`keep`).
 * Returns the same project when nothing goes, and the ids that went.
 */
export async function compactAssetRecords(projectDir: string, project: ModProject, keep: ReadonlySet<string> = new Set()): Promise<{ project: ModProject; dropped: string[] }> {
  const referenced = referencedAssetIds(project);
  const dropped: string[] = [];
  for (const a of project.assets) {
    if (referenced.has(a.id) || keep.has(a.fileName)) continue;
    try {
      await lstat(assetPath(projectDir, a.fileName));
      continue; // still on disk
    } catch (err) {
      if (errnoCode(err) !== 'ENOENT') continue; // a name that cannot be checked is kept
    }
    dropped.push(a.id);
  }
  if (!dropped.length) return { project, dropped };
  const gone = new Set(dropped);
  return { project: { ...project, assets: project.assets.filter((a) => !gone.has(a.id)) }, dropped };
}

/** Every file name an asset record names, used or not; tolerant of a malformed project or backup. */
function recordedAssetFiles(project: ModProject): Set<string> {
  const files = new Set<string>();
  if (!project || typeof project !== 'object' || !Array.isArray(project.assets)) return files;
  for (const a of project.assets) {
    if (a && typeof a === 'object' && typeof a.fileName === 'string') files.add(a.fileName);
  }
  return files;
}

/** The asset file names a project (or a backup's raw JSON) uses; tolerant of a malformed one. */
function assetFilesInUse(project: ModProject): Set<string> {
  const files = new Set<string>();
  if (!project || typeof project !== 'object' || !Array.isArray(project.assets) || !Array.isArray(project.components)) return files;
  const referenced = referencedAssetIds(project);
  for (const a of project.assets) {
    if (a && typeof a === 'object' && typeof a.id === 'string' && typeof a.fileName === 'string' && referenced.has(a.id)) files.add(a.fileName);
  }
  return files;
}

/** Put a file where none is yet. */
async function putNew(path: string, bytes: Uint8Array): Promise<void> {
  if (await exists(path)) throw Object.assign(new Error(`There is a file “${path}” already.`), { code: 'EEXIST' });
  await putInPlace(path, bytes);
  await syncFolder(dirname(path));
}

/**
 * Write an imported image into the project's assets/ folder. The name is
 * protected (`pending`) before the file exists, so a save finishing while it
 * is written cannot see an unreferenced file and delete it; a failed write
 * takes the protection off again. The file is whole and on the disk before it has its name, so the project saved after
 * it never names a cut one, and an import that fails leaves nothing. `write` is replaceable for tests.
 */
export async function writeImportedAsset(
  projectDir: string,
  fileName: string,
  buffer: Uint8Array,
  pending: Set<string>,
  write: (path: string, data: Uint8Array) => Promise<void> = putNew
): Promise<void> {
  pending.add(fileName);
  try {
    await mkdir(join(projectDir, 'assets'), { recursive: true });
    await write(realAssetPath(projectDir, fileName), buffer);
  } catch (err) {
    pending.delete(fileName);
    throw err;
  }
}
