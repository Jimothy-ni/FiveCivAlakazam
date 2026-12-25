/**
 * App-level settings (a small JSON file in Electron's userData folder): the
 * folders chosen for exports, zips and new projects, light or dark, and the recently opened projects. Electron-
 * free (the file path is passed in) so it can be unit-tested with a temp dir.
 *
 * Reading tolerates a missing file silently, and a damaged one with a logged
 * warning, taking from it what can still be read; writing is atomic (temp file,
 * then rename) and a failure is logged and reported, never thrown into an export
 * or an open. A write keeps what it does not change: a damaged file is kept aside
 * before it is replaced, one that cannot be read is not replaced at all, and what
 * another version of 5CAM put in it is written back as it was read.
 */

import { randomBytes } from 'node:crypto';
import { existsSync, mkdirSync, readdirSync, readFileSync, realpathSync, renameSync, rmSync, statSync } from 'node:fs';
import { basename, dirname, join } from 'node:path';
import { writeDurablySync } from '../core/durableWrite';
import { readText } from '../core/fileText';
import { isShortHold } from '../core/renameWithRetry';
import { sameFolder } from './folderNames';

interface RecentProject {
  /** The project folder. */
  dir: string;
  /** The mod's name when it was last opened or saved. */
  name: string;
}

/** Which project folder a mod folder, or a zip to share, was last exported from. */
interface ExportedFrom {
  modDir: string;
  projectDir: string;
}

interface Settings {
  lastExportDir?: string;
  /** The folder new projects are made in, once one was chosen. */
  projectsDir?: string | undefined;
  /** The folder the zip to share goes in, once one was chosen; without it, beside the mod in the project's build folder. */
  zipDir?: string | undefined;
  recentProjects?: RecentProject[];
  /** Newest first. */
  exports?: ExportedFrom[];
  /** Light or dark, once one was chosen; without it, as the computer is set. */
  theme?: 'light' | 'dark' | undefined;
  /** The folder a file was last picked from, by what the picker asks for. */
  importDirs?: Partial<Record<ImportKind, string>>;
}

/** How many mod folders and zips are remembered with the project they came from. */
export const EXPORTS_LIMIT = 200;

/** The settings that are one folder each. */
const FOLDERS = ['lastExportDir', 'projectsDir', 'zipDir'] as const;

/** What a file picker asks for: a picture, or another mod's description file. */
type ImportKind = 'picture' | 'modinfo';

/** How many recent projects the Welcome page lists. */
export const RECENT_LIMIT = 8;

type Log = (message: string) => void;

/**
 * Keep only well-formed values from whatever the file held. What a list's entry or the import folders hold besides is
 * another version's, and stays with them.
 */
function sanitize(raw: unknown): Settings {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return {};
  const r = raw as Record<string, unknown>;
  const out: Settings = {};
  for (const key of FOLDERS) {
    const dir = r[key];
    if (typeof dir === 'string' && dir) out[key] = dir;
  }
  if (r.theme === 'light' || r.theme === 'dark') out.theme = r.theme;
  if (Array.isArray(r.recentProjects)) {
    out.recentProjects = r.recentProjects
      .filter((p): p is RecentProject => !!p && typeof p === 'object' && typeof (p as RecentProject).dir === 'string' && !!(p as RecentProject).dir)
      .map((p) => ({ ...p, name: typeof p.name === 'string' ? p.name : '' }));
  }
  if (Array.isArray(r.exports)) {
    out.exports = r.exports
      .filter((e): e is ExportedFrom => !!e && typeof e === 'object' && typeof (e as ExportedFrom).modDir === 'string' && typeof (e as ExportedFrom).projectDir === 'string')
      .slice(0, EXPORTS_LIMIT);
  }
  if (r.importDirs && typeof r.importDirs === 'object') {
    const kept = Object.entries(r.importDirs).filter(([, dir]) => typeof dir === 'string' && dir);
    if (kept.length > 0) out.importDirs = Object.fromEntries(kept) as Partial<Record<ImportKind, string>>;
  }
  return out;
}

/** How much of a damaged settings file is looked through, in characters. */
const SALVAGED = 1_000_000;
/** A scratch file of a write this old is one a crash or a power cut left behind. */
const SCRATCH_AGE_MS = 60 * 60 * 1000;

/** The one copy of a damaged settings file, beside it: a later one takes its place. */
const DAMAGED_SUFFIX = '.damaged';

/**
 * The settings still whole in a damaged file (one cut short, or with a piece overwritten): the chosen folders, and each
 * project of the recent list written out in full. Every name and folder is a whole quoted text, so none is half a path.
 */
