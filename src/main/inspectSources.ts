/** Optional static evidence for the Welcome report. Never resolve an include from disk. */
import { lstat, realpath } from 'node:fs/promises';
import { dirname, join } from 'node:path';
import { readText } from '../core/fileText';
import type { InspectedFile, ModinfoInspection } from '../core/inspect';
import { splitRelativePath } from '../core/vendor/modules/safe-path';
import { readBoundedFile, readBoundedPrefix } from './boundedRead';
import { withFolderCase } from './folderNames';

/** The largest `.modinfo` read: a manifest listing thousands of files stays well under it. */
const MODINFO_LIMIT = 8 * 1024 * 1024;

/**
 * The text of a `.modinfo` the user picked, read like any file of a folder they may not control
 * (boundedRead.ts: a regular file, no link followed, no FIFO waited on, the same file opened as checked, at most
 * MODINFO_LIMIT bytes).
 */
export async function readModinfoText(path: string): Promise<string> {
  const bytes = await readBoundedFile(path, MODINFO_LIMIT);
  if (!bytes) throw new Error('This mod description file could not be read: it is missing, not an ordinary file, or larger than 8 MB.');
  return readText(bytes).text;
}

/** The start of a file of the mod, under `root`: every folder on the way a real folder (no link), the file read by boundedRead.ts. */
export async function readPrefix(root: string, path: string, limit: number): Promise<Buffer> {
  const parts = splitRelativePath(path);
  if (parts.length > 32) throw new Error('Too deep');
  let current = root;
  for (const [i, part] of parts.entries()) {
    current = join(current, part);
    if (i < parts.length - 1 && !(await lstat(current)).isDirectory()) throw new Error('Not a regular path');
  }
  const bytes = await readBoundedPrefix(current, limit);
  if (!bytes) throw new Error('Not a regular file');
  return bytes;
}

/** Past this many warnings in a report, no more misspelled names are added. */
const SOURCE_WARNINGS = 300;

function luaName(path: string): string {
  return path.split(/[/\\]/).at(-1)!.replace(/\.lua$/i, '').toLowerCase();
}

/** Where an XML file's first tag starts: past the spaces, comments and declarations before it, each passed over once. */
function afterProlog(xml: string): number {
  let at = 0;
  for (;;) {
    while (/\s/.test(xml[at] ?? '')) at++;
    const [start, end] = xml.startsWith('<!--', at) ? ['<!--', '-->'] : ['<?', '?>'];
    const close = xml.startsWith(start, at) ? xml.indexOf(end, at + start.length) : -1;
    if (close < 0) return at;
    at = close + end.length;
  }
}

/** Record literal registrations, never infer that a callback runs or pays a reward. */
function inspectCallbacks(file: InspectedFile, source: string, report: ModinfoInspection): void {
  const definitions = new Set<string>();
  const bySuffix = new Map<string, string>();
  for (const match of source.matchAll(/^[ \t]*(?:local\s+)?function\s+(\w+)\s*\(/gm)) {
    const name = match[1]!;
    definitions.add(name);
    const suffix = /^([^_]+)(_\w{5,})$/.exec(name)?.[2];
    if (suffix) bySuffix.set(suffix, name);
  }
  const hooks = new Set<string>();
  const calls = /^[ \t]*((?:GameEvents|Events|LuaEvents)\.\w+)\.Add\s*\(\s*(\w+)/gm;
  for (const match of source.matchAll(calls)) {
    const callback = match[2]!;
    hooks.add(match[1]!);
    if (definitions.has(callback)) continue;
    // A few such names tell the reader enough.
    if (report.warnings.length >= SOURCE_WARNINGS) continue;
    const similar = bySuffix.get(/^([^_]+)(_\w{5,})$/.exec(callback)?.[2] ?? '');
    if (similar) {
      report.warnings.push(`“${file.path}” asks the game to run ${callback}, but its own script is called ${similar}. If one of the two names is a typing mistake, that part of the mod does not work.`);
      definitions.add(callback);
    }
  }
  if (hooks.size) file.roles.push(`Waits for things that happen in the game: ${[...hooks].join(', ')}`);
  if (/:GetNumGreatWorks\s*\(\s*\)/.test(source)) {
    file.roles.push('Counts every Great Work, not one kind (GetNumGreatWorks)');
  }
}

export async function inspectSources(manifest: string, report: ModinfoInspection): Promise<void> {
  const root = await realpath(dirname(manifest));
  const includes = new Map<string, Set<string>>();
  let remaining = 8 * 1024 * 1024;
  let attempts = 256;
  let skipped = 0;
  let cut = 0;
  const listings = new Map<string, Map<string, string[]>>();
  for (const file of report.files) {
    if (file.kind !== 'lua' && !(file.updatesDatabase && (file.kind === 'xml' || file.kind === 'sql'))) continue;
    if (remaining <= 0 || attempts-- <= 0) {
      skipped++;
      continue;
    }
    let source: string;
    try {
      const limit = Math.min(remaining, 64 * 1024);
      const bytes = await readPrefix(root, await withFolderCase(root, file.path, listings), limit + 1);
      remaining -= bytes.length;
      if (bytes.length > limit) cut++;
      source = readText(bytes.subarray(0, limit)).text;
    } catch {
      skipped++;
      continue;
    }
    if (file.kind === 'xml') {
      const tag = /<([\w:.-]+)\b/y;
      tag.lastIndex = afterProlog(source);
      const rootTag = tag.exec(source)?.[1];
      if (rootTag) file.roles.push(`Starts with <${rootTag}>`);
      if (rootTag && rootTag !== 'GameData') {
        report.warnings.push(`“${file.path}” is meant to change the game’s data, but it looks like another kind of file: it starts with <${rootTag}>, not <GameData>. The game may take nothing from it.`);
      }
    }
    if (file.kind === 'lua') {
      inspectCallbacks(file, source, report);
      // A literal include is a lead, even if it sits inside a conditional or a long comment.
      for (const match of source.matchAll(/^[ \t]*include\s*\(?\s*["']([^"'\r\n]+)["']/gmi)) {
        const name = luaName(match[1]!);
        if (!includes.has(name)) includes.set(name, new Set());
        includes.get(name)!.add(file.path);
      }
    } else {
      if (/\bCivilizations\b/i.test(source) && /\b(?:AI)?Playable\b/i.test(source)) {
        report.warnings.push(`“${file.path}” seems to change which civilizations can be played. If it only stops people from picking one, that civilization has no spies, which the game was not made for. 5CAM offers this as one choice for both people and computer players.`);
      }
      if (/\bTrait_YieldChanges\b/i.test(source)) {
        report.notes.push(`“${file.path}” seems to give a unique ability a yield in every city. The game adds it for each city, not once for the whole empire.`);
      }
    }
  }
  for (const file of report.files) {
    if (file.kind !== 'lua') continue;
    const sources = includes.get(luaName(file.path));
    if (sources) file.roles.push(`Probably used by ${[...sources].slice(0, 3).join(', ')}`);
  }
  if (cut) report.notes.push(`Only the start of ${cut === 1 ? '1 long file was' : `${cut} long files was`} looked at (the first 64 KB), so what is said about ${cut === 1 ? 'it' : 'them'} may be incomplete.`);
  if (skipped) report.warnings.push(`5CAM did not look into ${skipped === 1 ? '1 file' : `${skipped} files`}: missing, too big, or not in the mod’s own folder. What this report says about ${skipped === 1 ? 'it comes' : 'them comes'} from the mod’s description file only.`);
}
