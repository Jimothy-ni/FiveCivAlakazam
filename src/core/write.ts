/** Writes a built mod to disk (Node-only). Shared by the app and tests. */

import { createHash, randomBytes } from 'node:crypto';
import { lstat, mkdir, readdir, readFile, realpath, rename, rm, stat } from 'node:fs/promises';
import { basename, dirname, join, relative, resolve, sep } from 'node:path';
import type { BuildResult } from './build';
import { md5Hex, readAudit } from './auditFile';
import { syncFolder, writeDurably } from './durableWrite';
import { IN_THE_BIN } from './exportNames';
import { addSentence, withSystemWords } from './failureWords';
import { failureKind } from './failureKind';
import { renameWithRetry } from './renameWithRetry';
import { zipEntries } from './zipEntries';

/** Written into a mod folder by every 5CAM export (build.ts BUILD_AUDIT_FILE); with the .modinfo's id, proof the folder is ours. */
const AUDIT_FILE = 'FiveCivAlakazam.audit.json';
/** The date 5CAM gives every file of its zips (vendor/modules/zip.ts), as `zipEntries` reads it. */
const ZIP_DATE_MS = Date.UTC(1980, 0, 1);
/** What exports of 5CAM 0.5.0 and earlier wrote without listing it in the audit file. */
const UNLISTED_OLD_FILES = [AUDIT_FILE, 'WorkshopInfo.txt'];
/** How long after an export's other files one may be dated and still count as written with them (`judgeExport`). */
const ONE_EXPORT_MS = 60_000;
/** Put in a staging folder first, naming the mod, so a staging folder a crash left behind is known as ours. */
const STAGING_MARK = '.5cam-staging';

const win = () => process.platform === 'win32';
/** A path as compared: resolved, and without letter case on Windows, whose file names ignore it. */
const key = (path: string) => (win() ? resolve(path).toLowerCase() : resolve(path));

async function exists(path: string): Promise<boolean> {
  try {
    await lstat(path);
    return true;
  } catch {
    return false;
  }
}

function errnoCode(err: unknown): string | undefined {
  const code = (err as { code?: unknown } | null)?.code;
  return typeof code === 'string' ? code : undefined;
}

/** A mod id as compared: no braces or spaces, lower case. */
export function normalModId(id: string): string {
  return id.trim().replace(/^\{/, '').replace(/\}$/, '').trim().toLowerCase();
}

/** The id and name in a .modinfo's text. */
export function modinfoIdentity(text: string): { id: string | null; name: string | null } {
  const id = /<Mod\s[^<>]*?\bid\s*=\s*"([^"]*)"/.exec(text)?.[1] ?? null;
  const name = /<Name>([^<]*)<\/Name>/.exec(text)?.[1] ?? null;
  return { id: id === null ? null : normalModId(unescapeXml(id)), name: name === null ? null : unescapeXml(name).trim() };
}

function unescapeXml(s: string): string {
  return s.replace(/&(lt|gt|quot|apos|amp);/g, (_, e: string) => ({ lt: '<', gt: '>', quot: '"', apos: "'", amp: '&' })[e]!);
}

/** The scratch name beside `path` for one run: `<path>.5cam-tmp-1a2b3c4d`. exportNames.ts counts the longest. */
function scratchName(path: string, what: 'tmp' | 'bak'): string {
  return `${path}.5cam-${what}-${randomBytes(4).toString('hex')}`;
}

/**
 * Every file under `dir`, as relative paths with `/`, with its size and time. `plain`: an ordinary file. A link is
 * listed, never followed, and a pipe or a device never read: it would hold the export up for ever.
 */
async function listFiles(dir: string): Promise<{ path: string; size: number; mtimeMs: number; plain: boolean }[]> {
  const out: { path: string; size: number; mtimeMs: number; plain: boolean }[] = [];
  const walk = async (at: string) => {
    for (const entry of await readdir(at, { withFileTypes: true })) {
      const full = join(at, entry.name);
      const rel = relative(dir, full).split(sep).join('/');
      if (entry.isDirectory()) {
        await walk(full);
      } else {
        const info = await lstat(full);
        out.push({ path: rel, size: info.size, mtimeMs: info.mtimeMs, plain: info.isFile() });
      }
    }
  };
  await walk(dir);
  return out.sort((a, b) => (a.path < b.path ? -1 : a.path > b.path ? 1 : 0));
}

