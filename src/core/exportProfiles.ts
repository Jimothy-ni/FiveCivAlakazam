/**
 * Export profiles (browser-safe): named presets for the different stages of
 * modding — quick local testing, a full release, a shareable zip.
 * Each profile is plain data the export path interprets; the renderer lists them
 * and the Electron main process resolves the chosen one into build/write
 * behaviour.
 */

import { andList, quotedName } from './format';

/** Where the export is written. */
type ExportTarget = 'modsFolder' | 'buildFolder';

export interface ExportProfile {
  id: string;
  label: string;
  description: string;
  target: ExportTarget;
  /** Convert and ship icon/image art. Off = a faster "does the database load?" test that keeps the last full export's art (build.ts). */
  includeArt: boolean;
  /** Also package the mod folder into a sibling `.zip`. */
  zip: boolean;
}

export const EXPORT_PROFILES: ExportProfile[] = [
  {
    id: 'local-test',
    label: 'Into the game, to play',
    description: 'The whole mod, pictures included, into your Civilization V MODS folder. Then tick it in the game’s Mods screen.',
    target: 'modsFolder',
    includeArt: true,
    zip: false,
  },
  {
    id: 'no-art-test',
    label: 'Into the game, without pictures (faster)',
    description: 'Skips making icons and pictures, so a test of numbers and rules is quicker.\nThose from your last export with pictures are used again, even if you have changed a picture since. If the mod has never been exported with pictures, its icons are blank in the game. Small icons in text (added in Maps and media) and recordings are still made.',
    target: 'modsFolder',
    includeArt: false,
    zip: false,
  },
  {
    id: 'build',
    label: "Save to the project’s build folder",
    description:
      "The whole mod into the build folder: a folder named build inside your project’s folder, which export makes. The game does not see it.\nYour MODS folder is not touched. Use it to look at the files, or to copy the mod somewhere yourself.",
    target: 'buildFolder',
    includeArt: true,
    zip: false,
  },
  {
    id: 'zip-release',
    label: 'Zip to share',
    description: 'The whole mod into the project’s build folder, plus a .zip file of it to send to someone.\nThe .zip goes into the build folder too, or into the folder you chose for it. Whoever gets it unpacks it into their own Civilization V MODS folder: the game does not read a .zip.',
    target: 'buildFolder',
    includeArt: true,
    zip: true,
  },
];

export const DEFAULT_EXPORT_PROFILE = EXPORT_PROFILES[0]!;

/**
 * Profiles that were removed, and the one that takes their place for a choice
 * saved before the removal. 'workshop-prep' wrote the same build folder as
 * 'zip-release' plus a notes file; the zip is its nearest kept relative.
 */
const RETIRED_EXPORT_PROFILES: Record<string, string> = {
  'workshop-prep': 'zip-release',
};

/**
 * A saved profile id as one that still exists: a retired id becomes its
 * replacement, an unknown one (or none) the default.
 */
export function resolveExportProfileId(id: string | null | undefined): string {
  if (!id) return DEFAULT_EXPORT_PROFILE.id;
  const current = RETIRED_EXPORT_PROFILES[id] ?? id;
  return EXPORT_PROFILES.some((p) => p.id === current) ? current : DEFAULT_EXPORT_PROFILE.id;
}

export function getExportProfile(id: string): ExportProfile {
  const resolved = resolveExportProfileId(id);
  return EXPORT_PROFILES.find((p) => p.id === resolved) ?? DEFAULT_EXPORT_PROFILE;
}

/** Said of an export into a folder the person chose that is not the game's MODS folder (main/modsFolder.ts): the game's own, when it is known. */
export interface NotInMods {
  modsFolder?: string;
}
export const NOT_MODS_FOLDER = 'This is not the game’s MODS folder, so Civilization V does not show mods from it.';

/**
 * The way from the MODS folder into a game. A game started from the main menu has no mods: ModsBrowser.lua turns them
 * on at Next, ModsMenu.lua off at Back, and MainMenu.lua loads the game without any whenever it shows.
 */
const inGame = (tick: string) => `in Civilization V choose Mods, tick ${tick}, choose Next, then set up the game from the Mods screen.`;
const enable = (modName: string) => `${modName.trim() || 'the mod'} to enable it`;

