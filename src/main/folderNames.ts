/** Folder names on disks that tell letter case apart and disks that do not. Electron-free. */

import { lstat, readdir } from 'node:fs/promises';
import { join, resolve } from 'node:path';
import { splitRelativePath } from '../core/vendor/modules/safe-path';

/** Whether two paths name one folder: Windows ignores letter case. */
export function sameFolder(a: string, b: string): boolean {
  const x = resolve(a);
  const y = resolve(b);
  return process.platform === 'win32' ? x.toLowerCase() === y.toLowerCase() : x === y;
}

/**
 * A path of the mod's as its folder spells it: mods are written on Windows, whose names ignore case, so a `.modinfo`
 * naming `sql/Foo.SQL` means `SQL/foo.sql` on a case-sensitive disk. Each step found as written,
 * else the one entry of its folder matching it in any case; else left as written (the read then fails and the file counts
 * as unread). Only names are looked up here: the read itself checks for links and stays under the mod's folder.
 * `listings` keeps each folder's names, for reading many paths of one mod.
 */
export async function withFolderCase(root: string, path: string, listings = new Map<string, Map<string, string[]>>()): Promise<string> {
  const parts = splitRelativePath(path);
  const out: string[] = [];
  let folder = root;
  for (const part of parts) {
    let name = part;
    try {
      await lstat(join(folder, part));
    } catch {
      let names = listings.get(folder);
      if (!names) {
        names = new Map();
        for (const n of await readdir(folder).catch(() => [] as string[])) names.set(n.toLowerCase(), [...(names.get(n.toLowerCase()) ?? []), n]);
        listings.set(folder, names);
      }
      const matches = names.get(part.toLowerCase());
      if (matches?.length === 1) name = matches[0]!;
    }
    out.push(name);
    folder = join(folder, name);
  }
  return out.join('/');
}
