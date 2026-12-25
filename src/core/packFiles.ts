import type { ModComponent } from './types';
import { checkMapBytes, isMapPack, type MapPack } from './mapPacks';
import { gameTables } from './gameTables.generated';
import { checkWav, EmptyWavError } from './art/wav';
import { AGAIN, mediaProblem } from './art/mediaCheck';
import { MAP_OPTION_KEYS, MAP_SCRIPT_KEYS, readMapScriptInfo, type MapScriptInfo } from './mapScriptInfo';
import { xmlElements } from './xmlElements';
import { readText, utf16Of } from './fileText';

export const purposes = {
  map: 'Map or map script', building: 'Building art definition (may not work)', model: '3D model', scene: 'Animated leader', glyph: 'Small icon in text',
  music: 'Era music', track: 'Civilization music', unitSound: 'Sound a model plays', support: 'Supporting file',
} as const;
export interface PackFile {
  sourceAssetId: string;
  name: string;
  purpose: keyof typeof purposes;
  target: string;
  map?: MapPack;
  tag?: string;
  scale?: number | undefined;
  references?: string[];
  /** XML inspection at import. Older files are checked from their bytes at export. */
  hasLeaderScene?: boolean;
  /**
   * A model's trigger file (.ftsxml): the sounds it plays (its FTimedTriggerSound events: 3D sounds AS3D_… on a unit
   * model, 2D sounds AS2D_… on a leader scene), read at import. A "Sound a model plays"
   * recording names one of them in `tag`.
   */
  sounds?: string[];
  /** A map script: what its GetMapScriptInfo tells setup, read as text at import (mapScriptInfo.ts). */
  mapInfo?: MapScriptInfo;
  /** A civilization music recording: played in peace or at war (the game's SONG_<tag>_PEACE_n / _WAR_n scripts). */
  mood?: 'peace' | 'war';
  /**
   * A model's sound: how loud, as the game's own (packPlan.ts `soundLevel`): a voice (a unit's 35-60, a leader's speech
   * 95) or a weapon or other effect (a unit's 65-90, a leader scene's 50). Unset: from the name (VOX, SPEECH: a voice).
   */
  level?: 'voice' | 'effect';
}

/**
 * Every key a saved file under Maps and media may hold. A key or purpose outside these is one a newer 5CAM wrote,
 * and the loader refuses it in words that say so (`newerPackPart`), so a later addition never reads as damage.
 */
const PACK_FILE_KEYS: ReadonlySet<string> = new Set(['sourceAssetId', 'name', 'purpose', 'target', 'map', 'tag', 'scale', 'references', 'hasLeaderScene', 'sounds', 'mapInfo', 'mood', 'level']);

/** The settings of a file that are a choice among words, with the words this version knows. */
const PACK_FILE_CHOICES: Readonly<Record<string, readonly string[]>> = { mood: ['peace', 'war'], level: ['voice', 'effect'] };

/**
 * What in a saved pack only a newer 5CAM writes, or a hand edit (a purpose, a key or a choice's word this version does
 * not know; the two cannot be told apart), or undefined.
 */
export function newerPackPart(pack: unknown): string | undefined {
  const files = (pack as { files?: unknown } | null)?.files;
  if (!Array.isArray(files)) return undefined;
  for (const f of files) {
    if (!f || typeof f !== 'object') continue;
    const purpose = (f as { purpose?: unknown }).purpose;
    if (typeof purpose === 'string' && !Object.hasOwn(purposes, purpose)) return `the use “${purpose}”`;
    const key = Object.keys(f).find((k) => !PACK_FILE_KEYS.has(k));
    if (key) return `the setting “${key}”`;
    // A value a later version may add to a choice this one has (a mood, a level): the same, not damage.
    for (const [k, allowed] of Object.entries(PACK_FILE_CHOICES)) {
      const v = (f as Record<string, unknown>)[k];
      if (typeof v === 'string' && !allowed.includes(v)) return `“${v}” for its setting “${k}”`;
    }
  }
  return undefined;
}
// One routing rule for the media page, the editor links and the export plan.
const targetAreas: Record<PackFile['purpose'], readonly ModComponent['area'][]> = {
  model: ['unit', 'feature', 'improvement', 'resource'],
  scene: ['leader', 'civilization'],
  glyph: ['resource', 'religion'],
  music: ['era'],
  track: ['civilization'],
  building: ['building'],
  unitSound: [],
  support: [],
  map: [],
};

