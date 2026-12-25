/**
 * Whether a folder is the one Civilization V reads mods from, told by its place and what lies beside it, and which
 * folder the person probably meant when it is not: the game's MODS folder inside the one they picked, around it, or
 * where the game keeps it on this computer (civ5Mods.ts). Electron-free; reads only.
 */

import { readdir, realpath, stat } from 'node:fs/promises';
import { basename, dirname, join, parse } from 'node:path';
import { GAME } from './civ5Mods';

/** What the game calls the folder of its settings, saves and mods. */
const SETTINGS_FOLDER = GAME.toLowerCase();
/** What the game itself puts in that folder, on every system: two of these say what the folder is, whatever its name. */
const BESIDE_MODS = new Set(['usersettings.ini', 'graphicssettingsdx9.ini', 'graphicssettingsdx11.ini', 'moduserdata', 'moddedsaves', 'transferredmaps']);
/** From a folder a person may pick to the game's own in it: Documents, My Games, Aspyr, and the hidden .local/share. */
const INWARD = [[], [GAME], ['My Games', GAME], ['Aspyr', GAME], ['Documents', 'My Games', GAME]];

export interface ExportPlace {
  /** The game reads mods from it. */
  isMods: boolean;
  /** When it does not: the MODS folder the person probably meant, if one is known. */
  modsFolder?: string;
}

async function isFolder(path: string): Promise<boolean> {
  return stat(path).then((s) => s.isDirectory(), () => false);
}

async function real(path: string): Promise<string> {
  return realpath(path).catch(() => path);
}

/** Whether `dir` is the folder the game keeps its settings, saves and mods in. */
export async function isSettingsFolder(dir: string): Promise<boolean> {
  const names = (await readdir(dir).catch((): string[] => [])).map((n) => n.toLowerCase());
  if (names.filter((n) => BESIDE_MODS.has(n)).length >= 2) return true;
  // By its name too, when the game has made its MODS folder there: an empty one of that name is left over from something else.
  return basename(dir).toLowerCase() === SETTINGS_FOLDER && names.includes('mods');
}

/** The game's MODS folder in its settings folder, as the disk spells it; one that is not there yet is made by the export, as the game would. */
async function modsIn(settings: string): Promise<string> {
  const name = (await readdir(settings).catch((): string[] => [])).find((n) => n.toLowerCase() === 'mods');
  return join(settings, name ?? 'MODS');
}

export async function isModsFolder(dir: string, detected: readonly string[]): Promise<boolean> {
  const at = await real(dir);
  for (const d of detected) if ((await real(d)) === at) return true;
  // Reached by a link, either the link or the folder itself may stand beside the game's settings.
  for (const path of new Set([dir, at])) if (basename(path).toLowerCase() === 'mods' && (await isSettingsFolder(dirname(path)))) return true;
  return false;
}

/** What `dir` is to the game. `detected`: the MODS folders found on this computer, the likeliest first. */
export async function exportPlace(dir: string, detected: readonly string[]): Promise<ExportPlace> {
  if (await isModsFolder(dir, detected)) return { isMods: true };
  for (const way of INWARD) {
    const settings = join(dir, ...way);
    if (await isSettingsFolder(settings)) return { isMods: false, modsFolder: await modsIn(settings) };
  }
  // A mod's own folder in MODS, or one in it.
  for (let at = dirname(dir), n = 0; n < 4 && at !== parse(at).root; at = dirname(at), n++) {
    if (await isModsFolder(at, detected)) return { isMods: false, modsFolder: at };
  }
  for (const d of detected) if (await isFolder(d)) return { isMods: false, modsFolder: d };
  return { isMods: false };
}

/** The question asked before anything goes into a folder that is not the game's MODS folder; its answers, in order. */
interface PlaceQuestion {
  message: string;
  detail: string;
  buttons: string[];
  answers: ('mods' | 'picked' | 'again')[];
}

export function placeQuestion(picked: string, place: ExportPlace): PlaceQuestion {
  const { modsFolder } = place;
  return {
    message: 'This is not the game’s MODS folder.',
    detail:
      `You chose:\n${picked}\n\nCivilization V finds mods only in its own MODS folder, so it will not show a mod exported here. ` +
      (modsFolder ? `The MODS folder is:\n${modsFolder}\n\n` : 'It is a folder called MODS, beside the game’s settings and saves. If it is not there, start the game once and it makes it.\n\n') +
      'Use the folder you chose only if you want the mod there for another reason, such as uploading it or copying it to another computer.',
    buttons: [...(modsFolder ? ['Use the MODS folder'] : []), 'Choose another folder', 'Use the folder I chose'],
    answers: [...(modsFolder ? (['mods'] as const) : []), 'again', 'picked'],
  };
}

/**
 * The folder exports are to go to: the one `pick` gives when it is the game's MODS folder; else what the person answers
 * to {@link placeQuestion} (`ask`: the index of the button). Null when they cancel the picker.
 */
export async function settleExportFolder(
  pick: () => Promise<string | null>,
  detect: () => Promise<string[]>,
  ask: (question: PlaceQuestion) => Promise<number>
): Promise<string | null> {
  for (;;) {
    const picked = await pick();
    if (picked === null) return null;
    const place = await exportPlace(picked, await detect());
    if (place.isMods) return picked;
    const question = placeQuestion(picked, place);
    const answer = question.answers[await ask(question)] ?? 'again';
    if (answer === 'mods') return place.modsFolder!;
    if (answer === 'picked') return picked;
  }
}