/** One thing in the way of an export that 5CAM may not replace on its own. */
interface ExportConflictItem {
  /**
   * `foreign`: a folder or file 5CAM did not make; `otherProject`: an export of another 5CAM project (another mod id)
   * with the same folder name; `edited`: this project's export, with files added or changed since; `otherCopy`: the
   * export of another copy of this project (a copied project folder keeps its mod id).
   */
  kind: 'foreign' | 'otherProject' | 'edited' | 'otherCopy';
  path: string;
  /** What stands at `path`; when left out, a zip where the name says so, else a folder. */
  is?: 'folder' | 'zip' | 'file';
  /** For `otherCopy`: that copy's project folder. */
  otherFolder?: string;
  /** For `otherProject`: that mod's name, as its .modinfo gives it. */
  otherName?: string;
  /** For `edited`: the files added or changed, relative to the folder (the first few, once it is a question). */
  changed?: string[];
}

export interface ExportConflict {
  items: ExportConflictItem[];
  /**
   * What the folder held when it was looked at. An export told to replace a conflict names this; when the folder has
   * changed since, it is a new conflict and is asked about again.
   */
  fingerprint: string;
}

/** The export stopped before writing anything: something in the way needs the user's choice. */
export class ExportConflictError extends Error {
  constructor(readonly conflict: ExportConflict) {
    super(`An export would replace ${conflict.items.map((i) => `“${i.path}”`).join(' and ')}, which 5CAM did not make as it is now.`);
    this.name = 'ExportConflictError';
  }
}

type Ownership = { state: 'absent' } | { state: 'ours' } | ({ state: 'conflict' } & ExportConflictItem);

/** One file of an export looked at: on disk, or in its zip. */
interface ExportedFile {
  /** Relative to the mod folder, with `/`. */
  path: string;
  mtimeMs: number;
  /** Not a link, a pipe or a device: those are no part of an export, and are not read. */
  plain: boolean;
  read: () => Promise<Buffer>;
}

type Verdict = { kind: 'ours' } | { kind: 'foreign' } | { kind: 'otherProject'; otherName: string } | { kind: 'edited'; changed: string[] };

/**
 * Whether these files are this project's export as it was written: its audit file, a .modinfo with this mod's id, no
 * file added and none changed. The audit holds the md5 of every file of the export and its own (auditFile.ts), so a
 * change to any is seen. A file taken away is no change: replacing the rest loses nothing.
 *
 * An export of 5CAM 0.5.0 or earlier has only the md5s its .modinfo lists: none of the .modinfo, the game test
 * checklist or the audit file. Asking about each of those at the first export after an update would be a false alarm
 * for everyone, and teach people to agree without reading; passing them all would lose the notes of the few who wrote
 * some. Their dates tell the two apart: one export writes all its files together, so such a file dated over a minute
 * after the newest of the files known to be unchanged was changed since.
 *
 * A zip to share (`inZip`) holds no audit file (build.ts `filesToShare`): its .modinfo lists every other file with its
 * md5, and a changed .modinfo shows by its date, which 5CAM sets the same in every zip and a zip program does not.
 */
async function judgeExport(files: readonly ExportedFile[], modId: string, inZip = false): Promise<Verdict> {
  const auditFile = files.find((f) => f.path === AUDIT_FILE && f.plain);
  const audit = auditFile && readAudit((await auditFile.read()).toString('utf8'));
  if (!audit && !inZip) return { kind: 'foreign' };
  // Its .modinfo files: the one naming this mod makes the folder ours; another id is another project's export.
  let ownModinfo: string | null = null;
  let modinfoPath = '';
  let other: string | null = null;
  for (const f of files) {
    if (f.path.includes('/') || !f.path.toLowerCase().endsWith('.modinfo') || !f.plain) continue;
    const text = (await f.read()).toString('utf8');
    const identity = modinfoIdentity(text);
    if (identity.id && identity.id === normalModId(modId)) [ownModinfo, modinfoPath] = [text, f.path];
    else if (identity.id) other = identity.name || identity.id;
  }
  if (ownModinfo === null) return other !== null ? { kind: 'otherProject', otherName: other } : { kind: 'foreign' };

  const fold = (p: string) => (win() ? p.toLowerCase() : p);
  const md5 = new Map<string, string>();
  const old = audit?.intact === undefined;
  if (old) for (const m of ownModinfo.matchAll(/<File\s[^<>]*?\bmd5="([0-9A-Fa-f]{32})"[^<>]*>([^<]*)<\/File>/g)) md5.set(fold(unescapeXml(m[2]!)), m[1]!.toUpperCase());
  else for (const f of audit.files) if (f.md5) md5.set(fold(f.path), f.md5);
  if (!audit) {
    const changed = await changedFiles(files, async (f) => (f.path === modinfoPath ? f.mtimeMs !== ZIP_DATE_MS : md5Hex(await f.read()) !== md5.get(fold(f.path))));
    return changed.length ? { kind: 'edited', changed } : { kind: 'ours' };
  }
  const expected = new Set([...audit.files.map((f) => f.path), ...(old ? UNLISTED_OLD_FILES : [AUDIT_FILE])].map(fold));

  const changed = new Set<ExportedFile>();
  const unhashed: ExportedFile[] = [];
  let newest = -Infinity;
  for (const f of files) {
    const want = md5.get(fold(f.path));
    if (!f.plain || !expected.has(fold(f.path))) changed.add(f);
    else if (f === auditFile && !old) {
      if (!audit.intact) changed.add(f);
    } else if (!want) unhashed.push(f);
    else if (md5Hex(await f.read()) !== want) changed.add(f);
    else newest = Math.max(newest, f.mtimeMs);
  }
  if (newest === -Infinity) newest = Math.min(...unhashed.map((f) => f.mtimeMs));
  for (const f of unhashed) if (!old || f.mtimeMs > newest + ONE_EXPORT_MS) changed.add(f);
  return changed.size ? { kind: 'edited', changed: files.filter((f) => changed.has(f)).map((f) => f.path) } : { kind: 'ours' };
}

