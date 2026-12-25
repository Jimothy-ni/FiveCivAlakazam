/**
 * Read another mod's database files to learn the settings it adds (core/otherMods.ts): the SQL and XML its
 * `.modinfo` runs as UpdateDatabase, each read like any file of a folder the user may not control (inspectSources.ts
 * `readPrefix`: under the mod's folder, no link followed, bounded). A file that cannot be read whole is listed as
 * unread, never guessed. Read-only.
 */

import { dirname } from 'node:path';
import { realpath } from 'node:fs/promises';
import { readText } from '../core/fileText';
import { inspectModinfo } from '../core/inspect';
import { databaseFilesOf, learnOtherMod, otherModName, ownSpelling } from '../core/otherMods';
import type { LearnedMod } from '../preload/api';
import { withFolderCase } from './folderNames';
import { readModinfoText, readPrefix } from './inspectSources';

/** The largest database file read: many times what a mod's is. */
export const OTHER_MOD_FILE_LIMIT = 16 * 1024 * 1024;
/** The most read from one mod in all. */
export const OTHER_MOD_TOTAL_LIMIT = 96 * 1024 * 1024;

/** What the mod whose `.modinfo` is at `file` adds to the game's database; its id as this app writes ids (null when it has none). */
export async function learnModAt(file: string, read: typeof readPrefix = readPrefix): Promise<LearnedMod> {
  const inspection = inspectModinfo(await readModinfoText(file));
  const root = await realpath(dirname(file));
  let remaining = OTHER_MOD_TOTAL_LIMIT;
  const files: { path: string; text: string | null }[] = [];
  const listings = new Map<string, Map<string, string[]>>();
  for (const path of databaseFilesOf(inspection.actions)) {
    let text: string | null = null;
    if (remaining > 0) {
      try {
        const limit = Math.min(OTHER_MOD_FILE_LIMIT, remaining);
        const bytes = await read(root, await withFolderCase(root, path, listings), limit + 1);
        // Every byte read counts against the total, a file too large to use as well: several of those
        // must not read past the stated budget.
        remaining -= bytes.length;
        // Cut short: what it adds past the limit is not known, so the file counts as unread.
        if (bytes.length <= limit) text = readText(bytes).text;
      } catch {
        text = null;
      }
    }
    files.push({ path, text });
  }
  // Its id as its own .modinfo spells it (case kept: game test G516 asks whether the game matches ids in any case).
  const id = inspection.id ? ownSpelling(inspection.id) || null : null;
  const names = (mods: { id: string; title?: string }[]) => mods.map((d) => ((d.title ?? '').trim() ? otherModName({ title: d.title ?? '' }) : d.id)).filter(Boolean);
  return { file, id, name: inspection.name, learned: learnOtherMod(inspection.version, files), buildsOn: names(inspection.modDependencies), loadsAfter: names(inspection.modReferences) };
}
