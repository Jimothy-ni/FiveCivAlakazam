/**
 * Inspect-only importer for existing Civilization V mods.
 *
 * FiveCivAlakazam authors mods from a structured project model, so it cannot
 * faithfully *reconstruct* an arbitrary hand-written mod (Lua logic, custom
 * DLL/UI entry points and arbitrary sound events have no representation here, and even raw
 * SQL/XML can do things the model doesn't). Rather than import-and-lose-data, we
 * read a mod's `.modinfo` manifest and report what is inside it — a read-only
 * X-ray that tells a user what the mod contains and which parts this tool could
 * realistically recreate, without ever writing or converting anything.
 *
 * Browser-safe: pure string parsing of the manifest, no fs. The Electron main
 * process reads the `.modinfo` text off disk and hands it here.
 */

import { plural } from './format';
import { readableText } from './gameText';
import { cleanGuid } from './schema/packages';

/** A coarse classification of a mod file by what the game does with it. */
type ModContentKind = 'sql' | 'xml' | 'lua' | 'art' | 'audio' | 'map' | 'save' | 'dll' | 'modinfo' | 'other';

export interface InspectedFile {
  path: string;
  kind: ModContentKind;
  /** Whether the manifest imports it into the game's virtual file system. */
  importIntoVFS: boolean | null;
  md5: string | null;
  roles: string[];
  updatesUserData: boolean;
  /** Whether the manifest runs it as an OnModActivated > UpdateDatabase action. */
  updatesDatabase: boolean;
}

interface ManifestAction {
  event: string;
  type: string;
  target: string;
}

export interface ModinfoInspection {
  /** Mod GUID from the <Mod id="…">, or null if unreadable. */
  id: string | null;
  version: number | null;
  name: string;
  teaser: string;
  description: string;
  authors: string;
  /** null when the manifest omits the flag. */
  affectsSavedGames: boolean | null;
  /** DLC/expansion GUIDs this mod depends on. */
  dlcDependencies: string[];
  /** Other mods this mod cannot run without, by GUID (+ title when given). */
  modDependencies: { id: string; title?: string }[];
  /** Other mods it only loads after when they are there (`<References>`): it works without them. */
  modReferences: { id: string; title?: string }[];
  /** Other mods the game does not let you turn on with it (`<Blocks>`), and the versions of them that counts for. */
  modBlocks: { id: string; title?: string; min: number; max: number }[];
  /** Manifest order, including repeats. Different events need not fire in this order. */
  actions: ManifestAction[];
  warnings: string[];
  entryPoints: { type: string; file: string }[];
  /** Same order as entryPoints. Keep the original declaration separate from decoded game data. */
  entrySources: { line: number; declaration: string; warningIndex?: number }[];
  files: InspectedFile[];
  /** Tally of files per content kind, for a quick summary. */
  counts: Record<ModContentKind, number>;
  /** Reuse options and limits. Absence of a role does not establish behaviour. */
  notes: string[];
}

const NAMED: Readonly<Record<string, string>> = { lt: '<', gt: '>', quot: '"', apos: "'", amp: '&' };

/** Every reference decoded once, in one pass: `&#38;lt;` is the text "&lt;", not "<". One XML does not name stays as written. */
function unescapeXml(value: string): string {
  return value.replace(/&(?:#x([0-9a-f]+)|#(\d+)|(lt|gt|quot|apos|amp));/gi, (whole, hex?: string, dec?: string, name?: string) => {
    if (name !== undefined) return NAMED[name] ?? whole;
    return codePoint(hex !== undefined ? parseInt(hex, 16) : Number(dec)) ?? whole;
  });
}

/** The character for a numeric entity, or null when the number names none (left as written). */
function codePoint(n: number): string | null {
  return Number.isInteger(n) && n >= 0 && n <= 0x10ffff ? String.fromCodePoint(n) : null;
}

/** An element of a manifest, in the order they open. */
interface ManifestElement {
  name: string;
  /** Values by name in lower case, decoded. */
  attrs: Map<string, string>;
  parent: ManifestElement | null;
  /** Its own text, comments left out, CDATA as it stands and references decoded. */
  text: string;
  /** Where its opening tag is in the source. */
  start: number;
  openEnd: number;
  /** Its place in the list, and that of the last element inside it. */
  index: number;
  last: number;
}

