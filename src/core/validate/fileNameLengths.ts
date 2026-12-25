/**
 * Names too long for the files made from them, said at the name box before an export: counted on the paths the export
 * writes, so every kind of item is covered, whatever its files are called.
 *  - A single file or folder name over 255 bytes can be written on no disk: an error.
 *  - A whole path over what Windows programs of the game's age read (260 characters with its end mark) may not be loaded
 *    by the game there: a warning.
 */

import { quotedName } from '../format';
import { MAX_NAME_PART_BYTES, modFileStem, modFolderName, modinfoFileName, utf8Bytes } from '../exportNames';
import { abilityIdentity, fileFragment, leaderIdentity, type NamedItem } from '../ids';
import { isNew, type ModComponent, type ModProject, type ValidationIssue } from '../types';
import { MINTED_FIELD, type OutputFile } from './collisions';

/**
 * Room the mod folder's own location takes on a typical Windows computer
 * (`C:\Users\<name>\Documents\My Games\Sid Meier's Civilization 5\MODS\`).
 */
const MODS_FOLDER_LENGTH = 85;
/** The longest path: 260 characters, one of them the end mark. */
export const WINDOWS_LONGEST_PATH = 259;

interface NameBox {
  field: string;
  what: string;
  /** The game's name for it is set, so renaming it changes no file. */
  frozen: boolean;
  /** Set to what its name now gives: an export sets it so just before it builds, and one that never worked fixed nothing. */
  asNamed: boolean;
  /** The part of its files' names it gives. */
  fragment: string;
}

function nameBoxes(c: ModComponent): NameBox[] {
  const box = (field: string, what: string, item: NamedItem): NameBox => ({
    field, what, frozen: Boolean(item.dbName?.trim()), fragment: fileFragment(item),
    asNamed: fileFragment(item) === fileFragment({ id: item.id, name: item.name }),
  });
  return [
    box('name', 'name', c),
    ...(isNew(c, 'civilization') ? [box(MINTED_FIELD.leader!, 'leader’s name', leaderIdentity(c)), box(MINTED_FIELD.trait!, 'unique ability’s name', abilityIdentity(c))] : []),
  ];
}

/** The name box a file's name comes from: the one whose words are in it, the longest first. */
function boxOf(c: ModComponent, path: string): NameBox {
  const boxes = nameBoxes(c);
  const inPath = (b: NameBox) => path.toLowerCase().includes(b.fragment.toLowerCase());
  return boxes.filter(inPath).sort((a, b) => b.fragment.length - a.fragment.length)[0] ?? boxes[0]!;
}

const letters = (n: number) => (n === 1 ? '1 letter' : `${n} letters`);

export function fileNameLengthIssues(project: ModProject, outputs: readonly OutputFile[]): ValidationIssue[] {
  const { properties } = project;
  if (!properties.name.trim()) return [];
  const byId = new Map(project.components.map((c) => [c.id, c]));
  /** The worst file of each name box, or of each file under Maps and media, or of the mod's own name. */
  const worst = new Map<string, { owner?: ModComponent; box?: NameBox; media?: string; tooLongPart: number; path: number }>();
  const folder = modFolderName(properties).length + 1;
  for (const out of [...outputs, { path: modinfoFileName(properties), owner: undefined } as OutputFile]) {
    // (The mod's own files and folder: ./index.ts validateModName, which counts the scratch names beside them too.)
    const tooLongPart = out.owner === undefined && out.media === undefined ? 0 : Math.max(...out.path.split('/').map(utf8Bytes)) - MAX_NAME_PART_BYTES;
    const path = MODS_FOLDER_LENGTH + folder + out.path.length;
    if (tooLongPart <= 0 && path <= WINDOWS_LONGEST_PATH) continue;
    const owner = out.owner === undefined ? undefined : byId.get(out.owner);
    const box = owner && boxOf(owner, out.path);
    // A path too long as a whole is the mod's name's to shorten when that is the longer one.
    const byModName = tooLongPart <= 0 && modFileStem(properties.name).length >= (box?.fragment.length ?? out.media?.length ?? 0);
    const key = byModName ? 'mod' : owner ? `${owner.id}|${box!.field}` : `file|${out.media ?? ''}`;
    const was = worst.get(key);
    worst.set(key, {
      ...(byModName ? {} : { ...(owner ? { owner, box: box! } : {}), ...(out.media !== undefined ? { media: out.media } : {}) }),
      tooLongPart: Math.max(tooLongPart, was?.tooLongPart ?? 0),
      path: Math.max(path, was?.path ?? 0),
    });
  }
  return [...worst.values()].map(({ owner, box, media, tooLongPart, path }): ValidationIssue => {
    const error = tooLongPart > 0;
    const cut = error ? tooLongPart : path - WINDOWS_LONGEST_PATH;
    const reach = `the path of its longest file is about ${path} characters in the game’s MODS folder. The game on Windows may not read one over ${WINDOWS_LONGEST_PATH}`;
    if (owner && box) {
      const why = error ? `its ${box.what} is too long: the files made from it could not be written` : `with ${box.field === 'name' ? 'a' : 'its'} ${box.what} this long, ${reach}`;
      // A name no disk can hold was never exported.
      const fix = box.frozen && !(error && box.asNamed)
        ? 'Its files keep the name it had when the mod was first exported. Use Duplicate, give the copy a shorter name and delete this one. The game sees the copy as a new item, so games saved with this one may not load.'
        : `Shorten ${box.field === 'name' ? 'the name' : `the ${box.what}`} by about ${letters(cut)}.`;
      return { severity: error ? 'error' : 'warning', componentId: owner.id, field: box.field, message: `${quotedName(shortened(owner.name))}: ${why}. ${fix}` };
    }
    if (media !== undefined) {
      return {
        severity: error ? 'error' : 'warning', componentId: null, page: 'page:media', field: `file:${media}`,
        message: `“${shortened(media)}” has too long a name: ${error ? 'the file could not be written' : reach}. Give the file a name about ${letters(cut)} shorter and add it again under Maps and media.`,
      };
    }
    return {
      severity: 'warning', componentId: null, field: 'name',
      message: `With a mod name this long, ${reach.replace('its', 'the mod’s')}. Shorten the mod name in Mod properties by about ${letters(cut)}.`,
    };
  });
}

/** The start of a name too long to repeat in a message. */
function shortened(name: string): string {
  const all = [...name];
  return all.length > 60 ? `${all.slice(0, 60).join('').trimEnd()}…` : name;
}
