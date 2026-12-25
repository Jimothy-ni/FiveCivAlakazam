/**
 * What the tools that read an installed Civilization V share: where its Assets folder is, its XML files, and the order
 * the game loads them in. Read-only on the game folder.
 */

import { existsSync, readFileSync, readdirSync, statSync } from 'node:fs';
import { join, relative } from 'node:path';

/** The Assets folder: $CIV5_ASSETS, else the Civ V folder of a Steam library (libraryfolders.vdf); undefined for none. */
export function installedAssets() {
  if (process.env.CIV5_ASSETS) return process.env.CIV5_ASSETS;
  const home = process.env.HOME ?? process.env.USERPROFILE ?? '';
  for (const steam of [join(home, '.local/share/Steam'), join(home, '.steam/steam'), 'C:/Program Files (x86)/Steam']) {
    const vdf = join(steam, 'steamapps', 'libraryfolders.vdf');
    if (!existsSync(vdf)) continue;
    for (const m of readFileSync(vdf, 'utf8').matchAll(/"path"\s+"([^"]+)"/g)) {
      const candidate = join(m[1].replace(/\\\\/g, '/'), 'steamapps', 'common', "Sid Meier's Civilization V", 'Assets');
      if (existsSync(candidate)) return candidate;
    }
  }
  return undefined;
}

/** Every XML file under a folder. */
export function xmlFiles(dir) {
  return readdirSync(dir).flatMap((name) => {
    const p = join(dir, name);
    return statSync(p).isDirectory() ? xmlFiles(p) : name.toLowerCase().endsWith('.xml') ? [p] : [];
  });
}

/** Whether a file is none of a scenario's (what those define exists only in the scenario). */
export const notScenario = (file) => !/[\\/]Scenarios?[\\/]/i.test(file);

/** A file's path from the Assets folder, with forward slashes. */
export const gamePath = (assets, file) => relative(assets, file).replace(/\\/g, '/');

/** Load order, the later one winning: the base game and the small packs (priority 0), Gods and Kings (100), Brave New World (200). */
export const loadRank = (path) => (path.startsWith('DLC/Expansion2/') ? 2 : path.startsWith('DLC/Expansion/') ? 1 : 0);
