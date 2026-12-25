/**
 * Every copy of the project file in the project's folder, whatever it is called: 5CAM's own (the backup, the kept
 * older, damaged and changed versions) and any the person made themselves. A picture one of them names must survive the
 * clean-up of unused files (projectFiles.ts `removeUnreferencedAssets`), and one that cannot be read may name any
 * picture, so it stops the clean-up. Electron-free; reads only.
 */

import { lstat, open, readdir, stat } from 'node:fs/promises';
import { join, relative } from 'node:path';
import { readText } from '../core/fileText';
import type { ModProject } from '../core/types';
import { readRegularFile } from './regularFile';

/** Files of the folder looked at, at most: past that what is there is not known, and nothing is cleared away. */
const FILES = 5_000;
/** The largest copy read: a project of a thousand units and a thousand buildings is under a tenth of it. */
const COPY_LIMIT = 64 * 1024 * 1024;
/** Enough of a file to tell what it starts with. */
const HEAD = 1024;

/** What a file of the folder is to the clean-up: no copy, a copy, or perhaps a copy that cannot be read. */
type Copy = null | 'unread' | ModProject;

interface FolderCopies {
  copies: ModProject[];
  /** Files that may be copies but cannot be read, by their path in the folder. */
  unread: string[];
  /** False when a part of the folder, or a file in it, could not be looked at. */
  whole: boolean;
}

/**
 * A file changed this lately may be changed again under the same time: FAT and some network folders count in steps of
 * two seconds. What it held is not remembered.
 */
const SETTLED_MS = 3_000;

/** What each file was when it was last looked at, with the size and times it had, so a save does not read them all again. */
const seen = new Map<string, { mark: string; copy: Copy }>();

/** A name that says project file, for a file whose text no longer does. */
const NAMED_AS_COPY = /5cam.*json|project.*5cam/i;
/** Words only a project file has, for one cut short or changed so that it is no JSON any more. */
const PROJECT_WORDS = /"(?:formatVersion|components|assets)"\s*:/;

async function readCopy(path: string, name: string, size: number): Promise<Copy> {
  const named = NAMED_AS_COPY.test(name);
  if (!named) {
    const handle = await open(path, 'r');
    try {
      const head = Buffer.alloc(HEAD);
      const { bytesRead } = await handle.read(head, 0, HEAD, 0);
      // An even length, so a UTF-16 head does not end in half a letter.
      if (!readText(head.subarray(0, bytesRead - (bytesRead % 2))).text.trimStart().startsWith('{')) return null;
    } finally {
      await handle.close();
    }
  }
  if (size > COPY_LIMIT) return 'unread';
  const { text } = readText(await readRegularFile(path));
  let value: unknown;
  try {
    value = JSON.parse(text);
  } catch {
    return named || PROJECT_WORDS.test(text) ? 'unread' : null;
  }
  const project = value as ModProject | null;
  if (Array.isArray(project?.assets) && Array.isArray(project.components)) return project;
  return named ? 'unread' : null;
}

/** Every copy in the project's folder and the folders in it but the project file itself; `skip` names files that are no copies (assets 5CAM wrote). */
export async function copiesInFolder(projectDir: string, projectFile: string, skip: (path: string) => boolean): Promise<FolderCopies> {
  const found: FolderCopies = { copies: [], unread: [], whole: true };
  let left = FILES;
  const walk = async (dir: string): Promise<void> => {
    for (const entry of await readdir(dir, { withFileTypes: true })) {
      const path = join(dir, entry.name);
      const inFolder = relative(projectDir, path);
      // A version control's own store holds nothing a person opens, in thousands of files.
      if (entry.isDirectory()) {
        // In the place of one of 5CAM's own copies, a folder is no copy anybody can read.
        if (inFolder.startsWith(`${projectFile}.`)) found.unread.push(inFolder);
        if (entry.name !== '.git') await walk(path);
        continue;
      }
      if (inFolder === projectFile || skip(inFolder)) continue;
      if (left-- <= 0) throw new Error('The project’s folder holds too many files to look through.');
      let copy: Copy;
      try {
        const info = await stat(path);
        // A link to a folder, a pipe or a device.
        if (!info.isFile()) continue;
        const mark = `${info.size}:${info.mtimeMs}:${info.ctimeMs}:${info.ino}`;
        const settled = Date.now() - Math.max(info.mtimeMs, info.ctimeMs) > SETTLED_MS;
        const before = seen.get(path);
        copy = before?.mark === mark ? before.copy : await readCopy(path, entry.name, info.size);
        if (settled) seen.set(path, { mark, copy });
        else seen.delete(path);
      } catch {
        // Gone since it was listed, or a link to nothing: no copy. One that is there but cannot be read may be one.
        if (!(await lstat(path).then((i) => i.isFile(), () => false))) continue;
        // Named only when its name says it is a copy: a document another program has open is no reason to alarm anyone.
        if (NAMED_AS_COPY.test(entry.name)) copy = 'unread';
        else {
          found.whole = false;
          continue;
        }
      }
      if (copy === 'unread') found.unread.push(inFolder);
      else if (copy) found.copies.push(copy);
    }
  };
  try {
    await walk(projectDir);
  } catch {
    found.whole = false;
  }
  // A folder of another project is not remembered for ever.
  if (seen.size > 2 * FILES) seen.clear();
  return found;
}
