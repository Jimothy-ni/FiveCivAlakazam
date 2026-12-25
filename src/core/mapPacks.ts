/**
 * The game reads MapScripts, MapScriptOptions, MapScriptOptionPossibleValues and
 * MapScriptRequiredDLC from the script. Only a named family of WorldBuilder
 * files needs database rows. See docs/maps.md and setup-lists-and-strategies.md §15.6.
 */
import { renderOps, type SqlOp } from './emit/ops';
import { plainMarks } from './gameFont';
import { stripInvalidXmlChars } from './emit/xml';
import { fragmentAmong, toTypeFragment } from './ids';
import { DB_FIXED_ROWS } from './schema/civ5db.generated';

export const MAP_SIZES = DB_FIXED_ROWS.Worlds!;
// Ships with the game (Maps.csv and MapScripts.csv, WORLDTYPE_ATLAS).
export const MAP_PICTURES = [
  { index: 3, label: 'Earth' }, { index: 0, label: 'Pangaea' }, { index: 1, label: 'Continents' },
  { index: 2, label: 'Archipelago' }, { index: 10, label: 'Highlands' }, { index: 12, label: 'Inland Sea' },
  { index: 13, label: 'Lakes' }, { index: 17, label: 'Tiny Islands' },
];

export interface MapPack {
  name: string;
  description: string;
  /** Empty for a standalone entry. Otherwise, the size of this file in the map family. */
  size: string;
  folder: string;
  picture: number;
}

export interface MapFile {
  pack: MapPack;
  fileName: string;
}

export function newMapPack(fileName: string): MapPack {
  const name = fileName.split(/[\\/]/).pop()!.replace(/\.[^.]*$/, '').replace(/[_-]+/g, ' ').trim();
  return { name, description: '', folder: '', size: '', picture: 3 };
}

export function isMapPack(value: unknown): value is MapPack {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return false;
  const m = value as Partial<MapPack>;
  return typeof m.name === 'string' && typeof m.description === 'string' && typeof m.folder === 'string' &&
    (m.size === '' || MAP_SIZES.some((s) => s.type === m.size)) && MAP_PICTURES.some((p) => p.index === m.picture);
}

export const isScript = (fileName: string) => /\.lua$/i.test(fileName);
const isWorld = (fileName: string) => /\.civ5map$/i.test(fileName);

/** A cheap structural check of a WorldBuilder map (.Civ5Map), never deserialisation of its scenario data. */
export function checkMapBytes(bytes: Uint8Array): string | undefined {
  const damaged = 'The World Builder map is incomplete or has an unreadable header. Save it again in World Builder.';
  if (bytes.length < 42) return damaged;
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  const version = view.getUint8(0) & 15; // high nibble carries scenario flags
  const width = view.getUint32(1, true);
  const height = view.getUint32(5, true);
  if (!version || !width || !height) return damaged;
  let start = 42;
  // Seven length-prefixed buffers follow the fixed header. From version B, one more follows those.
  for (let at = 14; at < 42; at += 4) start += view.getUint32(at, true);
  if (version >= 11) {
    if (start + 4 > bytes.length) return damaged;
    start += 4 + view.getUint32(start, true);
  }
  if (start + width * height * 8 > bytes.length) return damaged;
}

export function mapIntoVfs(pack: MapPack, fileName: string): boolean {
  return isWorld(fileName) && !!pack.size;
}

export function mapEntryPoint(pack: MapPack, fileName: string) {
  if (mapIntoVfs(pack, fileName)) return undefined;
  return {
    type: isScript(fileName) ? 'MapScript' as const : 'Map' as const,
    file: fileName,
    name: pack.name.trim(),
    description: pack.description.trim() || pack.name.trim(),
  };
}

