/**
 * Other versions of a mod in the folder it was exported to. Each version has a folder of its own ("My Mod (v 1)"), so
 * raising the version leaves the older export beside the new one, with the same id, and the game lists both. Electron-free;
 * read-only, and best effort: a folder that cannot be read is passed over.
 */

import { readdir } from 'node:fs/promises';
import { basename, dirname, join } from 'node:path';
import { modinfoIdentity, normalModId } from '../core/write';
import { readBoundedPrefix } from './boundedRead';

/** The most folders looked into, and the most of a `.modinfo` read: its id is at the top. */
const FOLDERS = 2_000;
const START = 64 * 1024;

/**
 * The names of the other folders beside `modDir` holding a mod of this id. What an export that was cut off left is one
 * too when the export could not clear it (it was changed since, or a program holds it): the game reads it like any other.
 */
export async function otherVersionsBeside(modDir: string, modId: string): Promise<string[]> {
  const base = dirname(modDir);
  const own = basename(modDir).toLowerCase();
  const found: string[] = [];
  const folders = (await readdir(base, { withFileTypes: true }).catch(() => [])).filter((e) => e.isDirectory() && e.name.toLowerCase() !== own);
  for (const { name } of folders.slice(0, FOLDERS)) {
    const infos = (await readdir(join(base, name)).catch(() => [])).filter((n) => n.toLowerCase().endsWith('.modinfo'));
    for (const info of infos.slice(0, 5)) {
      const text = (await readBoundedPrefix(join(base, name, info), START))?.toString('utf8') ?? '';
      if (modinfoIdentity(text).id !== normalModId(modId)) continue;
      found.push(name);
      break;
    }
  }
  return found.sort();
}