const SPACE = /\s/;

/**
 * The most tags read of one manifest. Far more than a large mod's has (about 3,000 for
 * 2,400 files); a file of nothing but tags would otherwise take gigabytes.
 */
export const MANIFEST_TAG_LIMIT = 30_000;
/** The most warnings a report lists, and the most uses and matches it names for one file. */
const WARNING_LIMIT = 200;
const ROLE_LIMIT = 20;
const MATCH_LIMIT = 5;

/** Reads one opening tag at `start`; `tag` is null when it never ends (the next tag starts first, or the file does at `end`). */
function readTag(xml: string, start: number): { tag: { name: string; attrs: Map<string, string>; empty: boolean } | null; end: number } {
  let i = start + 1;
  const word = (stop: RegExp) => {
    const from = i;
    while (i < xml.length && !stop.test(xml[i]!)) i++;
    return xml.slice(from, i);
  };
  const space = () => {
    while (i < xml.length && SPACE.test(xml[i]!)) i++;
  };
  const name = word(/[\s/>=<]/);
  const attrs = new Map<string, string>();
  for (;;) {
    space();
    const c = xml[i];
    if (c === undefined || c === '<') return { tag: null, end: i };
    if (c === '>') return { tag: { name, attrs, empty: false }, end: i + 1 };
    if (c === '/' && xml[i + 1] === '>') return { tag: { name, attrs, empty: true }, end: i + 2 };
    if (c === '/' || c === '=') {
      i++;
      continue;
    }
    const key = word(/[\s/>=<]/).toLowerCase();
    space();
    if (xml[i] !== '=') continue;
    i++;
    space();
    let value: string;
    const quote = xml[i];
    if (quote === '"' || quote === "'") {
      const close = xml.indexOf(quote, i + 1);
      if (close < 0) return { tag: null, end: xml.length };
      value = xml.slice(i + 1, close);
      i = close + 1;
    } else value = word(/[\s><]/);
    // A line break written in a value is a space (one written as a reference is kept).
    if (!attrs.has(key)) attrs.set(key, unescapeXml(value.replace(/\r\n|[\t\r\n]/g, ' ')));
  }
}

/**
 * The elements of a manifest. A mod may have a broken manifest, and the report on one says what can be read: a
 * tag that never ends is passed over, a closing tag closes what was left open inside it, and one that closes nothing is
 * ignored. `whole` is false when any of that happened.
 */
function readManifest(xml: string): { elements: ManifestElement[]; whole: boolean } {
  const elements: ManifestElement[] = [];
  const open: ManifestElement[] = [];
  const openNames = new Map<string, number>();
  let whole = true;
  let i = 0;
  // Read past for tags that never end, and then read again: bounded, or a file of such tags takes hours.
  let reread = xml.length + 65_536;
  const addText = (value: string) => {
    const inside = open.at(-1);
    if (inside) inside.text += value;
  };
  const closeTop = () => {
    const e = open.pop()!;
    const name = e.name.toLowerCase();
    openNames.set(name, openNames.get(name)! - 1);
    e.last = elements.length - 1;
    return name;
  };
  while (i < xml.length) {
    const next = xml.indexOf('<', i);
    addText(unescapeXml(xml.slice(i, next < 0 ? xml.length : next)));
    if (next < 0) break;
    i = next;
    const literal = ([['<!--', '-->'], ['<![CDATA[', ']]>'], ['<?', '?>'], ['<!', '>']] as const).find(([from]) => xml.startsWith(from, next));
    if (literal) {
      const [from, to] = literal;
      const end = xml.indexOf(to, next + from.length);
      if (from === '<![CDATA[') addText(xml.slice(next + from.length, end < 0 ? xml.length : end));
      if (end < 0) {
        whole = false;
        break;
      }
      i = end + to.length;
      continue;
    }
    const closing = xml[next + 1] === '/';
    const { tag, end } = SPACE.test(xml[next + 1] ?? ' ') ? { tag: null, end: next + 1 } : readTag(xml, closing ? next + 1 : next);
    if (!tag?.name) {
      whole = false;
      reread -= end - next;
      if (reread < 0) break;
      i = next + 1;
      continue;
    }
    i = end;
    const name = tag.name.toLowerCase();
    if (closing) {
      if (!openNames.get(name)) whole = false;
      else while (closeTop() !== name) whole = false;
      continue;
    }
    const index = elements.length;
    if (index >= MANIFEST_TAG_LIMIT) {
      throw new Error(`This mod description file has more than ${MANIFEST_TAG_LIMIT.toLocaleString('en-US')} entries, far more than a mod should need, so 5CAM did not read it.`);
    }
    const element: ManifestElement = { name: tag.name, attrs: tag.attrs, parent: open.at(-1) ?? null, text: '', start: next, openEnd: end, index, last: index };
    elements.push(element);
    if (tag.empty) continue;
    open.push(element);
    openNames.set(name, (openNames.get(name) ?? 0) + 1);
  }
  if (open.length) whole = false;
  while (open.length) closeTop();
  return { elements, whole };
}