const sameFolder = (a: MapPack, b: MapPack) => a.folder.trim() === b.folder.trim();
const sameMap = (a: MapPack, b: MapPack) => sameFolder(a, b) && a.name.trim() === b.name.trim();
// `all`: every map of the mod, so two folders, or two maps of one folder, named in another alphabet get keys of their own.
const folderFragment = (pack: MapPack, all: readonly MapFile[]) => fragmentAmong(pack.folder.trim(), all.filter((m) => m.pack.size).map((m) => m.pack.folder.trim()));
const folderKey = (pack: MapPack, prefix: string, all: readonly MapFile[]) => `MAP_FOLDER_5CAM_${toTypeFragment(prefix)}_${folderFragment(pack, all)}`;
const mapKey = (pack: MapPack, prefix: string, all: readonly MapFile[]) =>
  `MAP_5CAM_${toTypeFragment(prefix)}_${pack.folder.trim() ? folderFragment(pack, all) : 'ROOT'}_${fragmentAmong(pack.name.trim(), all.filter((m) => m.pack.size && sameFolder(m.pack, pack)).map((m) => m.pack.name.trim()))}`;

export function mapProblems(pack: MapPack, fileName: string, prefix = '', all: readonly MapFile[] = []): string[] {
  if (!isMapPack(pack)) return ['Check the map name, size, picture and folder.'];
  const problems = new Set<string>();
  if (!pack.name.trim()) problems.add('Give the map a name for the setup screen.');
  if ([pack.name, pack.description, pack.folder].some((s) => stripInvalidXmlChars(s) !== s)) problems.add('The map’s name, description or folder has hidden characters the game cannot read. Clear the box and type the words again.');
  if (!isWorld(fileName) && !isScript(fileName)) problems.add('Choose a World Builder map (.Civ5Map) or a map script (.lua).');
  if (isScript(fileName) && pack.size) problems.add('A map script sets its own sizes. Use a World Builder map to supply a specific size.');
  if (!pack.size && pack.folder.trim()) problems.add('Choose a world size to put a ready-made map in a folder.');
  for (const other of all) {
    if (other.fileName === fileName) continue;
    const b = other.pack;
    if (!pack.size || !b.size) {
      if (sameMap(pack, b)) problems.add('Two maps have this name. Give each its own name or choose a different size for each file.');
      continue;
    }
    if (pack.folder.trim() && b.folder.trim() && !sameFolder(pack, b) && folderKey(pack, prefix, all) === folderKey(b, prefix, all))
      problems.add('These folder names look alike to the game. Add a different letter (A to Z) or number to one.');
    if (sameMap(pack, b)) {
      if (pack.size === b.size) problems.add('This map already has a file for this size. Pick a different size or change the name.');
      if (pack.description.trim() !== b.description.trim() || pack.picture !== b.picture)
        problems.add('Use the same description and picture for every size of this map.');
    } else if (mapKey(pack, prefix, all) === mapKey(b, prefix, all)) {
      problems.add('These map names look alike to the game. Add a different letter (A to Z) or number to one.');
    }
  }
  return [...problems];
}

/** Emit a folder/map only once, ahead of its first size. Each file contributes its own size row. */
export function mapSql(pack: MapPack, fileName: string, prefix = '', all: readonly MapFile[] = []): string {
  if (!mapIntoVfs(pack, fileName)) return '';
  const earlier = all.slice(0, Math.max(0, all.findIndex((m) => m.fileName === fileName))).filter((m) => mapIntoVfs(m.pack, m.fileName));
  const folder = pack.folder.trim();
  const FolderType = folder ? folderKey(pack, prefix, all) : null;
  const MapType = mapKey(pack, prefix, all);
  const ops: SqlOp[] = [];
  if (folder && !earlier.some((m) => sameFolder(pack, m.pack))) {
    ops.push({ kind: 'insertRow', table: 'Map_Folders', values: {
      Type: FolderType, Title: plainMarks(folder), Description: plainMarks(folder), IconIndex: 1, IconAtlas: 'CIV_COLOR_ATLAS',
    } });
  }
  if (!earlier.some((m) => sameMap(pack, m.pack))) {
    ops.push({ kind: 'insertRow', table: 'Maps', values: {
      Type: MapType, Name: plainMarks(pack.name.trim()), Description: plainMarks(pack.description.trim() || pack.name.trim()), FolderType,
      IconIndex: pack.picture, IconAtlas: 'WORLDTYPE_ATLAS',
    } });
  }
  ops.push({ kind: 'insertRow', table: 'Map_Sizes', values: {
    MapType, WorldSizeType: pack.size, FileName: fileName.replaceAll('/', '\\'),
  } });
  return renderOps(ops).join('\n') + '\n';
}