/** An export's mod as the game's list writes it (InstalledPanel.lua, "%s (v. %i)"); its folder ends in "(v 2)". */
function listedAs(modName: string, modDir: string): string {
  const version = /\(v (\d+)\)$/.exec(modDir)?.[1];
  return `${modName.trim() || 'the mod'}${version ? ` (v. ${version})` : ''}`;
}

/** Said when another version of the mod lies in the same folder (`others`: their folders): the game lists each, and only one may be on. */
export const anotherVersion = (others: readonly string[]): string => (others.length === 1 ? 'Another version of this mod is there too.' : 'Other versions of this mod are there too.');

/** Where an export went, as far as what to do next depends on it. */
interface Exported {
  /** The profile's label. */
  profile?: string | undefined;
  modName: string;
  modDir: string;
  notInMods?: NotInMods | undefined;
  /** The .zip it wrote. */
  zipPath?: string | undefined;
  /** Folders beside it that hold another version of the same mod. */
  otherVersions?: readonly string[] | undefined;
}

const inBuildFolder = (label: string | undefined) => EXPORT_PROFILES.find((p) => p.label === label)?.target === 'buildFolder';

/** The one step a finished export's message leads with; {@link moreAfterExport} adds what it leaves out. */
export function firstStepAfterExport({ profile, modName, modDir, notInMods, zipPath, otherVersions: others = [] }: Exported): string {
  if (notInMods) return 'Civilization V does not look for mods in the folder it went to. Choose “Change…” under Export options, pick its MODS folder, then export again.';
  if (zipPath) return `Send “${zipPath.split(/[\\/]/).pop()}” to whoever should have the mod. What to tell them is under Details.`;
  if (inBuildFolder(profile)) return 'To play it, copy the mod’s folder into your Civilization V MODS folder.';
  if (others.length === 0) return `Next, ${inGame(enable(modName))}`;
  const one = others.length === 1;
  return `The game lists ${one ? 'both' : 'them all'}. Next, ${inGame(`only ${quotedName(listedAs(modName, modDir))}`)} 5CAM leaves the ${one ? 'other' : 'others'} alone: if you no longer need ${one ? 'it' : 'them'}, delete the ${one ? 'folder' : 'folders'} ${andList(others.map((o) => `“${o}”`))} in your MODS folder yourself.`;
}

/** The rest of the way into the game, for "Details": what the first step does not say, or null when it said it all. */
export function moreAfterExport({ profile, modName, notInMods, zipPath }: Exported): string | null {
  const ticked = inGame(enable(modName));
  if (notInMods) return `Without exporting again: copy the mod’s folder into ${notInMods.modsFolder ? `“${notInMods.modsFolder}”` : 'the MODS folder'} yourself; then ${ticked}`;
  if (zipPath) return `To play it yourself, copy the mod’s folder into your Civilization V MODS folder; then ${ticked}`;
  return inBuildFolder(profile) ? `Once its folder is there, ${ticked}` : null;
}

/** What to tell whoever gets the zip, and what it leaves out. */
const ZIP_FOR_PLAYERS =
  'is for other people. Tell them to unpack it into their own Civilization V MODS folder, so that the mod’s folder lies directly in MODS, then to tick the mod in the game’s Mods screen. It leaves out the two files 5CAM writes for you alone: the list of things to try and its own record of the export.';

/**
 * What the toast adds after "written to <folder>" for an export that went to
 * the build folder: what that folder is, and the .zip a profile writes (`zipApart`: in a folder of its own). Null
 * for an export into the MODS folder.
 */
export function exportFolderNote(profileLabel: string | undefined, zipApart = false): string | null {
  const profile = EXPORT_PROFILES.find((p) => p.label === profileLabel);
  if (!profile || profile.target !== 'buildFolder') return null;
  const parts = ["That is the build folder: a folder named build inside your project’s folder. Your MODS folder was not touched."];
  if (profile.zip) parts.push(`The .zip file ${zipApart ? 'in the folder you chose for it' : 'beside it'} ${ZIP_FOR_PLAYERS}`);
  return parts.join(' ');
}