/** What a mod needs before a file can be used so, said while it has none of it; the others need no item, or have one always (the eras). */
export const needsFirst: Partial<Record<PackFile['purpose'], string>> = {
  model: 'Add a unit, an improvement, a resource or a natural wonder first, or a change to one of the game’s: a 3D model belongs to one of them.',
  scene: 'Add a new civilization first, or a change to one of the game’s leaders: a leader scene belongs to one of them.',
  glyph: 'Add a resource or a religion first, or a change to one of the game’s: a small icon in text belongs to one of them.',
  track: 'Add a civilization first, or a change to one of the game’s: the music plays for it.',
  building: 'Add a building or a wonder first, or a change to one of the game’s: the look belongs to one of them.',
};

/**
 * The features the game draws with a model of their own: those whose art name has landmark rows (ArtDefine_Landmarks,
 * ResourceType = the feature's ArtDefineTag), the natural wonders but Gibraltar, the oasis, the atoll and fallout.
 * Forests, jungles, marshes, flood plains and ice have no such row: the game paints them with the terrain, so a model
 * given to one would never be drawn. Checked against the export in tests/project-pack.test.ts.
 */
export const FEATURES_WITH_MODELS: ReadonlySet<string> = new Set([
  'FEATURE_OASIS', 'FEATURE_FALLOUT', 'FEATURE_ATOLL', 'FEATURE_CRATER', 'FEATURE_FUJI', 'FEATURE_MESA', 'FEATURE_REEF',
  'FEATURE_VOLCANO', 'FEATURE_GEYSER', 'FEATURE_FOUNTAIN_YOUTH', 'FEATURE_POTOSI', 'FEATURE_EL_DORADO', 'FEATURE_SRI_PADA',
  'FEATURE_MT_SINAI', 'FEATURE_MT_KAILASH', 'FEATURE_ULURU', 'FEATURE_LAKE_VICTORIA', 'FEATURE_KILIMANJARO',
  'FEATURE_SOLOMONS_MINES',
]);

/**
 * Why a building's own art may not work. The game reads a building's or wonder's art (WonderArtInfos: the Polynesian
 * castle, the Uffizi) only from the art files a game package names under `<WonderDefines>` (Expansion2.Civ5Pkg); a
 * mod's .modinfo has no step that loads one.
 * The export still points the building at this file's art name (`UPDATE Buildings SET ArtDefineTag=<tag>`, packPlan.ts),
 * so until the game test G415 shows otherwise, the export says the building may show no model at all, not only its old
 * one: the game looks the new name up and may find nothing.
 */
export const BUILDING_ART_UNSURE = 'This may not work: the game loads building art only from its own files, and no way is known for a mod to load this one.';
/** The rest of it, behind "More". */
export const BUILDING_ART_REST =
  'The building is set to this file’s art name, so if the game does not load the file, the building may show no model at all, or its old one. “Looks like (3D model)” on the building, which picks a game building’s model, should work instead.';
export const BUILDING_ART_WHY = `${BUILDING_ART_UNSURE} ${BUILDING_ART_REST}`;

/** Why a feature takes no model, in the words the media page shows beside the choice of item. */
export const FEATURE_MODEL_WHY =
  'Only natural wonders, oases, atolls and fallout can take a 3D model: forests, jungles, marshes, flood plains, ice and Gibraltar are painted by the game with the land, not drawn as a model, so a model given to one would never show.';

export function supportsPurpose(c: ModComponent, purpose: PackFile['purpose']): boolean {
  // On a change to the game, it is the leader change that owns the scene.
  if (purpose === 'scene' && c.area === 'civilization' && 'existing' in c.row) return false;
  // A feature is drawn by a model only if its art has landmark rows (the change's feature, or a new one's base).
  if (purpose === 'model' && c.area === 'feature') {
    const row = c.row as { existing?: string; new?: string | null };
    return FEATURES_WITH_MODELS.has(row.existing ?? row.new ?? '');
  }
  return targetAreas[purpose].includes(c.area);
}