function classify(path: string): ModContentKind {
  const ext = path.toLowerCase().split('.').pop() ?? '';
  switch (ext) {
    case 'sql':
      return 'sql';
    case 'xml':
      return 'xml';
    case 'lua':
      return 'lua';
    case 'modinfo':
      return 'modinfo';
    case 'dds':
    case 'png':
    case 'tga':
    case 'dffml': // unlikely, but treat unknown image-ish as art below
      return 'art';
    case 'wav':
    case 'mp3':
    case 'ogg':
    case 'fsb':
    case 'xsb':
    case 'xwb':
      return 'audio';
    case 'civ5save': return 'save';
    case 'dll': return 'dll';
    case 'civ5map':
    case 'lua_map':
      return 'map';
    default:
      return ext === 'ggxml' || ext === 'fxsxml' ? 'art' : 'other';
  }
}

/** The game's own limit where a mod gives none (MaxVersion INTEGER DEFAULT 2147483647, CivilizationV_DX11.exe). */
const ANY_VERSION = 2147483647;

const EMPTY_COUNTS: Record<ModContentKind, number> = {
  sql: 0,
  xml: 0,
  lua: 0,
  art: 0,
  audio: 0,
  map: 0,
  dll: 0,
  save: 0,
  modinfo: 0,
  other: 0,
};

