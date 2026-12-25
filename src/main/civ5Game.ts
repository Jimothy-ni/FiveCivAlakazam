/**
 * The user's own Civilization V install, read for the game leaders' own words (what a change to a game leader quotes):
 * 5CAM never ships the game's dialogue, it reads it from the game the user has, when first asked.
 *
 * The read runs in a worker thread (./leaderLinesWorker.ts, started by ./leaderLinesService.ts through
 * {@link runLeaderLinesWorker}), never in the main process: with a memory cap (resourceLimits) and a time limit that
 * terminates it, no crafted file can freeze the main process, run its memory out, or outlive the time limit
 * (a timer cannot stop a synchronous parse in the main process). An ask while a read is in
 * flight joins it; a found answer is kept for the session; a not-found one, or a read terminated for time, is not, so
 * the next ask starts afresh.
 *
 * Where the game is: `steamapps/common/Sid Meier's Civilization V/Assets` under each Steam root (on Windows also the
 * root the registry names, `HKCU\Software\Valve\Steam` SteamPath; not tried on Windows) and every library its libraryfolders.vdf lists. The native Linux game keeps the same files under
 * `steamassets/assets` with lower-case names (as its players write; not tried on one), so every name is matched in any
 * case.
 *
 * Inside the worker the files are untrusted input: only the dialogue folders are listed, each to a bounded number of
 * entries, never a folder that is a link or resolves outside Assets (checked again after listing, by device and inode);
 * each file is read the bounded way (./boundedRead.ts); files are de-duplicated by their path in lower case (EN_US and
 * en_US are one folder on a case-insensitive disk); the parse is one linear scan (src/core/schema/leaderDialog.ts).
 * Read-only.
 */

import { execFile } from 'node:child_process';
import { lstat, opendir, realpath, stat } from 'node:fs/promises';
import { join, sep, win32 } from 'node:path';
import type { Worker, WorkerOptions } from 'node:worker_threads';
import { readText } from '../core/fileText';
import { isLeaderDialogFile, LEADER_DIALOG_LIMITS, leaderDialogOrder, leaderLinesFrom, parseEnglishRows, type LeaderLinesResult } from '../core/schema/leaderDialog';
import { readBoundedFile } from './boundedRead';
import { linuxSteamRoots, readSteamLibraries } from './civ5Mods';

export { readBoundedFile } from './boundedRead';

/** The game's folder name under steamapps/common. */
export const CIV5_FOLDER = "Sid Meier's Civilization V";

/** Where the game's files are in it: the Windows game, and the native Linux one, whose names are all in lower case. */
const ASSETS_FOLDERS = [['Assets'], ['steamassets', 'assets']] as const;

/** Limits of the locator and reader besides the parse's own (LEADER_DIALOG_LIMITS). */
const READER_LIMITS = { entriesPerFolder: 500, dlcFolders: 100, timeoutMs: 15_000, memoryMb: 192, registryMs: 3_000 };

/** What the worker is given: where to look, and nothing else of the main process's environment. */
export interface LeaderLinesAsk {
  platform: NodeJS.Platform;
  home: string;
  env: { ProgramFiles?: string | undefined; 'ProgramFiles(x86)'?: string | undefined; SystemRoot?: string | undefined };
}

/** Steam's own install folder on Windows, from the registry (HKCU\Software\Valve\Steam, SteamPath), or undefined. */
type RegistryQuery = () => Promise<string | undefined>;

/**
 * reg.exe by its full path in the system folder: Windows looks for a bare `reg.exe` in the current folder first, so a
 * reg.exe planted where 5CAM was started from (Downloads) would run instead.
 */
export function regExePath(systemRoot: string | undefined): string {
  return win32.join(systemRoot && /^[A-Za-z]:\\/.test(systemRoot) ? systemRoot : 'C:\\Windows', 'System32', 'reg.exe');
}

/** `reg query` for SteamPath, with a time limit and bounded output (Windows only; read, not tried). */
function steamPathFromRegistry(systemRoot: string | undefined): RegistryQuery {
  return () =>
    new Promise((resolve) => {
      execFile(regExePath(systemRoot), ['query', 'HKCU\\Software\\Valve\\Steam', '/v', 'SteamPath'], { timeout: READER_LIMITS.registryMs, maxBuffer: 64_000, windowsHide: true }, (err, out) => {
        resolve(err ? undefined : parseSteamPath(String(out)));
      });
    });
}

