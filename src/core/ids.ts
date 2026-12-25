/**
 * Identifier helpers: Civ V database type names, text keys and mod GUIDs.
 *
 * Civ V identifies everything by SCREAMING_SNAKE type strings
 * (CIVILIZATION_ATLANTIS, UNIT_SKY_FORTRESS, TXT_KEY_...). These are derived
 * from the user's display names so the user never has to type one.
 */

import { type ModComponent, isNew, isTweak, kindOf } from './types';
import { foldText } from './vendor/modules/text-fold';

/** What a name gives a Type. */
interface NameParts {
  /** Its letters A to Z and digits, with letters such as ø, ł and ß spelled out (Øresund: ORESUND); '' for none. */
  spelled: string;
  /** Whether something in it that tells it from other names (a letter of another alphabet, a digit, an emoji) is not in `spelled`. */
  lost: boolean;
  /** The same without spelling those letters out (Øresund: RESUND), as every name was read up to 0.6.1. */
  plain: string;
  /** Whether `plain` left out anything that tells the name from others. */
  plainLost: boolean;
}

/**
 * Names already read. Every check of a pass asks for the Types of many items, so a large project asked for
 * the same few hundred names hundreds of thousands of times. The answer depends on the name alone, so it never goes
 * stale; the store is emptied when full, so a long session of typing cannot grow it without end.
 */
const known = new Map<string, NameParts>();
const MAX_KNOWN = 20_000;
const LONGEST_KEPT_NAME = 200;

function partsOf(displayName: string): NameParts {
  const have = known.get(displayName);
  if (have) return have;
  const made = readName(displayName);
  if (displayName.length <= LONGEST_KEPT_NAME) {
    if (known.size >= MAX_KNOWN) known.clear();
    known.set(displayName, made);
  }
  return made;
}