/**
 * A direct table edit of the early format 12 editor (`pack.rows`). Only the loader reads one: it becomes a change, or
 * is left out with a notice and kept in the copy of the older file (migrateFormat13.ts). Format 13 has none.
 */
export interface LegacyTableEdit {
  table: string;
  values: Record<string, string | null>;
  match?: Record<string, string | null>;
  remove?: boolean;
}
export interface ProjectPack { files: PackFile[] }
export const extensions = ['lua','civ5map','fxsxml','gr2','dds','xml','ftsxml','fsmxml','ggxml','wav','ogg','mp3','png','ani','fxa','fxb','fx','dge','nif','kfm','kfs','kf'];
const packLimit = 100 * 1024 * 1024;
/**
 * The largest script or XML file taken at import. They are text, read whole by 5CAM and by the game each time: 5 MB takes
 * 5CAM about a second. The game's largest script is 0.5 MB, its largest XML 1.3 MB.
 * One a project already holds stays.
 */
export const TEXT_LIMIT = 5 * 1024 * 1024;
const isText = (name: string) => /\.(?:lua|\w*xml)$/i.test(name);
/** Why a file is too large to add, or undefined. */
export function tooLarge(name: string, size: number): string | undefined {
  const mb = Math.round(size / 1024 / 1024);
  if (isText(name) && size > TEXT_LIMIT) {
    return `This file is ${mb} MB. 5CAM takes scripts and XML files up to 5 MB: they are text that the game reads whole, and the largest script or model file it comes with is far smaller.${/lua$/i.test(name) ? ' If the script holds a finished map, make a map file (.civ5map) of it instead.' : ''}`;
  }
  return size > packLimit ? `This file is ${mb} MB. Choose one up to 100 MB.` : undefined;
}

/**
 * A script or XML file as it goes into the project: one saved as UTF-16 (some Windows programs do) as UTF-8, which is how
 * the game's own are saved, with its XML line saying so; any other as it is.
 */