async function changedFiles(files: readonly ExportedFile[], isChanged: (f: ExportedFile) => Promise<boolean>): Promise<string[]> {
  const out: string[] = [];
  for (const f of files) if (await isChanged(f)) out.push(f.path);
  return out;
}

/** Whether `modDir` may be replaced without asking: absent, empty, or this project's export as it was written. */
export async function exportFolderOwnership(modDir: string, modId: string): Promise<Ownership & { fingerprint: string }> {
  let info;
  try {
    info = await lstat(modDir);
  } catch (err) {
    if (errnoCode(err) === 'ENOENT') return { state: 'absent', fingerprint: 'absent' };
    throw err;
  }
  if (!info.isDirectory()) {
    return { state: 'conflict', kind: 'foreign', path: modDir, is: 'file', fingerprint: `entry:${info.size}:${info.mtimeMs}` };
  }
  const files = await listFiles(modDir);
  const fingerprint = createHash('sha256')
    .update(JSON.stringify(files))
    .digest('hex');
  if (files.length === 0) return { state: 'ours', fingerprint };
  const verdict = await judgeExport(files.map((f) => ({ ...f, read: () => readFile(join(modDir, f.path)) })), modId);
  return verdict.kind === 'ours' ? { state: 'ours', fingerprint } : { state: 'conflict', path: modDir, fingerprint, ...verdict };
}

/**
 * Whether an existing zip may be replaced without asking: a zip of this project's export as it was written, judged as
 * the folder is. A file beside the mod folder in it was put there by a person. (5CAM dates every file of its zips the
 * same day in 1980, so in a zip of an earlier version a file changed since stands out by its date.)
 */