/** Apostrophes, and the letters written like one (Hawaiʻi): they vanish rather than split words. */
const APOSTROPHES = /['’]|(?=[\u02b0-\u02ff])\p{Lm}/gu;
/** A letter, digit or picture (emoji, star) of no use in a Type. Signs such as ® and the marks between words tell no two names apart. */
const TELLING = /(?![\0-\u00bf\u02b0-\u02ff])[\p{L}\p{N}\p{So}]/u;

function readName(displayName: string): NameParts {
  const words = (text: string, apostrophes: RegExp) =>
    text
      .replace(apostrophes, '')
      .replace(/[^A-Za-z0-9]+/g, '_')
      .replace(/^_+|_+$/g, '')
      .toUpperCase();
  const accentsOff = displayName.normalize('NFKD').replace(/[\u0300-\u036f]/g, '');
  const spelled = foldText(displayName, { transliterate: true, foldCase: false });
  return { spelled: words(spelled, APOSTROPHES), lost: TELLING.test(spelled), plain: words(accentsOff, /['’]/g), plainLost: TELLING.test(accentsOff) };
}

/** Whether names are read as up to 0.6.1 for now ({@link withNamesAsBefore}). */
let asBefore = false;

/**
 * Runs `work` with every name read as 5CAM read it up to 0.6.1: for reading a project saved then, whose links hold the
 * Types those versions made. Only for the step to format 16 (migrate.ts, migrateFormat16.ts, unnamedTypes.ts). `work` must not wait for anything.
 */
export function withNamesAsBefore<T>(work: () => T): T {
  const outer = asBefore;
  asBefore = true;
  try {
    return work();
  } finally {
    asBefore = outer;
  }
}

/** The part of a Type a name makes, or '' for one with no letter or digit the game can use. */
const usableFragment = (displayName: string): string => (asBefore ? partsOf(displayName).plain : partsOf(displayName).spelled);

/** Whether a name has a letter that can be written with A to Z (é, ø and ß too) or a digit to make a Type from. "Unnamed" has: only {@link toTypeFragment}'s stand-in looks like it. */
export function hasTypeFragment(displayName: string): boolean {
  return usableFragment(displayName) !== '';
}

/**
 * A name already made for the game (an item's frozen one, a Type), or the name of something nothing freezes (a map, a
 * recording), in letters A to Z, digits and underscores; UNNAMED when nothing is left. It never changes what it makes:
 * mods already exported have it. An item's display name goes through {@link dbFragment}.
 */
export function toTypeFragment(text: string): string {
  return partsOf(text).plain || 'UNNAMED';
}

/** What {@link standInFragment} starts with: no Type of the game has the word there, so an id that reads like a game name cannot meet one. */
const STAND_IN = 'ID';

/**
 * The mark of an item whose name does not fit in a Type (Москва, 日本帝国, “!!!”): made from the item's own id, so it
 * is as unique as the id, stays when the name is retyped in another alphabet, and with its kind in front still says
 * what it is (UNIT_ID_K3J9X2AB). After what the name does give when only some of it is lost (“Рыцарь 1”:
 * UNIT_1_ID_K3J9X2AB), so “Лучник 1” is another unit. The name itself shows in the game as typed. An id made by hand or by another tool
 * may hold other characters or be long, and two such ids could read alike once cleaned, so it is hashed instead.
 */
function standInFragment(id: string): string {
  return `${STAND_IN}_${/^[a-z0-9]{1,12}$/.test(id) ? id.toUpperCase() : shortHash(id)}`;
}

/** FNV-1a, 64 bits in letters and digits: the same text gives the same mark on every machine and in every session. */
function shortHash(text: string): string {
  let hash = 0xcbf29ce484222325n;
  for (const byte of new TextEncoder().encode(text)) hash = BigInt.asUintN(64, (hash ^ BigInt(byte)) * 0x100000001b3n);
  return hash.toString(36).toUpperCase();
}

/** An item's fragment while no export has fixed it: its name's, with the item's mark where the name does not fit whole. */
function liveFragment({ id, name }: NamedItem): string {
  const fragment = usableFragment(name);
  if (!fragment) return standInFragment(id);
  return !asBefore && partsOf(name).lost ? `${fragment}_${standInFragment(id)}` : fragment;
}

/**
 * The fragment of a name that has no id behind it (a map, a map folder, a recording's file), among the names it must
 * differ from, in the project's order. Of names that read alike because letters were left out, one keeps the plain
 * fragment, as mods already exported have it (one with nothing left out, else the first); each other gets a mark made
 * from the name.
 */
export function fragmentAmong(name: string, all: readonly string[]): string {
  const fragment = toTypeFragment(name);
  const lost = (n: string) => partsOf(n).plainLost || !partsOf(n).plain;
  if (!lost(name)) return fragment;
  const alike = all.filter((n) => n !== '' && toTypeFragment(n) === fragment);
  const keeps = alike.find((n) => !lost(n)) ?? alike[0];
  if (keeps === undefined || keeps === name) return fragment;
  return `${partsOf(name).plain ? `${fragment}_` : ''}${STAND_IN}_${shortHash(name)}`;
}

/** A name as two names are compared: by what the game's names keep of it, or as typed when they would not keep it all. */
export function comparableName(name: string): string {
  return partsOf(name).lost ? name.trim().toLowerCase() : usableFragment(name) || name.trim().toLowerCase();
}

const KIND_PREFIX = {
  civilization: 'CIVILIZATION',
  leader: 'LEADER',
  trait: 'TRAIT',
  unit: 'UNIT',
  unitClass: 'UNITCLASS',
  building: 'BUILDING',
  buildingClass: 'BUILDINGCLASS',
  improvement: 'IMPROVEMENT',
  build: 'BUILD',
  resource: 'RESOURCE',
  technology: 'TECH',
  era: 'ERA',
  promotion: 'PROMOTION',
  policy: 'POLICY',
  belief: 'BELIEF',
  gameSpeed: 'GAMESPEED',
  handicap: 'HANDICAP',
  project: 'PROJECT',
  cityState: 'MINOR_CIV',
  // A Great Work's Type shares the GREAT_WORK_ prefix (and the game's one map of names) with its four classes and three
  // slots; a work named like one of them is refused as a name the game already has (schema/catalog.ts).
  greatWork: 'GREAT_WORK',
  religion: 'RELIGION',
  process: 'PROCESS',
  concept: 'CONCEPT',
  unitCombat: 'UNITCOMBAT',
  goodyHut: 'GOODY',
  // A reward is LEAGUE_REWARD_, not the game's LEAGUE_PROJECT_REWARD_, so no project of this mod
  // ("Reward …") can take a reward's name in the game's one map of names.
  victory: 'VICTORY',
  victoryAward: 'SMALLAWARD',
  resolution: 'RESOLUTION',
  leagueSession: 'LEAGUE_SPECIAL_SESSION',
  leagueName: 'LEAGUE_NAME',
  leagueProject: 'LEAGUE_PROJECT',
  leagueReward: 'LEAGUE_REWARD',
  // A leaning of every computer player: a strategy whose name the game's code does not know.
  // Neither ECONOMICAISTRATEGY_ nor MILITARYAISTRATEGY_: the one name serves both tables (aiLeanings.ts).
  aiLeaning: 'AISTRATEGY',
  // A new flavor: FLAVOR_<prefix>_<name>.
  flavor: 'FLAVOR',
  // Rows of another mod's list: no row of its own, so no Type is written; the name only keys its file.
  otherModList: 'OTHERMODLIST',
  color: 'COLOR',
  playerColor: 'PLAYERCOLOR',
} as const;

export type TypeKind = keyof typeof KIND_PREFIX;

/** The game table each kind of Type is a row of. */
export const TYPE_KIND_TABLE: Record<TypeKind, string> = {
  civilization: 'Civilizations',
  leader: 'Leaders',
  trait: 'Traits',
  unit: 'Units',
  unitClass: 'UnitClasses',
  building: 'Buildings',
  buildingClass: 'BuildingClasses',
  improvement: 'Improvements',
  build: 'Builds',
  resource: 'Resources',
  technology: 'Technologies',
  era: 'Eras',
  promotion: 'UnitPromotions',
  policy: 'Policies',
  belief: 'Beliefs',
  gameSpeed: 'GameSpeeds',
  handicap: 'HandicapInfos',
  project: 'Projects',
  cityState: 'MinorCivilizations',
  greatWork: 'GreatWorks',
  religion: 'Religions',
  process: 'Processes',
  concept: 'Concepts',
  unitCombat: 'UnitCombatInfos',
  goodyHut: 'GoodyHuts',
  victory: 'Victories',
  victoryAward: 'SmallAwards',
  resolution: 'Resolutions',
  leagueSession: 'LeagueSpecialSessions',
  leagueName: 'LeagueNames',
  leagueProject: 'LeagueProjects',
  leagueReward: 'LeagueProjectRewards',
  aiLeaning: 'AIEconomicStrategies',
  flavor: 'Flavors',
  // No table of the game's: it mints no Type (mintedTypes).
  otherModList: '',
  color: 'Colors',
  playerColor: 'PlayerColors',
};

/**
 * Normalise a user-entered project prefix into a clean SCREAMING_SNAKE fragment
 * (e.g. "mfm", "MFM_", " mfm " → "MFM"), or "" when blank. A project-wide prefix is
 * inserted after the kind word so every generated Type/text key/atlas is
 * namespaced — UNIT_MFM_LANTERNS, PROMOTION_MFM_RAIN_COAT — which keeps
 * a mod's identifiers from clashing with the base game or other mods. The word
 * "Unnamed" is no prefix: mods already exported with it were written without
 * one, and writing it now would change every Type in them (validation says so).
 */
export function normalizeTypePrefix(prefix: string | undefined): string {
  if (!prefix || !prefix.trim()) return '';
  const frag = usableFragment(prefix);
  return frag === 'UNNAMED' ? '' : frag;
}

/** Insert a normalised prefix in front of a fragment, or pass it through when blank. */
function joinPrefix(prefix: string | undefined, fragment: string): string {
  const p = normalizeTypePrefix(prefix);
  return p ? `${p}_${fragment}` : fragment;
}

export function typeName(kind: TypeKind, displayName: string, prefix?: string): string {
  return `${KIND_PREFIX[kind]}_${joinPrefix(prefix, toTypeFragment(displayName))}`;
}

/** What a Type is made from: a name, the name an export fixed, and the id that tells it apart when the name does not fit in a Type. */
export interface NamedItem {
  id: string;
  name: string;
  dbName?: string | undefined;
}

/**
 * The stable database fragment for a component: its frozen `dbName` if it has
 * one, otherwise derived live from its display name (the state of an item never
 * exported), with a mark from its id where the name has letters no Type can
 * hold ({@link standInFragment}). `toTypeFragment` is
 * idempotent on an already-clean fragment, so a stored `dbName` passes through
 * unchanged. An optional project `prefix` is namespaced in front of the fragment.
 */
export function dbFragment(c: NamedItem, prefix?: string): string {
  const frozen = c.dbName?.trim();
  const base = frozen ? toTypeFragment(frozen) : liveFragment(c);
  return joinPrefix(prefix, base);
}

/**
 * A component's full database `Type` for the given kind, honouring its stable
 * `dbName` and an optional project `prefix`. Use this everywhere a component's
 * own (or a referenced component's) identifier is needed, in place of
 * `typeName(kind, c.name)`, so renaming the display label never moves the
 * identity and a project prefix is applied consistently.
 */
export function componentTypeName(kind: TypeKind, c: NamedItem, prefix?: string): string {
  return `${KIND_PREFIX[kind]}_${dbFragment(c, prefix)}`;
}

/** A civilization's leader and unique ability, as {@link leaderTypeName} and {@link traitTypeName} read them. */
interface CivIdentity {
  id: string;
  name: string;
  ext: { leader: { name: string; dbName?: string | undefined }; ability: { name: string; dbName?: string | undefined } };
}

/** The leader as an item of its own to name: it has no id, so the civilization's stands in. */
export function leaderIdentity(civ: Pick<CivIdentity, 'id' | 'ext'>): NamedItem {
  return { id: civ.id, name: civ.ext.leader.name, dbName: civ.ext.leader.dbName };
}

/**
 * The unique ability as an item of its own to name: "<Civ> Trait" while it is unnamed. A civilization's name with no
 * letter A to Z or digit is left out of that, or every such civilization's ability would be called TRAIT.
 */
export function abilityIdentity(civ: CivIdentity): NamedItem {
  const { name, dbName } = civ.ext.ability;
  return { id: civ.id, name: name || (hasTypeFragment(civ.name) ? `${civ.name} Trait` : ''), dbName };
}

/**
 * A civilization's leader database `Type` (LEADER_…), from the leader's stable
 * `dbName` if frozen, else its display name. The leader is a separate
 * identity from the civ, so it has its own derivation.
 */
export function leaderTypeName(civ: Pick<CivIdentity, 'id' | 'ext'>, prefix?: string): string {
  return typeName('leader', dbFragment(leaderIdentity(civ)), prefix);
}

/**
 * A civilization's unique-ability database `Type` (TRAIT_…), from the trait's
 * stable `dbName` if frozen, else its display name — falling back to
 * "<Civ> Trait" when the ability is unnamed.
 */
export function traitTypeName(civ: CivIdentity, prefix?: string): string {
  return typeName('trait', dbFragment(abilityIdentity(civ)), prefix);
}

/** TXT_KEY for a given type name and optional suffix, e.g. txtKey('CIVILIZATION_FOO', 'DESC'). */
export function txtKey(typeOrFragment: string, suffix?: string): string {
  return `TXT_KEY_${typeOrFragment}${suffix ? '_' + suffix : ''}`;
}

/**
 * Atlas names, e.g. ATLAS_CIVILIZATION_FOO. A second atlas for the same Type
 * (a civ's alpha symbol, a unit's flag) takes a `variant` after a double
 * underscore — ATLAS_CIVILIZATION_FOO__ALPHA — which no Type fragment can
 * contain, so it can never equal the atlas of a component named "Foo Alpha".
 */
export function atlasName(forType: string, variant?: string): string {
  return variant ? `ATLAS_${forType}__${variant}` : `ATLAS_${forType}`;
}

/**
 * Random v4 GUID in the uppercase, braceless format .modinfo files use.
 * Pure-JS so it runs in both the Electron main process and the renderer.
 */
export function newGuid(rng: () => number = Math.random): string {
  const hex = '0123456789ABCDEF';
  let out = '';
  for (let i = 0; i < 36; i++) {
    if (i === 8 || i === 13 || i === 18 || i === 23) {
      out += '-';
    } else if (i === 14) {
      out += '4';
    } else if (i === 19) {
      out += hex[8 + Math.floor(rng() * 4)];
    } else {
      out += hex[Math.floor(rng() * 16)];
    }
  }
  return out;
}

/** Short random id for project-internal references (components, assets). */
export function newLocalId(): string {
  return Math.random().toString(36).slice(2, 10);
}

/**
 * The file-name fragment for a component, from its frozen database fragment
 * (not its display name), so renaming the label never moves its files and two
 * components get the same file name only when they have the same Type. Words
 * keep their underscores ("Sky_Fortress"), so "Iron Works" (IRON_WORKS) and
 * "IronWorks" (IRONWORKS) stay apart even on a case-insensitive file system.
 * The project prefix is left out: every file of the mod shares it.
 */
export function fileFragment(c: NamedItem): string {
  return dbFragment(c)
    .split('_')
    .map((w) => w.charAt(0) + w.slice(1).toLowerCase())
    .join('_');
}

/** One database Type a component adds to the game, and the table it is a row of. */
export interface MintedType {
  kind: TypeKind;
  table: string;
  type: string;
  /** What it is, for messages ("leader", "unit class"); absent for the component's own Type. */
  what?: string | undefined;
}

/** A new civilization's two `Colors` rows, named as the game's own are: the emblem's, and the flag and border background's. */
export function playerColorNames(frag: string): { icon: string; background: string } {
  return { icon: `COLOR_PLAYER_${frag}_ICON`, background: `COLOR_PLAYER_${frag}_BACKGROUND` };
}

/**
 * Every Type a component adds as a new row: its own, plus the leader, ability,
 * colours, class or build action it brings along. Each must be new to the game
 * and to the project, since each of these tables has a unique Type column.
 * Tweaks add none (they edit base rows).
 */
export function mintedTypes(c: ModComponent, prefix?: string): MintedType[] {
  if (isTweak(c)) return [];
  const kind = kindOf(c);
  // Rows of another mod's list add rows to another mod's table only, no Type of their own.
  if (!(kind in KIND_PREFIX) || kind === 'otherModList') return [];
  const own = (k: TypeKind, what?: string): MintedType => ({ kind: k, table: TYPE_KIND_TABLE[k], type: componentTypeName(k, c, prefix), what });
  const out: MintedType[] = [own(kind as TypeKind)];
  if (isNew(c, 'civilization')) {
    out.push({ kind: 'leader', table: 'Leaders', type: leaderTypeName(c, prefix), what: 'leader' });
    out.push({ kind: 'trait', table: 'Traits', type: traitTypeName(c, prefix), what: 'unique ability' });
    out.push(own('playerColor', 'player colour'));
    const colors = playerColorNames(dbFragment(c, prefix));
    out.push({ kind: 'color', table: 'Colors', type: colors.background, what: 'primary colour' });
    out.push({ kind: 'color', table: 'Colors', type: colors.icon, what: 'secondary colour' });
  } else if (isNew(c, 'unit') && c.ext.availability.mode !== 'unique') {
    out.push(own('unitClass', 'unit class'));
  } else if (isNew(c, 'building') && c.ext.availability.mode !== 'unique') {
    out.push(own('buildingClass', 'building class'));
  } else if (isNew(c, 'improvement')) {
    out.push(own('build', 'build action'));
  }
  return out;
}

/**
 * Every Type a link may name an item by: those it makes ({@link mintedTypes}), and the class of a unique unit or building. It
 * makes none, but a box that gives an item of a class ("Free building in every city") keeps the one it was set to.
 */
export function linkedTypes(c: ModComponent, prefix?: string): MintedType[] {
  const kind = isNew(c, 'unit') ? 'unitClass' : isNew(c, 'building') ? 'buildingClass' : undefined;
  const made = mintedTypes(c, prefix);
  return !kind || made.some((m) => m.kind === kind) ? made : [...made, { kind, table: TYPE_KIND_TABLE[kind], type: componentTypeName(kind, c, prefix), what: kind === 'unitClass' ? 'unit class' : 'building class' }];
}

/** What tells this mod's names from another mod's where the prefix cannot (two mods may share one): the first 8 characters of its mod id. */
export function modMark(guid: string): string {
  return guid.replace(/[^A-Za-z0-9]/g, '').slice(0, 8).toUpperCase() || 'MOD';
}

/** The longest name {@link ownFileName} keeps whole: with the MODS folder and the mod's own in front, within the 260 characters Windows gives a path. */
const LONGEST_FILE_STEM = 80;

/**
 * The name of every file the export makes that the game finds by its bare name (pictures, scenes, fonts, sounds, maps)
 * or runs (Lua), without its ending: `FC_<mod mark>_<name>`. All active mods share those names, so without the mark one mod's
 * picture would show in another. It depends on the mod id and the item's Type only, so it is the same at every export.
 * Models, scenes and supporting files under Maps and media keep the names they came with: they name each other.
 */
export function ownFileName(guid: string, name: string): string {
  const letters = [...name];
  const short = letters.length > LONGEST_FILE_STEM ? `${letters.slice(0, LONGEST_FILE_STEM - 14).join('')}_${shortHash(name)}` : name;
  return `FC_${modMark(guid)}_${short}`;
}

/**
 * A safe file name fragment. Given a component (anything with a `name` and an
 * optional frozen `dbName`) it is {@link fileFragment} — "Sky_Fortress", from
 * the frozen Type — which is what every generated file name uses. Given a bare
 * string it sanitizes that text, e.g. "Sky Fortress" -> "SkyFortress".
 */
export function toFileFragment(source: string | NamedItem): string {
  if (typeof source !== 'string') return fileFragment(source);
  const cleaned = source
    .normalize('NFKD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[^A-Za-z0-9]+/g, ' ')
    .trim()
    .split(' ')
    .map((w) => w.charAt(0).toUpperCase() + w.slice(1))
    .join('');
  return cleaned || 'Unnamed';
}