/** SteamPath from `reg query` output ("SteamPath    REG_SZ    c:/program files (x86)/steam"), or undefined. */
export function parseSteamPath(out: string): string | undefined {
  const m = /^[ \t]*SteamPath\s+REG_(?:EXPAND_)?SZ\s+(.+?)\s*$/im.exec(out);
  const path = m?.[1]?.replace(/\//g, '\\');
  // reg writes in the console's code page: a path it could not write (decoded as U+FFFD) is not taken.
  return path && /^[A-Za-z]:\\/.test(path) && path.length < 1024 && !path.includes('\uFFFD') ? path : undefined;
}

/** The Steam roots a machine may have, by platform (Linux: native, the older symlink and Flatpak; Windows: the registry's and Program Files). */
export async function steamRoots(ask: LeaderLinesAsk, registry: RegistryQuery = steamPathFromRegistry(ask.env.SystemRoot)): Promise<string[]> {
  if (ask.platform === 'win32') {
    const fromRegistry = await registry().catch(() => undefined);
    const usual = [ask.env['ProgramFiles(x86)'], ask.env.ProgramFiles].filter((p): p is string => !!p).map((p) => win32.join(p, 'Steam'));
    // One root once: Windows paths are the same in any case (the registry writes "c:/program files (x86)/steam").
    const seen = new Set<string>();
    return [...(fromRegistry ? [fromRegistry] : []), ...usual].filter((r) => {
      const k = win32.normalize(r).toLowerCase();
      if (seen.has(k)) return false;
      seen.add(k);
      return true;
    });
  }
  return linuxSteamRoots(ask.home);
}

/** Every Steam library: the roots and the absolute folders their libraryfolders.vdf files name (each read the bounded way). */
export async function steamLibraries(roots: readonly string[], platform: NodeJS.Platform = process.platform): Promise<string[]> {
  return [...new Set([...roots, ...(await readSteamLibraries(roots, platform))])];
}

/** The game's Assets folders that exist (as folders) under these libraries, first found first. */
export async function civ5AssetsFolders(libraries: readonly string[]): Promise<string[]> {
  const out: string[] = [];
  for (const lib of libraries) {
    for (const folder of ASSETS_FOLDERS) {
      const assets = join(lib, 'steamapps', 'common', CIV5_FOLDER, ...folder);
      try {
        if ((await stat(assets)).isDirectory()) out.push(assets);
      } catch {
        // Not in this library.
      }
    }
  }
  return out;
}

/**
 * The names in a folder of the game, at most `max`: none when the folder is a symbolic link, is missing, resolves
 * outside the game's Assets folder (`root`, resolved), or was swapped while it was listed (another device or inode).
 */
async function listInside(root: string, rel: string, max: number): Promise<string[]> {
  const dir = join(root, rel);
  try {
    const before = await lstat(dir);
    if (before.isSymbolicLink() || !before.isDirectory()) return [];
    const real = await realpath(dir);
    if (real !== root && !real.startsWith(root + sep)) return [];
    const names: string[] = [];
    const d = await opendir(dir);
    try {
      for await (const entry of d) {
        names.push(entry.name);
        if (names.length >= max) break;
      }
    } finally {
      await d.close().catch(() => undefined);
    }
    const after = await lstat(dir);
    return after.dev === before.dev && after.ino === before.ino && !after.isSymbolicLink() ? names : [];
  } catch {
    return [];
  }
}

/** `rel` as the folders under `root` spell it: each step as written, else the one entry of its folder with that name in another case. */
async function spelledInside(root: string, rel: string): Promise<string> {
  let at = '';
  for (const part of rel.split('/')) {
    let name = part;
    try {
      await lstat(join(root, at, part));
    } catch {
      const same = (await listInside(root, at, READER_LIMITS.entriesPerFolder)).filter((n) => n.toLowerCase() === part.toLowerCase());
      if (same.length === 1) name = same[0]!;
    }
    at = at ? `${at}/${name}` : name;
  }
  return at;
}

/** The leader dialogue files under an Assets folder (relative, with `/`), once each by real path, in load order, at most the file limit. */
async function dialogueFiles(root: string): Promise<string[]> {
  const found: string[] = [];
  const seen = new Set<string>();
  const dirs = ['Gameplay/XML/NewText/EN_US/LeaderDialog', 'Gameplay/XML/NewText/en_US/LeaderDialog'];
  for (const pack of await listInside(root, await spelledInside(root, 'DLC'), READER_LIMITS.dlcFolders)) dirs.push(`DLC/${pack}/Gameplay/XML/Text/en_US/LeaderDialog`, `DLC/${pack}/Gameplay/XML/Text/EN_US/LeaderDialog`);
  for (const named of dirs) {
    const dir = await spelledInside(root, named);
    for (const name of await listInside(root, dir, READER_LIMITS.entriesPerFolder)) {
      const rel = `${dir}/${name}`;
      if (!isLeaderDialogFile(rel)) continue;
      // The same file under two spellings of a folder (EN_US and en_US: one folder on a case-insensitive disk) is read
      // once: files are told apart by their path in lower case.
      const key = rel.toLowerCase();
      if (seen.has(key)) continue;
      seen.add(key);
      found.push(rel);
      if (found.length >= LEADER_DIALOG_LIMITS.files) break;
    }
    if (found.length >= LEADER_DIALOG_LIMITS.files) break;
  }
  return leaderDialogOrder(found);
}

/** Read the leaders' words from one Assets folder (in the worker), within the limits; a file that is not a plain readable file within its size is skipped. */
export async function readLeaderLines(assets: string): Promise<LeaderLinesResult> {
  let root: string;
  try {
    root = await realpath(assets);
  } catch {
    return { found: false, why: 'unreadable' };
  }
  const files = await dialogueFiles(root);
  if (files.length === 0) return { found: false, why: 'noDialogue' };
  const texts = new Map<string, string>();
  let total = 0;
  let read = 0;
  for (const rel of files) {
    const left = Math.min(LEADER_DIALOG_LIMITS.fileBytes, LEADER_DIALOG_LIMITS.totalBytes - total);
    if (left <= 0) break;
    const bytes = await readBoundedFile(join(root, rel), left);
    if (!bytes) continue;
    total += bytes.length;
    for (const [k, v] of parseEnglishRows(readText(bytes).text)) texts.set(k, v);
    read++;
  }
  if (read === 0) return { found: false, why: 'unreadable' };
  return { found: true, lines: leaderLinesFrom(texts), files: read };
}

/** The whole read (in the worker): the first install found, or why there is none. */
export async function findLeaderLines(ask: LeaderLinesAsk, registry?: RegistryQuery): Promise<LeaderLinesResult> {
  try {
    const assets = await civ5AssetsFolders(await steamLibraries(await steamRoots(ask, registry), ask.platform));
    if (assets.length === 0) return { found: false, why: 'notInLibraries' };
    let last: LeaderLinesResult = { found: false, why: 'noDialogue' };
    for (const a of assets) {
      last = await readLeaderLines(a);
      if (last.found) return last;
    }
    return last;
  } catch {
    return { found: false, why: 'unreadable' };
  }
}

/** Starts a worker (electron-vite's `?nodeWorker`, or a test's own). */
type SpawnWorker = (options: WorkerOptions) => Worker;

/**
 * The read in a worker: started with `ask`, a memory cap and a time limit; terminated when the time is up (the answer
 * then "tooSlow"), when it fails or runs out of memory ("failed"). The main process only waits on a message.
 */
export function runLeaderLinesWorker(spawn: SpawnWorker, ask: unknown, limits: { timeoutMs: number; memoryMb: number } = READER_LIMITS): Promise<LeaderLinesResult> {
  return new Promise((resolve) => {
    let worker: Worker;
    try {
      worker = spawn({ workerData: ask, resourceLimits: { maxOldGenerationSizeMb: limits.memoryMb, maxYoungGenerationSizeMb: 32, stackSizeMb: 4 } });
    } catch {
      resolve({ found: false, why: 'failed' });
      return;
    }
    let settled = false;
    const finish = (r: LeaderLinesResult) => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      void worker.terminate().catch(() => undefined);
      resolve(r);
    };
    const timer = setTimeout(() => finish({ found: false, why: 'tooSlow' }), limits.timeoutMs);
    worker.once('message', (m: unknown) => finish(isResult(m) ? m : { found: false, why: 'failed' }));
    worker.once('error', () => finish({ found: false, why: 'failed' }));
    worker.once('exit', () => finish({ found: false, why: 'failed' }));
  });
}