function salvage(text: string): Settings {
  // The settings are a few KB; what a damaged file holds past this is not theirs, and matching a text of many MB that is
  // never closed would run out of stack.
  text = text.slice(0, SALVAGED);
  const quoted = String.raw`"(?:[^"\\\x00-\x1f]|\\.)*"`;
  const words = (raw: string | undefined): string | undefined => {
    try {
      return raw === undefined ? undefined : (JSON.parse(raw) as string);
    } catch {
      return undefined;
    }
  };
  const folders = Object.fromEntries(FOLDERS.map((key) => [key, words(new RegExp(String.raw`"${key}"\s*:\s*(${quoted})`).exec(text)?.[1])]));
  const theme = /"theme"\s*:\s*"(light|dark)"/.exec(text)?.[1];
  const recentProjects = [...text.matchAll(new RegExp(String.raw`"dir"\s*:\s*(${quoted})(?:\s*,\s*"name"\s*:\s*(${quoted}))?`, 'g'))].map((m) => ({ dir: words(m[1]), name: words(m[2]) }));
  return sanitize({ ...folders, theme, ...(recentProjects.length ? { recentProjects } : {}) });
}

/** The settings as the file holds them, and what a write must know first. */
interface Stored {
  settings: Settings;
  /** Everything the file holds, as it was read: a write changes what it means to and leaves the rest. */
  raw: object;
  /** `damaged`: not the settings as they were written, so kept aside before a write; `unreadable`: nothing is known of what it holds. */
  state: 'whole' | 'damaged' | 'unreadable';
}

/**
 * renameWithRetry.ts's rename, waiting in place: the settings are read and written in one go, so no other change can
 * come in between. A virus scanner holds a file on Windows for a moment only, and the wait is at most a tenth of a second.
 */
function renameHeldSync(from: string, to: string): void {
  for (let attempt = 0; ; attempt++) {
    try {
      renameSync(from, to);
      return;
    } catch (err) {
      if (attempt >= 4 || !isShortHold(err)) throw err;
      Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, 10 * (attempt + 1));
    }
  }
}

export class SettingsStore {
  private cleared = false;

  constructor(
    private readonly file: string,
    private readonly log: Log = (m) => console.warn(`[fivecam] ${m}`)
  ) {}

  read(): Settings {
    return this.load().settings;
  }

  private load(): Stored {
    let text: string;
    let doubt: string | undefined;
    try {
      // A pipe or a device would hold the app up for ever.
      if (!statSync(this.file).isFile()) throw Object.assign(new Error('The settings file is not an ordinary file.'), { code: 'NOT_A_FILE' });
      ({ text, doubt } = readText(readFileSync(this.file)));
    } catch (err) {
      const code = (err as NodeJS.ErrnoException)?.code;
      if (code === 'ENOENT') return { settings: {}, raw: {}, state: 'whole' };
      this.log(`settings could not be read (${code ?? 'error'})`);
      return { settings: {}, raw: {}, state: 'unreadable' };
    }
    try {
      const raw: unknown = JSON.parse(text);
      if (raw && typeof raw === 'object' && !Array.isArray(raw)) {
        // Letters that are not certain (saved by hand in an old encoding): a folder's name may be wrong, so the file as it was is kept.
        if (doubt) this.log('settings file is not saved as UTF-8; some letters may be wrong');
        return { settings: sanitize(raw), raw, state: doubt ? 'damaged' : 'whole' };
      }
    } catch {
      // Not JSON: damaged, as JSON that holds no settings is.
    }
    this.log('settings file is damaged; using what can still be read of it');
    // An empty file has nothing to keep, and must not take the place of a kept copy that has.
    const settings = salvage(text);
    return { settings, raw: settings, state: text.trim() ? 'damaged' : 'whole' };
  }

  /** Merge `patch` into the stored settings. Returns false (and logs) when the file could not be written. */
  write(patch: Partial<Settings>): boolean {
    return this.change(() => patch);
  }

  /**
   * Change the stored settings by what `patchOf` makes of them (null: nothing to change). The file is read once: a patch
   * made from one reading and merged into another could drop the recent list when only the first of them failed.
   */
  private change(patchOf: (stored: Settings) => Partial<Settings> | null): boolean {
    const { settings, raw, state } = this.load();
    // Another program may hold it for a moment, or its permissions were changed: what it holds is still the user's.
    if (state === 'unreadable') return false;
    const patch = patchOf(settings);
    if (!patch) return true;
    const next = { ...raw, ...patch };
    // Where the file is a link (settings kept in a synced folder), what it leads to is written, and the link stays.
    let target = this.file;
    // Settings only their owner may read stay so.
    let mode: number | undefined;
    try {
      target = realpathSync(this.file);
      mode = (statSync(target).mode & 0o777) | 0o600;
    } catch {
      // None yet.
    }
    if (state === 'damaged') {
      try {
        writeDurablySync(this.file + DAMAGED_SUFFIX, readFileSync(this.file), mode);
      } catch (err) {
        this.log(`the damaged settings file could not be kept aside, so it was not replaced (${(err as NodeJS.ErrnoException)?.code ?? 'error'})`);
        return false;
      }
    }
    const tmp = `${target}.${process.pid}-${randomBytes(4).toString('hex')}.tmp`;
    try {
      mkdirSync(dirname(target), { recursive: true });
      // On the disk before it takes the old file's place: a power cut must not leave an empty one there.
      writeDurablySync(tmp, JSON.stringify(next, null, 2), mode);
      renameHeldSync(tmp, target);
      this.clearScratch(target);
      return true;
    } catch (err) {
      try {
        rmSync(tmp, { force: true });
      } catch {
        // The folder itself may be missing or a file (ENOTDIR); there is no temp file to remove.
      }
      this.log(`settings could not be written (${(err as NodeJS.ErrnoException)?.code ?? 'error'})`);
      return false;
    }
  }