async function zipOwnership(zipPath: string, folderName: string, modId: string): Promise<Ownership & { fingerprint: string }> {
  let info;
  try {
    info = await lstat(zipPath);
  } catch (err) {
    if (errnoCode(err) === 'ENOENT') return { state: 'absent', fingerprint: 'absent' };
    throw err;
  }
  const fingerprint = `zip:${info.size}:${info.mtimeMs}`;
  if (!info.isFile()) return { state: 'conflict', kind: 'foreign', path: zipPath, is: info.isDirectory() ? 'folder' : 'file', fingerprint };
  const root = `${folderName}/`;
  const entries = zipEntries(await readFile(zipPath)) ?? [];
  const files = entries.map((e) => ({ path: e.name.startsWith(root) ? e.name.slice(root.length) : `../${e.name}`, mtimeMs: e.mtimeMs, plain: true, read: e.read }));
  // One that cannot be unpacked is not as 5CAM wrote it.
  const verdict = await judgeExport(files, modId, true).catch((): Verdict => ({ kind: 'foreign' }));
  if (verdict.kind === 'ours') return { state: 'ours', fingerprint };
  if (verdict.kind === 'edited') verdict.changed = verdict.changed.map((path) => path.replace(/^\.\.\//, ''));
  return { state: 'conflict', path: zipPath, fingerprint, ...verdict };
}

/** The conflict the user is asked about: what is in the way, the first few changed files named, and its fingerprint. */
function conflictError(found: ({ state: 'conflict'; fingerprint: string } & ExportConflictItem)[]): ExportConflictError {
  return new ExportConflictError({
    items: found.map((i) => ({ kind: i.kind, path: i.path, ...(i.is !== undefined ? { is: i.is } : {}), ...(i.otherName !== undefined ? { otherName: i.otherName } : {}), ...(i.otherFolder !== undefined ? { otherFolder: i.otherFolder } : {}), ...(i.changed ? { changed: i.changed.slice(0, 10) } : {}) })),
    fingerprint: createHash('sha256').update(found.map((i) => `${i.path}\0${i.fingerprint}`).join('\0')).digest('hex'),
  });
}

/** What `writeModToDisk` needs besides the build. */
interface WriteOptions {
  /** The zip of the mod, written as `<folder>.zip` in the same all-or-nothing step. */
  zip?: Uint8Array | null;
  /** The folder the zip goes in, there already; beside the mod's folder by default. */
  zipDir?: string;
  /** The project's mod id; defaults to the id in the build's .modinfo. */
  modId?: string;
  /** Folders the export must never replace, nor a folder holding them: the open project. */
  protect?: readonly string[];
  /** The project folder of another copy of this project, when the mod folder was last written from that one. */
  otherCopy?: string;
  /** The same for the zip, which may go into one folder for all projects. */
  otherCopyOfZip?: string;
  /** The fingerprint of a conflict the user agreed to: what is in the way is moved to the bin, never deleted. */
  replace?: string;
  /** Move a folder or file to the bin (the Recycle Bin, the Trash). Needed for `replace`. */
  discard?: (path: string) => Promise<void>;
  /** What must be done before the new export takes its place, once it is whole and staged. When it fails, nothing is replaced. */
  beforeSwap?: () => Promise<void>;
}

/** Where the zip of a mod folder is written. */
export function zipPathOf(zipDir: string, folderName: string): string {
  return join(zipDir, `${folderName}.zip`);
}

/** One write to a destination at a time: two exports never share scratch folders or swap past each other, nor two saves of a project. */
const running = new Map<string, Promise<unknown>>();

export async function serialized<T>(path: string, run: () => Promise<T>): Promise<T> {
  const k = key(path);
  const before = running.get(k) ?? Promise.resolve();
  const mine = before.catch(() => undefined).then(run);
  const tail = mine.catch(() => undefined);
  running.set(k, tail);
  try {
    return await mine;
  } finally {
    if (running.get(k) === tail) running.delete(k);
  }
}

async function realOrResolved(path: string): Promise<string> {
  try {
    return await realpath(path);
  } catch {
    return resolve(path);
  }
}

/** Refuse a mod folder that is, or holds, a protected folder (the open project). */
async function assertNotProtected(baseDir: string, folderName: string, protect: readonly string[]): Promise<void> {
  const modDir = join(baseDir, folderName);
  const target = key(join(await realOrResolved(baseDir), folderName));
  for (const p of protect) {
    const kept = key(await realOrResolved(p));
    if (kept === target || kept.startsWith(target.endsWith(sep) ? target : target + sep)) {
      throw new Error(
        `The export would replace the folder “${modDir}”, which holds your project. Nothing was written. Choose another MODS folder, or move the project to a folder of its own.`
      );
    }
  }
}

/** The mod id in the build's .modinfo. */
function buildModId(result: BuildResult): string {
  const modinfo = result.files.find((f) => f.path === result.modinfoFileName);
  const text = modinfo ? (typeof modinfo.content === 'string' ? modinfo.content : Buffer.from(modinfo.content).toString('utf8')) : '';
  return modinfoIdentity(text).id ?? '';
}

/** A write whose failure says where it was: a full disk gives an error without a path, and the zip may lie on another disk. */
async function writeAt(path: string, bytes: string | Uint8Array): Promise<void> {
  try {
    await writeDurably(path, bytes);
  } catch (err) {
    if (err && typeof err === 'object' && (err as { path?: unknown }).path === undefined) Object.assign(err, { path });
    throw err;
  }
}

/** How many files are written at once: waiting for the disk to have each before the next would take twice as long. */
const WRITES_AT_ONCE = 4;

/** Write `files` below `dir`, each on the disk when this returns. A write that fails ends it once no other is under way, so what is there can be removed. */
async function writeAll(dir: string, files: BuildResult['files']): Promise<void> {
  const folders = new Set([dir]);
  for (const file of files) {
    const folder = dirname(join(dir, file.path));
    await mkdir(folder, { recursive: true });
    folders.add(folder);
  }
  const left = [...files];
  const failed: unknown[] = [];
  const writer = async () => {
    for (let file = left.shift(); file && !failed.length; file = left.shift()) {
      await writeAt(join(dir, file.path), file.content).catch((err: unknown) => failed.push(err));
    }
  };
  await Promise.all(Array.from({ length: WRITES_AT_ONCE }, writer));
  if (failed.length) throw failed[0];
  for (const folder of folders) await syncFolder(folder);
}

/** What the mark of a scratch folder says; null when it has none that is a file. */
async function readMark(dir: string): Promise<string | null> {
  const mark = join(dir, STAGING_MARK);
  try {
    return (await lstat(mark)).isFile() ? await readFile(mark, 'utf8') : null;
  } catch {
    return null;
  }
}

/** Mark a scratch folder as this mod's; false when it cannot be (a full disk), with no half-written mark left. */
async function markScratch(dir: string, modId: string): Promise<boolean> {
  const mark = join(dir, STAGING_MARK);
  try {
    // One already there is not written again: a full disk would leave it empty.
    if ((await readMark(dir)) !== modId) await writeDurably(mark, modId);
    return true;
  } catch {
    await rm(mark, { force: true }).catch(() => undefined);
    return false;
  }
}

/**
 * Remove a scratch folder of this mod, marked first and the mark removed last: one a held file stops half way still
 * says whose it is, and the next export finishes removing it. On a disk too full for the mark, the files that show
 * whose it is without one (the .modinfo) go after the rest has made room. Never throws.
 */
async function removeScratch(dir: string, modId: string): Promise<void> {
  try {
    const names = (await readdir(dir)).filter((name) => name !== STAGING_MARK);
    const remove = async (which: string[]) => {
      for (const name of which) await rm(join(dir, name), { recursive: true, force: true });
    };
    const proof = (name: string) => name === AUDIT_FILE || name.toLowerCase().endsWith('.modinfo');
    if (!(await markScratch(dir, modId))) {
      await remove(names.filter((name) => !proof(name)));
      await markScratch(dir, modId);
    }
    await remove(names);
    await rm(dir, { recursive: true, force: true });
  } catch {
    // Held open by another program: tried again at the next export.
  }
}

/**
 * Whether a scratch folder whose mark was cut short (a full disk leaves it empty) is this mod's: nothing else is in it,
 * or what is there is this project's own export, unchanged.
 */
async function isOursWithoutMark(dir: string, modId: string): Promise<boolean> {
  const files = (await listFiles(dir)).filter((f) => f.path !== STAGING_MARK);
  return !files.length || (await judgeExport(files.map((f) => ({ ...f, read: () => readFile(join(dir, f.path)) })), modId)).kind === 'ours';
}

/** Whether a zip cut short is one 5CAM was writing for a mod folder of this name: nothing in it yet, or its first file is of that folder, with the date 5CAM gives every file. */
function isOurCutZip(bytes: Buffer, folderName: string): boolean {
  if (!bytes.length) return true;
  const root = Buffer.from(`${folderName}/`);
  // A local file header: its signature, the date (1 January 1980) at 12, the name at 30.
  return bytes.length >= 30 + root.length && bytes.readUInt32LE(0) === 0x04034b50 && bytes.readUInt16LE(12) === 0x21 && bytes.subarray(30, 30 + root.length).equals(root);
}

/** {@link tidyLeftovers} for one scratch zip: a previous zip is put back when none took its place, else it goes; so does a new one never put in place, whole or cut short. */
async function tidyZip(path: string, previous: boolean, folderName: string, zipPath: string, modId: string, present: boolean): Promise<void> {
  try {
    const bytes = !previous && (await lstat(path)).isFile() ? await readFile(path) : null;
    // With this mod's folder name now, a zip cut anywhere is its own; with another name it must show whose it is.
    const cutShort = bytes !== null && zipEntries(bytes) === undefined && (present || isOurCutZip(bytes, folderName));
    if (!cutShort && (await zipOwnership(path, folderName, modId)).state !== 'ours') return;
    if (previous && !(await exists(zipPath))) await rename(path, zipPath);
    else await rm(path, { force: true });
  } catch {
    // Held open by another program: tried again at the next export.
  }
}

/** A scratch folder or zip of an export, by its name: whose folder it was for, whether it is the zip, and which of the two copies. */
const SCRATCH_NAME = /^(.+?)(\.zip)?\.5cam-(tmp|bak)(-[0-9a-f]{8})?$/;

/**
 * Scratch folders an earlier run left beside the mod folder (a crash, a power cut), under whatever name and version
 * the mod had then: a staging folder of this mod is
 * removed; a kept previous export of this mod is put back when the live folder is gone, else removed; its zips
 * likewise. Anything not shown to be this mod's is left alone. `zipsOnly`: the folder the zips go in, where that is another.
 */
async function tidyLeftovers(baseDir: string, folderName: string, modId: string, zipsOnly = false): Promise<void> {
  let names: string[];
  try {
    names = await readdir(baseDir);
  } catch {
    return;
  }
  for (const name of names) {
    const m = SCRATCH_NAME.exec(name);
    if (!m || (zipsOnly && !m[2])) continue;
    const path = join(baseDir, name);
    const live = join(baseDir, m[1]!);
    if (m[2]) {
      await tidyZip(path, m[3] === 'bak', m[1]!, `${live}.zip`, modId, m[1] === folderName);
      continue;
    }
    // A marked folder is staging or a copy being removed: this mod's when the mark names it, and never put back.
    const mark = await readMark(path);
    if (mark !== null) {
      const cutShort = mark !== modId && modId.startsWith(mark);
      if (cutShort ? await isOursWithoutMark(path, modId).catch(() => false) : normalModId(mark) === normalModId(modId)) await removeScratch(path, modId);
      continue;
    }
    // Unmarked: a previous export moved aside by a run that stopped mid-swap, when it is this mod's unchanged export.
    if ((await exportFolderOwnership(path, modId).catch(() => null))?.state !== 'ours') continue;
    const empty = !(await listFiles(path).catch(() => [])).length;
    if (m[3] === 'bak' && !empty && !(await exists(live))) await rename(path, live).catch(() => undefined);
    else await removeScratch(path, modId);
  }
}

/**
 * Writes the mod into `<baseDir>/<folderName>`, and its zip beside it (or in `zipDir`) when given, so a failure can never destroy the
 * previous working export, and never replaces what 5CAM did not make:
 *   1. refuse a folder that is or holds the open project; tidy this mod's scratch an earlier run left
 *   2. check the folder (and zip) in the way are this project's own unchanged export; anything else stops with an
 *      {@link ExportConflictError} until the user agrees, and then goes to the bin, never deleted
 *   3. write every file into a staging folder of this run's own (`<folder>.5cam-tmp-<random>`), the zip into its own
 *      staging file, all of it flushed to the disk, and check each is whole and nothing holds it; then what must come
 *      first (`beforeSwap`); only then does what the user gave up go to the bin
 *   4. move the previous export (and zip) aside under this run's names, and move the new ones into place
 *   5. once that is on the disk too, delete the previous ones (best effort)
 * If step 4 fails, the previous export and zip are put back; whatever could not be put back, or is in the bin, is named
 * in the error.
 * Returns the mod folder path.
 */
export async function writeModToDisk(result: BuildResult, baseDir: string, options: WriteOptions = {}): Promise<string> {
  const modDir = join(baseDir, result.folderName);
  const zipDir = options.zip && options.zipDir !== undefined && key(options.zipDir) !== key(baseDir) ? options.zipDir : baseDir;
  // One at a time in a folder, not only for one mod folder: each clears what an earlier one of the same mod left there.
  // Two folders are always taken in one order, so two exports never wait for each other.
  const [first, second] = [baseDir, zipDir].sort((a, b) => (key(a) < key(b) ? -1 : 1)) as [string, string];
  const run = () => writeLocked(result, baseDir, modDir, zipDir, options);
  return serialized(first, zipDir === baseDir ? run : () => serialized(second, run));
}

async function writeLocked(result: BuildResult, baseDir: string, modDir: string, zipDir: string, options: WriteOptions): Promise<string> {
  const modId = options.modId ?? buildModId(result);
  const zipPath = zipPathOf(zipDir, result.folderName);
  const tmpDir = scratchName(modDir, 'tmp');
  const bakDir = scratchName(modDir, 'bak');
  const zipTmp = scratchName(zipPath, 'tmp');
  const zipBak = scratchName(zipPath, 'bak');

  // 1–2: nothing is written until the target is known to be ours.
  await assertNotProtected(baseDir, result.folderName, options.protect ?? []);
  if (zipDir !== baseDir) {
    const [into, mod] = [key(await realOrResolved(zipDir)), key(join(await realOrResolved(baseDir), result.folderName))];
    if (into === mod || into.startsWith(mod + sep)) {
      throw new Error(`The zip would go into the mod’s own folder “${modDir}”, which every export makes again. Nothing was written. Choose another folder for the zip under Export options, then export again.`);
    }
  }
  let discardFolder = false;
  let discardZip = false;
  try {
    if (zipDir !== baseDir) await tidyLeftovers(zipDir, result.folderName, modId, true);
    await tidyLeftovers(baseDir, result.folderName, modId);
    const seen = await exportFolderOwnership(modDir, modId);
    const orCopy = (own: typeof seen, path: string, otherFolder: string | undefined): typeof seen =>
      own.state === 'ours' && otherFolder !== undefined ? { state: 'conflict', kind: 'otherCopy', path, otherFolder, fingerprint: own.fingerprint } : own;
    const folder = orCopy(seen, modDir, options.otherCopy);
    const zip = options.zip ? orCopy(await zipOwnership(zipPath, result.folderName, modId), zipPath, options.otherCopyOfZip) : null;
    const items = [folder, ...(zip ? [zip] : [])].filter((o) => o.state === 'conflict');
    if (items.length) {
      const conflict = conflictError(items);
      if (options.replace !== conflict.conflict.fingerprint || !options.discard) throw conflict;
      discardFolder = folder.state === 'conflict';
      discardZip = zip?.state === 'conflict';
    }
  } catch (err) {
    if (err instanceof ExportConflictError) throw err;
    throw writeFailure(modDir, zipPath, err);
  }

  // 3: stage.
  try {
    await mkdir(tmpDir, { recursive: true });
    // On the disk before anything else is: a power cut must not leave a folder nobody can tell the owner of.
    await writeAt(join(tmpDir, STAGING_MARK), modId);
    await writeAll(tmpDir, result.files);
    // Verify the staged folder really holds everything, whole, before the existing export is touched.
    for (const file of result.files) {
      const want = typeof file.content === 'string' ? Buffer.byteLength(file.content) : file.content.length;
      const have = await stat(join(tmpDir, file.path)).catch(() => null);
      if (!have || have.size !== want) throw new Error(`expected file “${file.path}” was not written whole`);
    }
    if (options.zip) {
      await writeAt(zipTmp, options.zip);
      if ((await stat(zipTmp)).size !== options.zip.length) throw new Error(`the zip “${zipPath}” was not written whole`);
    }
  } catch (err) {
    await removeScratch(tmpDir, modId);
    await rm(zipTmp, { force: true }).catch(() => undefined);
    throw writeFailure(modDir, zipPath, err);
  }

  // Looked at again before anything is moved: a file added to the previous export while this one was staged (a person
  // copying something in), or to its zip, makes it no longer this mod's own output, and it is asked about, not deleted.
  // When it cannot be looked at, what would be deleted is not known, so the export stops as for a locked folder.
  let now: Awaited<ReturnType<typeof exportFolderOwnership>>[];
  try {
    now = [
      ...(discardFolder ? [] : [await exportFolderOwnership(modDir, modId)]),
      ...(options.zip && !discardZip ? [await zipOwnership(zipPath, result.folderName, modId)] : []),
    ];
  } catch (err) {
    await removeScratch(tmpDir, modId);
    await rm(zipTmp, { force: true }).catch(() => undefined);
    throw writeFailure(modDir, zipPath, err);
  }
  const changed = now.filter((o) => o.state === 'conflict');
  if (changed.length) {
    await removeScratch(tmpDir, modId);
    await rm(zipTmp, { force: true }).catch(() => undefined);
    throw conflictError(changed);
  }

  // The new export is whole and staged. Its mark goes, and it is renamed once already, so a program holding one of its
  // files (a virus scanner reading them) stops the export here, with everything in its place, not after the bin.
  const ready = scratchName(modDir, 'tmp');
  try {
    await renameWithRetry(tmpDir, ready);
    await rm(join(ready, STAGING_MARK));
    await syncFolder(ready);
  } catch (err) {
    await removeScratch((await exists(ready)) ? ready : tmpDir, modId);
    await rm(zipTmp, { force: true }).catch(() => undefined);
    throw writeFailure(modDir, zipPath, err);
  }
  try {
    await options.beforeSwap?.();
  } catch (err) {
    await removeScratch(ready, modId);
    await rm(zipTmp, { force: true }).catch(() => undefined);
    throw err;
  }

  // What the user agreed to replace goes to the bin before the swap; if it cannot, nothing has changed.
  const binned: string[] = [];
  /** What of the user's is in the bin with nothing in its place, for a failure from here on. */
  const inTheBin = () =>
    binned.length
      ? ` ${IN_THE_BIN} ${binned.map((p) => `“${p}”`).join(' and ')} ${binned.length === 1 ? 'was' : 'were'} moved there before this, and nothing has taken ${binned.length === 1 ? 'its' : 'their'} place. Export again to put the new export there, or get ${binned.length === 1 ? 'it' : 'them'} back from the Recycle Bin (the Trash on Linux).`
      : '';
  try {
    for (const path of [...(discardFolder ? [modDir] : []), ...(discardZip ? [zipPath] : [])]) {
      await options.discard!(path);
      binned.push(path);
    }
  } catch (err) {
    await removeScratch(ready, modId);
    await rm(zipTmp, { force: true }).catch(() => undefined);
    throw new Error(
      withSystemWords(
        `${discardFolder && !binned.length ? `The folder in the way could not be moved to the bin, so nothing was exported. Move or rename “${modDir}”` : `The zip in the way could not be moved to the bin, so nothing was exported. Move or rename “${zipPath}”`} yourself, then export again.${inTheBin()}`,
        err
      ),
      { cause: err }
    );
  }

  // 4: swap. From here the previous export is at risk, so any failure puts it back.
  const done: (() => Promise<void>)[] = [];
  try {
    if (await exists(modDir)) {
      await renameWithRetry(modDir, bakDir);
      done.push(() => renameWithRetry(bakDir, modDir));
    }
    await renameWithRetry(ready, modDir);
    done.push(() => renameWithRetry(modDir, ready));
    if (options.zip) {
      if (await exists(zipPath)) {
        await renameWithRetry(zipPath, zipBak);
        done.push(() => renameWithRetry(zipBak, zipPath));
      }
      await renameWithRetry(zipTmp, zipPath);
      done.push(() => renameWithRetry(zipPath, zipTmp));
    }
  } catch (err) {
    let complete = true;
    for (const undo of done.reverse()) {
      try {
        await undo();
      } catch {
        complete = false;
      }
    }
    await removeScratch(ready, modId);
    await rm(zipTmp, { force: true }).catch(() => undefined);
    const out = writeFailure(modDir, zipPath, err);
    out.message = addSentence(out.message, inTheBin());
    if (!complete) {
      // Say where everything is, so nothing is lost unseen.
      const kept: string[] = [];
      for (const p of [bakDir, zipBak]) if (await exists(p)) kept.push(`“${p}”`);
      out.message = addSentence(
        out.message,
        kept.length
          ? ` The previous export could not be put back in place; it is kept as ${kept.join(' and ')}. Rename it back (without the part from “.5cam-bak”) to use it again.`
          : ' The previous export could not be put back in place. Export again to make a new one.'
      );
    }
    throw out;
  }

  // 5: success. The new export is in place, so a previous copy that cannot be removed (a file in it held open by the
  // game or a file manager) must not turn success into failure; the next export removes it, as this mod's scratch.
  // The swap is on the disk before they go, so a power cut finds the one or the other.
  await syncFolder(baseDir);
  if (options.zip && zipDir !== baseDir) await syncFolder(zipDir);
  if (await exists(bakDir)) await removeScratch(bakDir, modId);
  await rm(zipBak, { force: true }).catch(() => undefined);
  return modDir;
}

/**
 * The error an export reports: what happened and what to do, then the system's
 * own reason apart (failureWords.ts). The errno
 * code is kept on the error (`code`), so diagnostics can classify it without
 * the path.
 */
function writeFailure(modDir: string, zipPath: string, err: unknown): Error {
  const code = errnoCode(err);
  // A failure at the zip (or at its scratch copies) is not the folder's.
  const { path, dest } = (err ?? {}) as { path?: unknown; dest?: unknown };
  const zip = [path, dest].some((p) => typeof p === 'string' && p.startsWith(zipPath));
  const target = zip ? zipPath : modDir;
  // What a held file and a missing permission have in common is only that nothing was written: each has its own cure.
  const kind = failureKind(err, process.platform);
  // A failure inside the export already there is about that; any other about the folder both go in.
  const place = path === zipPath ? zipPath : zip ? dirname(zipPath) : typeof path === 'string' && path.startsWith(modDir + sep) ? modDir : dirname(modDir);
  const message =
    kind === 'refused'
      ? `5CAM is not allowed to write to “${place}”. Check that it is not read-only and that your account may change it, or ${zip ? 'choose another folder for the zip under Export options' : 'export to another folder'}, then export again.`
      : kind
        ? zip
          ? `The zip “${zipPath}” is locked or in use. Close any window or program that has it open, then export again.`
          : `The mod folder “${modDir}” is locked or in use. Close Civilization V, and any window or program showing that folder, then export again.`
      : code === 'ENAMETOOLONG' && typeof path === 'string'
        ? `The mod could not be written to “${target}”, because the name “${basename(path)}” is too long for this disk. Shorten the name of the item it is made from, or the mod’s name, then export again.`
        : code === 'ENOSPC' || code === 'EDQUOT'
          ? `The ${zip ? 'zip' : 'mod'} could not be written to “${target}”, because the disk is full. Make some room on it, ${zip ? 'or choose another folder for the zip under Export options, ' : ''}then export again.`
          : `The ${zip ? 'zip' : 'mod'} could not be written to “${target}”. Check that the folder it goes in is still there and that you can write to it, then export again.`;
  const out = new Error(withSystemWords(message, err), { cause: err });
  if (typeof code === 'string') Object.assign(out, { code });
  return out;
}
