/**
 * The names an export writes on disk, made from the mod's name (browser-safe, so validation and the build use the
 * same ones): the mod folder, the .modinfo, and the scratch names the writer stages beside them (write.ts). A name
 * part longer than a filesystem allows can never be written, whatever folder it goes in, so validation refuses it
 * before export, counting the room the scratch names add.
 */

import { isWindowsReservedName } from './vendor/modules/safe-path';
import { assetIdsOf, type ModProject, type ModProperties } from './types';
import { quotedName } from './format';

/** Characters Windows refuses in a file name, each written as `_`. */
const UNSAFE = /[\\/:*?"<>|]/g;

/** The mod name as a file name stem. */
export function modFileStem(name: string): string {
  return name.replace(UNSAFE, '_');
}

/** The folder a mod is exported into: "My Mod (v 1)". */
export function modFolderName(properties: Pick<ModProperties, 'name' | 'version'>): string {
  return `${modFileStem(properties.name)} (v ${properties.version})`;
}

/** The file a project is saved in, in the project's folder. */
export const PROJECT_FILE = 'project.5cam.json';

/** The longest folder name 5CAM makes of a mod's name: the project's files go deeper, and Windows counts the whole path. */
const PROJECT_FOLDER_LETTERS = 60;
/** What a file name cannot hold or a person cannot see in one: control characters, half a letter, marks that turn the reading order. */
const UNSEEN = /[\p{Cc}\p{Cs}\u2028\u2029\u202a-\u202e\u2066-\u2069]/gu;

/** Letters with nothing to see in them, besides spaces and the marks that only join or turn others: fillers and an empty Braille cell. */
const EMPTY_LETTERS = /[\p{Cc}\p{Cf}\p{Cs}\p{Z}\p{M}\s\u115f\u1160\u2800\u3164\uffa0]/gu;
/** Whether a name has nothing a person could see: it is no name. */
export const seemsBlank = (name: string): boolean => !name.replace(EMPTY_LETTERS, '');

/**
 * The folder a new project called `name` is made in: the mod's name as its export writes it, changed where Windows could
 * not have it (a name it keeps for itself, a dot or space at the end), and never a project file's own name, so a project can be copied to any computer. When
 * `taken` says the name is there already, the first free of "Name 2", "Name 3"… is used: nothing there is touched.
 */
export function projectFolderName(name: string, taken: (folder: string) => boolean = () => false): string {
  const trimmed = (text: string) => text.replace(/[\s.]+$/, '');
  const fit = (text: string, room: number) => trimmed([...text].slice(0, room).join(''));
  // A dot in front would hide the folder.
  let stem = seemsBlank(name) ? '' : trimmed(modFileStem(name.normalize('NFC').replace(UNSEEN, ' ').replace(/[\u200b\u2060\ufeff\u00ad]/g, '').replace(/\s+/g, ' ').trim())).replace(/^\./, '_');
  if (isWindowsReservedName(stem)) stem = stem.replace(/^[^.]+/, '$&_');
  // A folder named as a project's file would look like one.
  if (stem.toLowerCase().startsWith(PROJECT_FILE)) stem = stem.replace('.', '_');
  stem = fit(stem, PROJECT_FOLDER_LETTERS) || 'New mod';
  let folder = stem;
  for (let n = 2; taken(folder); n++) folder = `${fit(stem, PROJECT_FOLDER_LETTERS - ` ${n}`.length)} ${n}`;
  return folder;
}

/** Where a fault in 5CAM itself is reported (README.md). */
export const ISSUES_PAGE = 'https://github.com/Jimothy-ni/FiveCivAlakazam/issues';

/** Starts what a failed export says of things it had moved to the bin (write.ts), so the window shows it in full. */
export const IN_THE_BIN = 'Your own files are in the bin:';

/** In what an export says when a picture or recording of the project is missing (exportBuild.ts): shown in full too. */
export const ASSET_GONE = "is missing from the folder “assets” in the project’s folder";

/**
 * What the user calls a picture, recording or packed file of the project (the name it was imported under, never the
 * name 5CAM gave its copy), and a sentence saying what uses it, starting with a space; empty when nothing does.
 */
export function assetWords(project: ModProject, assetId: string): { name: string; usedBy: string } {
  const packed = project.pack?.files.find((f) => f.sourceAssetId === assetId)?.name;
  const asset = project.assets.find((a) => a.id === assetId);
  const owner = project.components.find((c) => assetIdsOf(c).includes(assetId))?.name;
  return {
    name: packed ?? (asset?.originalName || asset?.fileName || assetId),
    usedBy: owner ? ` It is used by ${quotedName(owner)}.` : packed ? ' It is under Maps and media.' : '',
  };
}

/** The mod's .modinfo file name: "My Mod.modinfo". */
export function modinfoFileName(properties: Pick<ModProperties, 'name'>): string {
  return `${modFileStem(properties.name)}.modinfo`;
}

/**
 * The longest a single name in a path may be, in UTF-8 bytes: 255 on Linux filesystems; Windows allows 255
 * UTF-16 units, which a name within 255 UTF-8 bytes never passes.
 */
export const MAX_NAME_PART_BYTES = 255;

/**
 * What the writer adds to the folder name for its scratch copies, at most: `.zip.5cam-bak-1a2b3c4d` (write.ts
 * `scratchName`). Counted so a name that fits on its own cannot fail while it is being staged.
 */
export const EXPORT_SCRATCH_ROOM = '.zip.5cam-bak-'.length + 8;

export function utf8Bytes(text: string): number {
  return new TextEncoder().encode(text).length;
}

/**
 * The longest name part an export of this mod writes (its folder with the scratch room, its .modinfo), in bytes,
 * and the limit. Over the limit, the export cannot be written anywhere.
 */
export function longestExportNamePart(properties: Pick<ModProperties, 'name' | 'version'>): number {
  return Math.max(utf8Bytes(modFolderName(properties)) + EXPORT_SCRATCH_ROOM, utf8Bytes(modinfoFileName(properties)));
}