/** Read a `.modinfo` manifest and report, read-only, what the mod contains. */
export function inspectModinfo(modinfoXml: string): ModinfoInspection {
  const { elements, whole } = readManifest(modinfoXml);
  const is = (e: ManifestElement | null, name: string) => e?.name.toLowerCase() === name;
  const named = (name: string, among = elements) => among.filter((e) => is(e, name));
  const inside = (e: ManifestElement) => elements.slice(e.index + 1, e.last + 1);
  /** The `name` elements in every `section`, each once: a section inside another is not looked through again. */
  const under = (section: string, name: string) => {
    const out: ManifestElement[] = [];
    for (let i = 0; i < elements.length; i++) {
      if (!is(elements[i]!, section)) continue;
      for (const e of named(name, inside(elements[i]!))) out.push(e);
      i = elements[i]!.last;
    }
    return out;
  };

  const entryPoints: ModinfoInspection['entryPoints'] = [];
  const entrySources: ModinfoInspection['entrySources'] = [];
  let cursor = 0;
  let line = 1;
  for (const e of named('entrypoint')) {
    const type = e.attrs.get('type');
    const file = e.attrs.get('file');
    if (type === undefined || file === undefined) continue;
    line += modinfoXml.slice(cursor, e.start).match(/\r\n?|\n/g)?.length ?? 0;
    cursor = e.start;
    entryPoints.push({ type, file });
    entrySources.push({ line, declaration: modinfoXml.slice(e.start, e.openEnd) });
  }

  const mod = named('mod')[0];
  const versionAttr = mod?.attrs.get('version') ?? '';
  const versionRaw = versionAttr.trim() !== '' ? Number(versionAttr) : NaN;
  const affects = named('affectssavedgames').map((e) => e.text.trim()).find((t) => t === '0' || t === '1');

  const actions: ManifestAction[] = [];
  for (const e of elements) {
    if (e.parent && is(e.parent.parent, 'actions')) actions.push({ event: e.parent.name, type: e.name, target: e.text.trim() });
  }

  const warnings: string[] = [];
  const files: InspectedFile[] = [];
  const counts: Record<ModContentKind, number> = { ...EMPTY_COUNTS };
  for (const [index, e] of named('file').entries()) {
    const path = e.text.trim();
    if (!path) {
      warnings.push(`Entry ${index + 1} in the mod’s list of files is empty, so the game has nothing to load for it.`);
      continue;
    }
    const kind = classify(path);
    counts[kind]++;
    const flag = e.attrs.get('import')?.trim();
    files.push({
      path,
      kind,
      importIntoVFS: flag === '1' ? true : flag === '0' ? false : null,
      md5: e.attrs.get('md5') ?? null,
      roles: [],
      updatesDatabase: false,
      updatesUserData: false,
    });
  }

  // DLC by GUID, and other mods by GUID (+ title). Only <Dependencies> names what the mod needs: <References> are
  // loaded before it when they are there, and <Blocks> are refused ("Mod is blocked by another mod", with its box off:
  // InstalledPanel.lua 308-314, Modding.CanEnableMod; the three are the types 2, 1 and -1 there, 625-707).
  const dlcDependencies = under('dependencies', 'dlc').flatMap((e) => e.attrs.get('id') || []);
  const modsUnder = (section: string) =>
    under(section, 'mod').flatMap((e) => {
      const id = e.attrs.get('id');
      const title = e.attrs.get('title');
      return id ? [{ mod: { id, ...(title !== undefined ? { title } : {}) }, attrs: e.attrs }] : [];
    });
  const names = (section: string) => modsUnder(section).map((e) => e.mod);
  /** A version limit as written; with none, or none that is a number, the game's own (ModRelationships, CivilizationV_DX11.exe). */
  const limit = (attrs: Map<string, string>, name: string, none: number) => {
    const written = attrs.get(name)?.trim();
    return written && Number.isFinite(Number(written)) ? Number(written) : none;
  };

  const notes = describeRoles(files, actions, entryPoints, entrySources, counts, warnings);
  if (!mod || !whole) warnings.push('This does not look like a complete mod description file, so this report may leave things out.');
  const properties = named('properties')[0];
  const property = (name: string) => (properties && named(name, inside(properties))[0]?.text.trim()) || '';

  return {
    id: mod?.attrs.get('id') ?? null,
    version: Number.isFinite(versionRaw) ? versionRaw : null,
    name: property('name'),
    teaser: property('teaser'),
    description: property('description'),
    authors: property('authors'),
    affectsSavedGames: affects === undefined ? null : affects === '1',
    dlcDependencies,
    modDependencies: names('dependencies'),
    modReferences: names('references'),
    modBlocks: modsUnder('blocks').map(({ mod, attrs }) => ({ ...mod, min: limit(attrs, 'minversion', 0), max: limit(attrs, 'maxversion', ANY_VERSION) })),
    actions,
    warnings,
    entryPoints,
    entrySources,
    files,
    counts,
    notes,
  };
}

function key(path: string): string {
  return path.replaceAll('\\', '/').toLowerCase();
}

function basename(path: string): string {
  return key(path).split('/').at(-1)!;
}

function registersDll(action: ManifestAction): boolean {
  return /^OnGetDLLPath$/i.test(action.event) && /^SetDllPath$/i.test(action.type) && !!action.target;
}

/** A path as a report names it: a file's name can be megabytes long in a broken manifest, and is repeated in each warning. */
function shown(path: string): string {
  return path.length > 300 ? `${path.slice(0, 300)}…` : path;
}

/** The entries of the file list naming one path: usually one. Their uses are the path's, so they are found once for all. */
interface ListedPath {
  files: InspectedFile[];
  roles: string[];
  moreRoles: number;
  updatesDatabase: boolean;
  updatesUserData: boolean;
}

