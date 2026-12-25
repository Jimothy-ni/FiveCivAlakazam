/**
 * Where Civilization V keeps its user MODS folder, across platforms and the
 * various Linux ways of running it (the native Aspyr port and Proton/Steam Play
 * prefixes). The path-building is a pure function of platform + home dir + env,
 * so it can be unit-tested without a filesystem; {@link detectCiv5ModsFolders}
 * is the thin Node wrapper that keeps the ones that actually exist.
 */

import { stat } from 'node:fs/promises';
import { readBoundedFile } from './boundedRead';
import { homedir } from 'node:os';
import { isAbsolute, join } from 'node:path';

export const GAME = "Sid Meier's Civilization 5";
/** Civilization V's Steam application id (for Proton compatdata prefixes). */
const STEAM_APP_ID = '8930';

interface PlatformInfo {
  platform: NodeJS.Platform;
  home: string;
  env: NodeJS.ProcessEnv;
  /**
   * The user's real Documents folder (Electron's `app.getPath('documents')`),
   * which Windows lets the user move to another drive. Tried first.
   */
  documents?: string;
  /** Extra Steam library folders (from libraryfolders.vdf), where Proton keeps a game's prefix. */
  steamLibraries?: string[];
}

/** The Steam roots a Linux machine may have: native, the older symlink, and Flatpak. */
export function linuxSteamRoots(home: string): string[] {
  return [
    join(home, '.steam', 'steam'),
    join(home, '.local', 'share', 'Steam'),
    join(home, '.var', 'app', 'com.valvesoftware.Steam', '.local', 'share', 'Steam'), // Flatpak Steam
  ];
}

/**
 * `vdf` with its `//` line comments removed: a library commented out (an old drive still on disk) is not a library. A
 * `//` inside a quoted value is part of the value (`"//server/share"`); quotes are tracked with Steam's escapes (`\\"`
 * inside a value does not end it).
 */
function withoutVdfComments(vdf: string): string {
  let out = '';
  let quoted = false;
  for (let i = 0; i < vdf.length; i++) {
    const ch = vdf[i]!;
    if (quoted) {
      out += ch;
      if (ch === '\\' && i + 1 < vdf.length) out += vdf[++i];
      else if (ch === '"') quoted = false;
    } else if (ch === '/' && vdf[i + 1] === '/') {
      while (i < vdf.length && vdf[i] !== '\n') i++;
      if (i < vdf.length) out += '\n';
    } else {
      if (ch === '"') quoted = true;
      out += ch;
    }
  }
  return out;
}

/**
 * The library folders listed in a Steam `libraryfolders.vdf`. The current format names each with a `"path"` key inside
 * a numbered block; the old one (`"1" "D:\\SteamLibrary"`) is read only when the file has no `"path"` key at all, since
 * in the current format the same `"<number>" "<value>"` shape is each app's id and size, so
 * each app would be taken for a library. Only absolute paths are kept: on Windows a drive (`D:\`) or a share (`\\server\share`), elsewhere
 * a path from `/`. Unescapes `\\\\` and `\\"`, as Steam writes them.
 */
export function parseLibraryFolders(vdf: string, platform: NodeJS.Platform = process.platform): string[] {
  vdf = withoutVdfComments(vdf);
  // Steam escapes a backslash and a quote inside a value: \\ and \".
  const unescape = (s: string) => s.replace(/\\(["\\])/g, '$1');
  const paths = [...vdf.matchAll(/"path"\s+"((?:[^"\\]|\\.)*)"/gi)].map((m) => unescape(m[1]!));
  const found = paths.length ? paths : [...vdf.matchAll(/^[ \t]*"\d+"\s+"((?:[^"\\]|\\.)*)"[ \t\r]*$/gm)].map((m) => unescape(m[1]!));
  const absolute = (p: string) => (platform === 'win32' ? /^[A-Za-z]:[\\/]/.test(p) || /^\\\\[^\\]+\\[^\\]+/.test(p) : isAbsolute(p));
  return [...new Set(found.filter((p) => p && p.length < 4096 && absolute(p)))];
}

/**
 * Candidate MODS folder paths for the platform, most-likely first. Pure: builds
 * strings only, checks nothing on disk.
 */
export function civ5ModsCandidates({ platform, home, env, documents, steamLibraries = [] }: PlatformInfo): string[] {
  const out: string[] = [];

  if (platform === 'win32') {
    // A moved Documents library (another drive, a redirected folder) first.
    if (documents) out.push(join(documents, 'My Games', GAME, 'MODS'));
    const profile = env.USERPROFILE || home;
    out.push(join(profile, 'Documents', 'My Games', GAME, 'MODS'));
    // OneDrive often redirects the Documents library.
    out.push(join(profile, 'OneDrive', 'Documents', 'My Games', GAME, 'MODS'));
  } else {
    // Linux: the native Aspyr port stores under the XDG data dir…
    const dataHome = env.XDG_DATA_HOME || join(home, '.local', 'share');
    out.push(join(dataHome, 'Aspyr', GAME, 'MODS'));
    // …and Proton/Steam Play keeps a Windows-shaped tree inside the game's
    // compatdata prefix, under whichever Steam root or library holds the game.
    for (const root of [...linuxSteamRoots(home), ...steamLibraries]) {
      out.push(join(root, 'steamapps', 'compatdata', STEAM_APP_ID, 'pfx', 'drive_c', 'users', 'steamuser', 'Documents', 'My Games', GAME, 'MODS'));
    }
  }

  return [...new Set(out)]; // de-dupe, keep order
}

/** Largest libraryfolders.vdf read (a real one is a few KB). */
const VDF_LIMIT = 256_000;

/**
 * Every Steam library named in the libraryfolders.vdf files under these Steam roots, each file read the bounded way
 * (./boundedRead.ts: a FIFO or device in its place is skipped, never waited on).
 */
export async function readSteamLibraries(roots: readonly string[], platform: NodeJS.Platform = process.platform): Promise<string[]> {
  const out: string[] = [];
  for (const root of roots) {
    for (const vdf of [join(root, 'steamapps', 'libraryfolders.vdf'), join(root, 'config', 'libraryfolders.vdf')]) {
      const text = await readBoundedFile(vdf, VDF_LIMIT);
      if (text) out.push(...parseLibraryFolders(text.toString('utf8'), platform));
    }
  }
  return [...new Set(out)];
}

/**
 * The candidate MODS folders that actually exist on this machine, most-likely
 * first. `documents` is Electron's Documents path, when the caller has it.
 */
export async function detectCiv5ModsFolders(documents?: string): Promise<string[]> {
  const home = homedir();
  const info: PlatformInfo = { platform: process.platform, home, env: process.env };
  if (documents) info.documents = documents;
  if (process.platform === 'linux') info.steamLibraries = await readSteamLibraries(linuxSteamRoots(home));
  const out: string[] = [];
  for (const p of civ5ModsCandidates(info)) {
    try {
      if ((await stat(p)).isDirectory()) out.push(p);
    } catch {
      // Not here.
    }
  }
  return out;
}