export function asUtf8(name: string, bytes: Uint8Array): Uint8Array {
  if (!isText(name) || !utf16Of(bytes)) return bytes;
  return new TextEncoder().encode(readText(bytes).text.replace(/^(\s*<\?xml\b[^>]*?\bencoding\s*=\s*)(["'])[^"'>]*\2/i, '$1$2utf-8$2'));
}

export const extension = (name: string) => name.split('.').pop()!.toLowerCase();
export const mapPath = (name: string) => 'Maps/' + name;
export function defaultPurpose(name: string): PackFile['purpose'] {
  switch (extension(name)) {
    case 'lua': case 'civ5map': return 'map';
    case 'fxsxml': return 'model';
    case 'xml': return 'scene';
    case 'png': return 'glyph';
    case 'ogg': case 'wav': case 'mp3': return 'music';
    default: return 'support';
  }
}
/** What to do about two files of one name: Maps and media has no box to rename a file in. */
export const RENAME_FILE = 'Remove one in Maps and media, rename that file on your computer, then add it again.';

/** The most characters a name may have before its last dot. */
export const NAME_LETTERS = 130;
/** What is wrong with a file's name: Windows keeps it for itself, it is too long, it has other characters, or the kind is not one 5CAM takes. */
export function nameProblem(name: string): 'reserved' | 'long' | 'characters' | 'kind' | null {
  if (!extensions.includes(extension(name))) return 'kind';
  if (/^(?:con|prn|aux|nul|com\d|lpt\d)\./i.test(name)) return 'reserved';
  if (!/^[a-zA-Z0-9_][a-zA-Z0-9_ .()'-]*\.[a-zA-Z0-9]+$/.test(name)) return 'characters';
  return name.lastIndexOf('.') > NAME_LETTERS ? 'long' : null;
}
export const safeName = (name: string): boolean => nameProblem(name) === null;
/**
 * Refuse a file 5CAM cannot use, in words for its maker. At import (`whole`, the default) an empty or cut-short
 * recording, texture or picture is refused too (art/mediaCheck.ts). Export asks without `whole` first: a file an older
 * project already holds goes into the mod as it always did, with a warning (build.ts).
 */
export function checkSource(name: string, bytes: Uint8Array, { whole = true } = {}): void {
  if (!safeName(name)) throw Error("Choose a file of a kind 5CAM takes, with a short name of only the letters A to Z, digits, spaces and _ . ( ) ' -.");
  if (!(bytes instanceof Uint8Array) || !bytes.length || bytes.length > packLimit) throw Error('Choose a file that is not empty and is no bigger than 100 MB.');
  const head = new TextDecoder().decode(bytes.subarray(0, 256));
  const ext = extension(name);
  if (ext === 'lua' && bytes.includes(0)) throw Error('Choose a plain text script.');
  if (ext === 'civ5map') {
    const problem = checkMapBytes(bytes);
    if (problem) throw Error(problem);
  }
  if (ext === 'wav') {
    try {
      checkWav(bytes);
    } catch (e) {
      if (whole || !(e instanceof EmptyWavError)) throw e;
    }
  }
  if (ext === 'ogg' && (!head.startsWith('OggS') || !head.includes('vorbis'))) throw Error('This is not an Ogg Vorbis recording. Save it as Ogg Vorbis, MP3 or WAV.');
  if (ext === 'mp3' && !head.startsWith('ID3') && !(bytes[0] === 255 && (bytes[1]! & 224) === 224)) throw Error('This is not an MP3 recording. Save it as MP3, Ogg Vorbis or WAV.');
  if (ext === 'dds' && (!head.startsWith('DDS ') || bytes.length < 128)) throw Error('This is not a DDS texture. Save it as DDS in the program that made it.');
  if (ext === 'png' && (bytes[0] !== 137 || !head.slice(1).startsWith('PNG'))) throw Error('This is not a PNG picture. Save it as PNG, not only with a name ending in .png.');
  if (ext === 'gr2' && bytes.length < 32) throw Error(`This model is incomplete: part of the file is missing. ${AGAIN}`);
  if (ext.endsWith('xml') && (!head.trimStart().startsWith('<') || /<!DOCTYPE|<!ENTITY/i.test(new TextDecoder().decode(bytes)))) throw Error('This is not an XML file 5CAM can use. Choose a plain XML file, without a DOCTYPE or ENTITY line.');
  const problem = whole && mediaProblem(ext, bytes);
  if (problem) throw Error(problem);
}

/** Whether what a project file holds about a map script is what 5CAM writes; if not, it is read again from the script. */
export function isMapScriptInfo(v: unknown): v is MapScriptInfo {
  const m = v as MapScriptInfo;
  if (!m || typeof m !== 'object') return false;
  const strings = (a: unknown) => Array.isArray(a) && a.every((x) => typeof x === 'string');
  const maybe = (x: unknown, type: 'string' | 'boolean') => x === undefined || typeof x === type;
  const keys = (a: unknown, known: readonly string[]) => a === undefined || (Array.isArray(a) && a.every((x) => known.includes(x as string)));
  return typeof m.readable === 'boolean' && maybe(m.name, 'string') && maybe(m.description, 'string')
    && maybe(m.singlePlayer, 'boolean') && maybe(m.multiplayer, 'boolean')
    && Number.isInteger(m.computedOptions) && m.computedOptions >= 0
    && strings(m.requiredDlc) && strings(m.unknownKeys) && keys(m.computed, MAP_SCRIPT_KEYS)
    && (m.missing === undefined || (m.missing === true && !m.readable)) && (m.open === undefined || m.open === true)
    && Array.isArray(m.options)
    && m.options.every((o) => !!o && typeof o.name === 'string' && strings(o.values) && maybe(o.core, 'boolean') && keys(o.computed, MAP_OPTION_KEYS)
      && (o.defaultValue === undefined || Number.isFinite(o.defaultValue)));
}

/** The sounds a model's trigger file (.ftsxml) plays: the event of each FTimedTriggerSound, in file order, once each. */
export function triggerSounds(xml: string): string[] {
  const out = new Set<string>();
  for (const { name, attributes } of xmlElements(xml)) {
    if (name.toLowerCase() !== 'trigger') continue;
    const value = (key: string) => attributes.find(([k]) => k.toLowerCase() === key)?.[1].trim();
    const event = value('event');
    if (event && value('type')?.toLowerCase() === 'ftimedtriggersound') out.add(event);
  }
  return [...out];
}

/**
 * The files a model or scene file names, without their folders, in file order: an attribute or an element's own text
 * that is one file name of a kind a model is made of (<Texture file="Beak.dds"/>, <Filename>Beak.dds</Filename>).
 */
export function companionFiles(xml: string): string[] {
  const out = new Map<string, string>();
  for (const { attributes, text } of xmlElements(xml)) {
    for (const value of [...attributes.map(([, v]) => v), text]) {
      const name = value.trim();
      if (!/^[^"'<>\r\n]+\.(?:dds|gr2|fxsxml|ftsxml|fsmxml)$/i.test(name)) continue;
      const file = name.split(/[\\/]/).pop()!;
      if (!out.has(file.toLowerCase())) out.set(file.toLowerCase(), file);
    }
  }
  return [...out.values()];
}

/**
 * What 5CAM records of a file from its own text: a map script's declaration, a trigger file's sounds and the files a
 * model or scene names. Read at import, and again whenever a project opens (main/projectFiles.ts), so a project an
 * older 5CAM read wrongly is put right.
 */
export function readFromSource(name: string, text: string): Pick<PackFile, 'mapInfo' | 'sounds' | 'references'> {
  const ext = extension(name);
  if (ext === 'lua') return { mapInfo: readMapScriptInfo(text) };
  if (!ext.endsWith('xml')) return {};
  const sounds = ext === 'ftsxml' ? triggerSounds(text) : [];
  const references = companionFiles(text);
  return { ...(sounds.length ? { sounds } : {}), ...(references.length ? { references } : {}) };
}

function validRow(row: LegacyTableEdit): boolean {
  if (!row || typeof row.table !== 'string' || !Object.hasOwn(gameTables, row.table)) return false;
  const valid = (v: unknown) => !!v && typeof v === 'object' && !Array.isArray(v)
    && Object.entries(v).every(([key,value]) => gameTables[row.table]!.includes(key) && (value === null || (typeof value === 'string' && !value.includes('\0'))));
  return (row.remove === undefined || typeof row.remove === 'boolean') && valid(row.values) && (row.match === undefined || valid(row.match));
}
export function isProjectPack(pack: unknown): pack is ProjectPack {
  const p = pack as ProjectPack & { rows?: LegacyTableEdit[] };
  // An older file's direct table edits are read once, by the loader (migrateFormat13.ts).
  return !!p && Array.isArray(p.files) && (p.rows === undefined || (Array.isArray(p.rows) && p.rows.every(validRow))) && p.files.every(f =>
    f && typeof f.sourceAssetId === 'string' && typeof f.name === 'string' && safeName(f.name)
    && typeof f.purpose === 'string' && Object.hasOwn(purposes, f.purpose) && typeof f.target === 'string'
    && (f.tag === undefined || typeof f.tag === 'string') && (f.scale === undefined || Number.isFinite(f.scale))
    && (f.hasLeaderScene === undefined || typeof f.hasLeaderScene === 'boolean')
    && (f.sounds === undefined || (Array.isArray(f.sounds) && f.sounds.every(r => typeof r === 'string')))
    && (f.mapInfo === undefined || isMapScriptInfo(f.mapInfo))
    && (f.mood === undefined || f.mood === 'peace' || f.mood === 'war')
    && (f.level === undefined || f.level === 'voice' || f.level === 'effect')
    && (f.references === undefined || (Array.isArray(f.references) && f.references.every(r => typeof r === 'string')))
    && (f.map === undefined ? f.purpose !== 'map' : isMapPack(f.map)));
}