function describeRoles(
  files: InspectedFile[], actions: ManifestAction[], entries: ModinfoInspection['entryPoints'],
  sources: ModinfoInspection['entrySources'], counts: ModinfoInspection['counts'], warnings: string[]
): string[] {
  const listed = new Map<string, ListedPath>();
  const byName = new Map<string, InspectedFile[]>();
  for (const file of files) {
    const path = key(file.path);
    if (!listed.has(path)) listed.set(path, { files: [], roles: [], moreRoles: 0, updatesDatabase: false, updatesUserData: false });
    listed.get(path)!.files.push(file);
    const name = basename(file.path);
    if (!byName.has(name)) byName.set(name, []);
    byName.get(name)!.push(file);
  }
  const addRole = (path: ListedPath, role: string) => {
    if (path.roles.length < ROLE_LIMIT) path.roles.push(role);
    else path.moreRoles++;
  };
  const seen = new Set<string>();
  let userData = false;
  for (const [index, action] of actions.entries()) {
    const { event, type, target } = action;
    const path = key(target);
    const db = /^UpdateDatabase$/i.test(type);
    const user = /^UpdateUserData$/i.test(type);
    userData ||= user;
    const id = JSON.stringify([event, type, path]);
    if (seen.has(id)) warnings.push(`The mod tells the game to use “${shown(target)}” more than once in the same way.`);
    seen.add(id);
    const file = listed.get(path);
    if ((db || user || registersDll(action)) && !file) warnings.push(`The mod tells the game to use “${shown(target)}”, but that file is not in its list of files, so the game may not find it.`);
    if (db && !/\.(xml|sql)$/i.test(target)) warnings.push(`“${shown(target)}” is meant to change the game’s data, but it is not an .xml or .sql file.`);
    if (!file) continue;
    addRole(file, `${db ? 'Changes the game’s data' : user ? 'Changes the game’s saved settings' : registersDll(action) ? 'Replaces the game’s program file' : shown(type)} (step ${index + 1})`);
    file.updatesDatabase ||= db;
    file.updatesUserData ||= user;
  }

  let scripts = 0;
  for (const [index, { type, file }] of entries.entries()) {
    const path = key(file);
    const map = /^(Map|MapScript)$/i.test(type);
    const addin = /^InGameUIAddin$/i.test(type);
    const problems: string[] = [];
    if (addin && type !== 'InGameUIAddin') problems.push(`Its kind is written “${shown(type)}”. The game may not see it: the word must be InGameUIAddin, with the same capitals.`);
    if (addin && basename(file).startsWith('._')) problems.push('This is a leftover file, not a real part of the mod. The real one has the same name without “._” in front.');
    if (addin && !/\.(lua|xml)$/i.test(file)) problems.push('It should be a Lua or XML file, and it is not.');
    const target = listed.get(path);
    if (!target) {
      problems.push('No file in the mod’s list has this path.');
      if (addin && !path.includes('/')) {
        const candidates = byName.get(path) ?? [];
        if (candidates.length > 1) problems.push('Several files have this name, so it is not clear which one is meant.');
        for (const candidate of candidates.slice(0, MATCH_LIMIT)) {
          const flag = candidate.importIntoVFS;
          problems.push(`It may mean “${shown(candidate.path)}”${flag === null ? '' : flag ? ', which the game can find by its name alone' : ', but the game cannot find that one by its name alone'}.`);
        }
        if (candidates.length > MATCH_LIMIT) problems.push(`And ${candidates.length - MATCH_LIMIT} more.`);
      }
    } else {
      addRole(target, addin ? 'Started by the game, as a screen or script' : map ? (/script/i.test(type) ? 'A map script in game setup' : 'A map in game setup') : shown(type));
      if (target.updatesDatabase) problems.push('The mod also uses this file to change the game’s data, which is unusual.');
    }
    if (problems.length) {
      // Past the limit the warning is counted, not listed, so nothing points at it.
      if (warnings.length < WARNING_LIMIT) sources[index]!.warningIndex = warnings.length;
      warnings.push(`The mod ${map ? 'offers the map' : 'asks the game to start'} “${shown(file)}”, and that may not work. ${problems.join(' ')}`);
    } else if (!map && path.endsWith('.lua')) scripts++;
    if (!map && path.endsWith('.xml')) {
      const lua = listed.get(path.slice(0, -4) + '.lua');
      if (lua) addRole(lua, `Probably goes with ${shown(file)}`);
    }
  }
  if (warnings.length > WARNING_LIMIT) {
    const more = warnings.splice(WARNING_LIMIT).length;
    warnings.push(`And ${plural(more, 'more warning', 'more warnings')} of these kinds.`);
  }
  for (const path of listed.values()) {
    for (const file of path.files) {
      file.roles.push(...path.roles, ...(path.moreRoles ? [`and ${plural(path.moreRoles, 'more use', 'more uses')}`] : []));
      file.updatesDatabase = path.updatesDatabase;
      file.updatesUserData = path.updatesUserData;
    }
  }
  for (const file of files) {
    if (file.kind === 'map') file.roles.push('A map you can add to a mod of your own');
    if (file.kind === 'save') file.roles.push('A saved game');
    if (file.kind === 'dll' && !file.roles.length) file.roles.push('A program file the mod does not tell the game to use');
    if (file.kind === 'lua' && !file.roles.length) file.roles.push(file.importIntoVFS
      ? 'A script other files can load. This report cannot tell what starts it' : 'A script. This report cannot tell what starts it');
    if (!file.roles.length) file.roles.push(file.importIntoVFS ? 'Other files can use it by its name' : 'Nothing in the description says what uses it');
  }
  const notes: string[] = [];
  const dlls = actions.filter(registersDll).map(action => action.target);
  if (dlls.length) {
    warnings.push(`This mod replaces the game’s own program file (with ${dlls.slice(0, MATCH_LIMIT).map(shown).join(', ')}). Only one mod that does this can be on at a time. 5CAM cannot make such a mod, so some of what this one does cannot be copied with 5CAM.`);
  } else if (counts.dll) notes.push('The mod has a program file (.dll), but does not tell the game to use it.');
  if (actions.some((a) => /^UpdateDatabase$/i.test(a.type))) {
    const distinct = new Set(actions.filter(a => /^UpdateDatabase$/i.test(a.type)).map(a => key(a.target))).size;
    notes.push(`${plural(distinct, 'file changes', 'files change')} the game’s data: its items, numbers or texts. 5CAM can make changes of this kind, but it cannot open ${distinct === 1 ? 'this file' : 'these files'} for you to edit.`);
  }
  if (userData) notes.push('The mod also changes the settings the game keeps for you. 5CAM cannot make that kind of change.');
  if (counts.lua) notes.push(`The mod has ${plural(counts.lua, 'script', 'scripts')}${counts.lua === 1 ? '' : '. Some may only be helpers for others'}. 5CAM writes small scripts of its own for a few effects, and takes in no others but map scripts and their helpers.`);
  if (scripts) notes.push(`The game starts ${plural(scripts, 'script', 'scripts')} of the mod while you play. ${scripts === 1 ? 'It' : 'They'} may use other files too.`);
  const addsScripts = entries.some(e => !/^(Map|MapScript)$/i.test(e.type));
  if (addsScripts) notes.push('The mod adds screens or scripts of its own to the game. 5CAM cannot take these in.');
  if (counts.map) notes.push(`The mod has ${plural(counts.map, 'map file', 'map files')}. You can add ${counts.map === 1 ? 'it' : 'them'} to a mod of your own, under Maps and media.${addsScripts ? ` If ${counts.map === 1 ? 'it is a scenario’s, only the map comes along: its' : 'they are a scenario’s, only the maps come along: the'} wars, religions and rules are often in the mod’s scripts, which stay behind.` : ''}`);
  if (entries.some(e => /^MapScript$/i.test(e.type))) notes.push('The mod has a map script. You can add it to a mod of your own, under Maps and media.');
  if (counts.save) notes.push('The mod has saved games in it. 5CAM cannot use them.');
  if (counts.art) notes.push('The mod has pictures or 3D models. To use one of its .dds pictures as an icon or picture in 5CAM, turn it into a PNG with another program first.');
  if (counts.audio) notes.push(`The mod has ${plural(counts.audio, 'audio file', 'audio files')}. 5CAM takes WAV, MP3 and Ogg Vorbis recordings, for example for a civilization, a wonder or a Great Work.`);
  if (!notes.length) notes.push('This file does not say what the mod does in the game.');
  return notes;
}