const WHYS: ReadonlySet<string> = new Set(['notInLibraries', 'noDialogue', 'unreadable', 'tooSlow', 'failed', 'noBridge']);

/** A message the worker may send: only a result of the right shape and within the parse's own bounds is taken. */
export { isResult as isLeaderLinesResult };
function isResult(m: unknown): m is LeaderLinesResult {
  if (!m || typeof m !== 'object') return false;
  const r = m as { found?: unknown; why?: unknown; lines?: unknown; files?: unknown };
  if (r.found === false) return typeof r.why === 'string' && WHYS.has(r.why);
  if (r.found !== true || typeof r.files !== 'number' || !Number.isInteger(r.files) || r.files < 0 || r.files > LEADER_DIALOG_LIMITS.files) return false;
  if (!r.lines || typeof r.lines !== 'object' || Array.isArray(r.lines)) return false;
  // Bounded: no more rows than the game has patterns' worth, no key or line longer than the parse would make.
  const entries = Object.entries(r.lines as Record<string, unknown>);
  if (entries.length > 2_000) return false;
  return entries.every(
    ([k, v]) => k.length <= 300 && Array.isArray(v) && v.length <= 500 && v.every((w) => typeof w === 'string' && w.length <= LEADER_DIALOG_LIMITS.textChars)
  );
}

let kept: Promise<LeaderLinesResult> | undefined;
/**
 * The leaders' words for this session: an ask while a read is in flight joins it; a found answer is kept; a not-found
 * one (or a read terminated for time) is not, so the next ask starts a fresh read.
 */
export function leaderLinesOnce(read: () => Promise<LeaderLinesResult>): Promise<LeaderLinesResult> {
  if (kept) return kept;
  const p = read();
  kept = p;
  void p.then((r) => {
    if (!r.found && kept === p) kept = undefined;
  });
  return p;
}