  /** Once a run: scratch files of writes that were cut off. They hold only the settings, which are whole in the file itself. */
  private clearScratch(target: string): void {
    if (this.cleared) return;
    this.cleared = true;
    try {
      const own = basename(target);
      for (const name of readdirSync(dirname(target))) {
        if (!name.startsWith(`${own}.`) || !/^\.\d+-[0-9a-f]{8}\.tmp$/.test(name.slice(own.length))) continue;
        const path = join(dirname(target), name);
        if (Date.now() - statSync(path).mtimeMs > SCRATCH_AGE_MS) rmSync(path, { force: true });
      }
    } catch {
      // Left for another run.
    }
  }

  getLastExportDir(): string | undefined {
    return this.read().lastExportDir;
  }

  setLastExportDir(dir: string): boolean {
    return this.write({ lastExportDir: dir });
  }

  projectsDir(): string | undefined {
    return this.read().projectsDir;
  }

  /** Undefined: none chosen again. */
  setProjectsDir(dir: string | undefined): boolean {
    return this.write({ projectsDir: dir });
  }

  zipDir(): string | undefined {
    return this.read().zipDir;
  }

  /** Undefined: beside the mod again, in the project's build folder. */
  setZipDir(dir: string | undefined): boolean {
    return this.write({ zipDir: dir });
  }

  /** How the app is to look, in Electron's words. */
  theme(): 'light' | 'dark' | 'system' {
    return this.read().theme ?? 'system';
  }

  setTheme(theme: 'light' | 'dark' | 'system'): boolean {
    return this.write({ theme: theme === 'system' ? undefined : theme });
  }

  /** The project folder `modDir` was last exported from, when this app wrote it and remembers. */
  exportedFrom(modDir: string): string | undefined {
    return this.read().exports?.find((e) => sameFolder(e.modDir, modDir))?.projectDir;
  }

  recordExport(modDir: string, projectDir: string): void {
    this.change(({ exports = [] }) => {
      const was = exports.find((e) => sameFolder(e.modDir, modDir));
      if (was && sameFolder(was.projectDir, projectDir)) return null;
      return { exports: [{ modDir, projectDir }, ...exports.filter((e) => e !== was)].slice(0, EXPORTS_LIMIT) };
    });
  }

  /** Where the last file of this kind was picked, while that folder is still there. */
  importDir(kind: ImportKind): string | undefined {
    const dir = this.read().importDirs?.[kind];
    return dir && existsSync(dir) ? dir : undefined;
  }

  /** Remember the folder of a file just picked. */
  setImportDir(kind: ImportKind, dir: string): void {
    this.change(({ importDirs }) => (importDirs?.[kind] === dir ? null : { importDirs: { ...importDirs, [kind]: dir } }));
  }

  recentProjects(): RecentProject[] {
    // A version that keeps more of them has the rest again.
    return this.read().recentProjects?.slice(0, RECENT_LIMIT) ?? [];
  }

  /** Put a project at the top of the recent list (once), with its current name. */
  addRecent(dir: string, name: string): void {
    this.change(({ recentProjects = [] }) => {
      const was = recentProjects.find((p) => sameFolder(p.dir, dir));
      return { recentProjects: [{ ...was, dir, name }, ...recentProjects.filter((p) => p !== was && !sameFolder(p.dir, dir))].slice(0, Math.max(RECENT_LIMIT, recentProjects.length)) };
    });
  }

  /** Update a listed project's name (after a save); does nothing for an unlisted folder or an unchanged name. */
  renameRecent(dir: string, name: string): void {
    this.change(({ recentProjects = [] }) => {
      const hit = recentProjects.find((p) => sameFolder(p.dir, dir));
      return hit && hit.name !== name ? { recentProjects: recentProjects.map((p) => (p === hit ? { ...p, name } : p)) } : null;
    });
  }

  removeRecent(dir: string): void {
    this.change(({ recentProjects = [] }) => {
      const rest = recentProjects.filter((p) => !sameFolder(p.dir, dir));
      return rest.length !== recentProjects.length ? { recentProjects: rest } : null;
    });
  }

  isRecent(dir: string): boolean {
    return this.recentProjects().some((p) => sameFolder(p.dir, dir));
  }
}