export interface InspectedMod {
  file: string;
  inspection: ModinfoInspection;
}

/** A mod's own text on one line, for its place among other words: without the game's codes, a line break as a space. */
export const oneLine = (text: string): string => readableText(text).replace(/\n+/g, ' ');

/** The versions a mod's `<Blocks>` names, in words after its name; "" for all of them (999 stands for "any"). */
export function blockedVersions({ min, max }: { min: number; max: number }): string {
  const from = min > 1;
  const to = max < 999;
  if (from && to) return min === max ? ` (version ${min})` : ` (versions ${min} to ${max})`;
  return from ? ` (from version ${min})` : to ? ` (up to version ${max})` : '';
}

/** Compare declarations only. No file is loaded or hashed here. */
export function compareInspections(mods: InspectedMod[]): string[] {
  const warnings: string[] = [];
  const groups = new Map<string, InspectedMod[]>();
  for (const [index, mod] of mods.entries()) {
    // Unknown IDs are independent, even when the titles match.
    const identity = cleanGuid(mod.inspection.id ?? '') || `unknown-${index}`;
    if (!groups.has(identity)) groups.set(identity, []);
    groups.get(identity)!.push(mod);
  }
  const named = ({ file, inspection }: InspectedMod) => (inspection.name ? `${oneLine(inspection.name)} (${file})` : file);
  // One line for two mods, whichever of them names the other.
  const pairs = new Set<string>();
  for (const [identity, copies] of groups) for (const mod of copies) for (const block of mod.inspection.modBlocks ?? []) {
    const other = cleanGuid(block.id);
    const pair = [identity, other].sort().join();
    const blocked = other === identity ? undefined : groups.get(other)?.find(({ inspection: { version } }) => version === null || (version >= block.min && version <= block.max));
    if (!blocked || pairs.has(pair)) continue;
    pairs.add(pair);
    warnings.push(`${named(mod)} cannot be used with ${named(blocked)}: the game does not let you turn on both.`);
  }
  const providers: string[] = [];
  const imports = new Map<string, { owners: Set<string>; labels: Set<string>; hashes: Set<string> }>();
  for (const [identity, copies] of groups) {
    const labels = copies.map(named);
    if (copies.length > 1) {
      const versions = copies.map(({ inspection }, i) => `${labels[i]} (${inspection.version === null ? 'no version given' : `version ${inspection.version}`})`);
      warnings.push(`These are copies of the same mod. Turn on only one of them: ${versions.join(', ')}.`);
    }
    const registered = labels.filter((_, i) => copies[i]!.inspection.actions?.some(registersDll));
    if (registered.length) providers.push(registered.join(' or '));
    // Keep hashes from every version, but only compare across distinct IDs.
    for (const [index, { inspection }] of copies.entries()) {
      for (const item of inspection.files ?? []) {
        if (!item.importIntoVFS || !item.md5 || !/^[a-f0-9]{32}$/i.test(item.md5)) continue;
        const name = basename(item.path);
        if (!imports.has(name)) imports.set(name, { owners: new Set(), labels: new Set(), hashes: new Set() });
        const shared = imports.get(name)!;
        shared.owners.add(identity);
        shared.labels.add(labels[index]!);
        shared.hashes.add(item.md5.toLowerCase());
      }
    }
  }
  if (providers.length > 1) warnings.push(`More than one of these mods replaces the game’s own program file. Turn on only one of them: ${providers.join(', ')}.`);
  for (const [name, { owners, labels, hashes }] of imports) {
    if (owners.size > 1 && hashes.size > 1) {
      warnings.push(`These mods each have a different file named ${name}: ${[...labels].join(', ')}. They may clash when more than one is on.`);
    }
  }
  return warnings;
}
