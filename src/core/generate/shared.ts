/**
 * Shared building blocks for the per-component generators.
 *
 * Each generator (civilization, unit, building, …) lives in its own file and
 * receives the same {@link Ctx}: a scratchpad that accumulates the text-key
 * registry, icon/image conversion jobs, warnings and plain-English explanations
 * across every component. The small SQL/XML helpers that more than one
 * generator needs also live here, so no generator has to import another.
 */

import { wholeHundredsNote } from '../wholeHundreds';
import type { AudioJob, KeptSoundscape } from './audio';
import type { TextShape, WrittenText } from '../languages';
import { sqlQuote } from '../emit/sql';
import { PICTURES, pictureSize, type PictureFit, type PictureKind } from '../art/pictures';
import { humanizeType, possessive, shortened } from '../format';
import { hasPluralName } from '../pluralName';
import { exclusiveUnitWords } from '../unitLimits';
import type { ModComponent, ModProject, UnitTrainingLimit, ValidationIssue } from '../types';
import { atlasName, componentTypeName, leaderTypeName, ownFileName, traitTypeName } from '../ids';
import {
  ATLAS_SIZES,
  BASE_CIVILIZATIONS,
  britishSpelling,
  FLAVOR_NAMES,
  ERAS,
  GREAT_WORK_SLOT_TYPES,
  MAJOR_CIV_APPROACHES,
  REGION_TYPES,
  RESOURCE_CLASSES,
  SPECIALIST_TYPES,
  TECHNOLOGIES,
  TERRAIN_TYPES,
  YIELD_TYPES,
} from '../schema/civ5data';
import { BUILDING_BY_TYPE } from '../schema/catalog';
import { columnLabel, columnWords, shownNumber, type ColumnChoices, type ColumnNumberSpec, type NumberUnits } from '../schema/tableFields';
import { choiceLabel } from '../schema/childTables';
import { classAsWritten, itemView, ownItemOfType, ownTypeName, uniqueClassNote, type ItemViewContext } from '../itemView';
import {
  DB_BELIEFS,
  DB_BUILDING_CLASSES,
  DB_BUILDINGS,
  DB_CIVILIZATIONS,
  DB_FEATURES,
  DB_FIXED_ROWS,
  DB_FLAVORS,
  DB_GAME_SPEEDS,
  DB_HANDICAPS,
  DB_IMPROVEMENTS,
  DB_POLICIES,
  DB_POLICY_BRANCHES,
  DB_PROJECTS,
  DB_CITY_STATES,
  DB_PROMOTIONS,
  DB_RELIGIONS,
  DB_RESOURCES,
  DB_TRAITS,
  DB_UNIT_CLASSES,
  DB_UNITS,
  DB_VICTORIES,
  DB_RESOLUTIONS,
  DB_LEAGUE_SESSIONS,
  DB_LEAGUE_NAMES,
  DB_LEAGUE_PROJECTS,
  DB_LEAGUE_REWARDS,
  DB_BUILDS,
  DB_GREAT_WORKS,
  DB_PROCESSES,
  DB_UNIT_COMBATS,
} from '../schema/civ5db.generated';
import type { GameDataTable } from '../emit/xml';
import { writtenText } from '../gameText';
import { isNew, isTweak } from '../types';

interface IconJob {
  /** Atlas type name referenced from gameplay tables. */
  atlas: string;
  sizes: number[];
  /** DDS files are written as Art/<fileBase>_<size>.dds, the base with the mod's mark (ids.ts `ownFileName`). */
  fileBase: string;
  source:
    | { kind: 'asset'; assetId: string }
    | { kind: 'deriveWhite'; assetId: string }
    /** 5CAM's stand-in (art/standIn.ts); `white` for a symbol the game colours. */
    | { kind: 'placeholder'; white?: true };
  /** Component the art belongs to; set by the orchestrator. */
  componentId?: string;
  /**
   * Each size is a grid of this many cells, every one holding the icon (a game civilization's own symbol while its
   * icon stays the game's: it then shows at the civilization's own index, areas.ts `AreaIcon.fill`). Absent: one cell.
   */
  fill?: { perRow: number; perColumn: number } | undefined;
  /** A promotion's: each size gets the ground the game's own have there, unless the picture has one (art/promotionIcon.ts). */
  promotion?: true | undefined;
  /** Its small-image warning is validation's (a change's icon: validateTweak), so the build adds none. */
  sizeChecked?: true | undefined;
  /** The key of the picker its image comes from (`assets.<place>`), for Go to on the build's own warnings. */
  field?: string | undefined;
}

/**
 * A full picture of one of the kinds in art/pictures.ts (Dawn of Man, leader still, wonder, map, a Great Work's
 * painting), at its kind's size, or a painting's own (art/pictures.ts `pictureSize`).
 */
interface ImageJob {
  /** Which picture it is: its size, its warnings' words, its frame (art/pictures.ts) and its format (art/artFormat.ts). */
  kind: PictureKind;
  /** How a picture of another shape is made to the kind's (black bars or cropped; art/pictures.ts); `fit` for a painting, which keeps its own. */
  fit: PictureFit;
  assetId: string;
  /** Written as Art/<fileName> */
  fileName: string;
  width: number;
  height: number;
  /** Component the image belongs to; set by the orchestrator. */
  componentId?: string;
}

/**
 * The largest size each imported image is drawn at anywhere in the mod (its icons and pictures), by asset id: what the
 * build shrinks a big image to once (art/pictures.ts `shrinkKeepingShape`), and the editor's preview the same.
 */
export function largestDrawnSizes(mod: { iconJobs: readonly IconJob[]; imageJobs: readonly ImageJob[] }): Map<string, { w: number; h: number }> {
  const largest = new Map<string, { w: number; h: number }>();
  const drawnAt = (assetId: string, w: number, h: number) => {
    const was = largest.get(assetId);
    largest.set(assetId, { w: Math.max(was?.w ?? 0, w), h: Math.max(was?.h ?? 0, h) });
  };
  for (const job of mod.iconJobs) if (job.source.kind !== 'placeholder' && 'assetId' in job.source) drawnAt(job.source.assetId, Math.max(...job.sizes), Math.max(...job.sizes));
  for (const job of mod.imageJobs) drawnAt(job.assetId, job.width, job.height);
  return largest;
}

/**
 * A picture's export job at its kind's size (art/pictures.ts), or, for a kind that keeps its own shape (a painting),
 * at the size its imported picture (`imported`) is written at.
 */
export function pictureJob(kind: PictureKind, assetId: string, fileName: string, fit: PictureFit, imported?: { width: number; height: number }): ImageJob {
  const { width, height } = imported ? pictureSize(kind, imported.width, imported.height) : PICTURES[kind];
  return { kind, fit, assetId, fileName, width, height };
}

/**
 * A wonder picture's file name: `WonderSplash_<item>.dds` after the mod's mark. The game's own are WonderConcept<Name>.dds, so the prefix keeps
 * a new wonder named like a game one from replacing its picture.
 */
export const wonderSplashFile = (guid: string, item: string): string => `${ownFileName(guid, `WonderSplash_${item}`)}.dds`;

export interface GeneratedTextFile {
  /** Executed by a generated InGameUIAddin, never a database action. */
  gameplay?: boolean;
  path: string;
  content: string;
  updateDatabase: boolean;
  /** Imported into the game's files (a leader's scene file, which the game finds by its name), not run on the database. */
  importIntoVFS?: boolean | undefined;
  /** Component this file was generated for; absent for shared files (text, atlases). */
  componentId?: string;
}

export interface ExplainEntry {
  title: string;
  details: string[];
  /** Technical lines (database names, files, tables), folded under "Technical details" in the preview. */
  technical?: string[];
  /** Component this explanation describes; set by the orchestrator. */
  componentId?: string;
}

export interface GeneratedMod {
  pack?: ReturnType<typeof import('../packPlan').planPack>;
  /** Text files in the order their database updates must run. */
  files: GeneratedTextFile[];
  iconJobs: IconJob[];
  imageJobs: ImageJob[];
  audioJobs: AudioJob[];
  warnings: ValidationIssue[];
  explain: ExplainEntry[];
  /**
   * Every text GameText.xml writes, by its key, with its English and the item that wrote it: what the item's "Other
   * languages" tab lists and its translations are checked against (validate/translations.ts).
   */
  writtenTexts?: WrittenText[];
  /** Items whose generator stopped with an error: their texts are not all written (and not all in `writtenTexts`). */
  unwritten?: string[];
  /** Text keys added twice (see {@link TextConflict}); validation reports them as errors. */
  textConflicts?: TextConflict[];
  /**
   * Every text key GameText.xml inserts as a new row (not the game's texts it
   * rewrites, which it deletes first), with the component that added it.
   * Validation refuses one the game already has (validate/collisions.ts).
   */
  newTextKeys?: { tag: string; owner?: string | undefined }[];
  /** Of those, the keys the game finds by an SQL LIKE pattern (a leader's lines), checked by validate/collisions.ts. */
  likeKeys?: { tag: string; owner?: string | undefined }[];
}

/** A text key added twice: by two components, or by one with two different texts. The later text wins in GameText.xml. */
interface TextConflict {
  tag: string;
  /** Component that added the key first / second (absent for shared text). */
  firstOwner?: string | undefined;
  secondOwner?: string | undefined;
}

export interface TextRegistry {
  entries: Map<string, string>;
  /** The component that last added each key (absent for shared text). */
  owners: Map<string, string | undefined>;
  /** Component whose text is being added; the orchestrator sets it before each generator runs. */
  owner?: string | undefined;
  /** Every key added twice with a different owner or text — validation turns these into errors. */
  conflicts: TextConflict[];
  /**
   * Add a text under a key. `shape`: how its English is made from its box's words when not as they are (a leading line
   * break, friendly blanks, capitals), so a translation is written the same way (languages.ts `TextShape`).
   * A line break typed in a box is written as the game's own `[NEWLINE]`, a blank line as two, never as a raw break in
   * the file (docs/reference/game-code/encyclopedia-and-screens.md K4), as a translation's are.
   */
  add(tag: string, text: string, shape?: TextShape): string;
  /** Each key's shape, where it was added with one. */
  shapes: Map<string, TextShape>;
  /** Keys of the game's own text that {@link replace} rewrites: written as a delete and a new row. */
  replaced: Set<string>;
  /** Rewrite a text the game already has (a key its screens show directly), as `add` writes a new one. */
  replace(tag: string, text: string, shape?: TextShape): string;
  /** Keys of the names written as plurals (`Plurality` 2; core/pluralName.ts), in English and wherever the English stands in. */
  plural: Set<string>;
  /** Keys of the names, by the area they name (`leader` and `city` too): what a translation's Plurality goes by (languages.ts `translatedRow`). */
  names: Map<string, string>;
  /**
   * Keys the game finds with an SQL LIKE pattern rather than by name (a leader's line: Diplomacy_Responses' Response,
   * ChildColumnSpec `like`), which the collision pass checks against every other key and pattern.
   */
  like: Set<string>;
}

export function newTextRegistry(): TextRegistry {
  const entries = new Map<string, string>();
  const owners = new Map<string, string | undefined>();
  const registry: TextRegistry = {
    entries,
    owners,
    conflicts: [],
    replaced: new Set(),
    like: new Set(),
    plural: new Set(),
    names: new Map(),
    shapes: new Map(),
    replace(tag, text, shape) {
      registry.replaced.add(tag);
      return registry.add(tag, text, shape);
    },
    add(tag, words, shape) {
      const text = writtenText(words);
      if (shape) registry.shapes.set(tag, shape);
      else registry.shapes.delete(tag);
      if (entries.has(tag) && (owners.get(tag) !== registry.owner || entries.get(tag) !== text)) {
        registry.conflicts.push({ tag, firstOwner: owners.get(tag), secondOwner: registry.owner });
      }
      entries.set(tag, text);
      owners.set(tag, registry.owner);
      return tag;
    },
  };
  return registry;
}

/**
 * Under the heading of a new item's copied lists, when there are several: why many of the copies find no rows. They stay
 * on purpose, since another mod may give the base rows in any of them.
 */
export function emptyCopiesNote(base: string, lists: number): string[] {
  if (lists < 2) return [];
  return [`-- Each group of lines below copies one list. Where ${base} has no rows in a list, nothing is copied.\n-- Those groups stay here because another mod may give ${base} rows in that list.`];
}

/** Add a new item's name under a key, marked as a plural when the item says so. */
export function addItemName(ctx: Ctx, c: ModComponent, tag: string): string {
  if (hasPluralName(c)) ctx.text.plural.add(tag);
  ctx.text.names.set(tag, c.area);
  return ctx.text.add(tag, c.name);
}

export { FIVE_CAM_STAMP } from '../emit/sql';

export interface Ctx {
  project: ModProject;
  pack?: GeneratedMod['pack'];
  /** Project-wide identifier prefix (normalised; '' when none), applied to every generated Type. */
  prefix: string;
  text: TextRegistry;
  atlasTables: GameDataTable; // IconTextureAtlases rows accumulate here
  iconJobs: IconJob[];
  imageJobs: ImageJob[];
  audioJobs: AudioJob[];
  /** Game soundscapes a change stands in for, whose other sounds it keeps (generate/audio.ts addAmbience). */
  keptSoundscapes: KeptSoundscape[];
  warnings: ValidationIssue[];
  explain: ExplainEntry[];
  /**
   * The columns (`Table.Column`) the preview has worded for the component being generated: the one formatter
   * ({@link columnChangeWords}) records each, and the orchestrator (generate/index.ts) words every column the
   * component sets that no line of its generator did. Reset per component.
   */
  worded?: Set<string> | undefined;
}

/** Register an icon atlas. `name`: its files' name, given the mod's mark here for every icon (ids.ts `ownFileName`). */
export function addIconAtlas(ctx: Ctx, opts: { atlas: string; sizes: number[]; name: string; source: IconJob['source']; fill?: IconJob['fill']; promotion?: boolean; sizeChecked?: true; field?: string }): string {
  const fileBase = ownFileName(ctx.project.properties.guid, opts.name);
  for (const size of opts.sizes) {
    ctx.atlasTables.rows.push({
      Atlas: opts.atlas,
      IconSize: size,
      Filename: `${fileBase}_${size}.dds`,
      IconsPerRow: opts.fill?.perRow ?? 1,
      IconsPerColumn: opts.fill?.perColumn ?? 1,
    });
  }
  ctx.iconJobs.push({
    atlas: opts.atlas,
    sizes: opts.sizes,
    fileBase,
    source: opts.source,
    ...(opts.fill ? { fill: opts.fill } : {}),
    ...(opts.promotion ? { promotion: true as const } : {}),
    ...(opts.sizeChecked ? { sizeChecked: true as const } : {}),
    ...(opts.field ? { field: opts.field } : {}),
  });
  return fileBase;
}

/**
 * Register the standard portrait icon atlas for a component built from an
 * imported asset, and point its row at it by setting the IconAtlas/PortraitIndex
 * overrides. Returns the atlas name. Shared by every cloned-row generator
 * (building, improvement, resource, …) that exposes a single portrait icon.
 */
export function addPortraitIcon(
  ctx: Ctx,
  opts: { type: string; name: string; assetId: string; overrides: Record<string, string | number | boolean | null>; promotion?: boolean }
): string {
  const atlas = atlasName(opts.type);
  addIconAtlas(ctx, { atlas, sizes: ATLAS_SIZES.standard, name: opts.name, source: { kind: 'asset', assetId: opts.assetId }, ...(opts.promotion ? { promotion: true } : {}) });
  opts.overrides.IconAtlas = atlas;
  opts.overrides.PortraitIndex = 0;
  return atlas;
}

/** Resolve a linked civilization component id to its database Type, or null. */
export function resolveCivType(ctx: Ctx, componentId: string | null): string | null {
  if (!componentId) return null;
  const civ = ctx.project.components.find((c) => c.id === componentId && isNew(c, 'civilization'));
  return civ ? componentTypeName('civilization', civ, ctx.prefix) : null;
}

/** "+2 culture" from a (YIELD_*, amount) pair, for explain/summary sentences. */
export function describeYield(yieldType: string, amount: number): string {
  return `${amount >= 0 ? '+' : ''}${amount} ${humanizeType(yieldType, 'YIELD_')}`;
}

/**
 * Every Type the game names, Type → the name a player sees ("UNIT_SWORDSMAN" →
 * "Swordsman", "FLAVOR_OFFENSE" → "Offence"). Later lists win, so the curated
 * labels the editors show (civ5data) override the raw catalogue's.
 */
const GAME_NAMES = new Map<string, string>(
  (
    [
      DB_UNITS, DB_BUILDINGS, DB_IMPROVEMENTS, DB_RESOURCES, DB_PROMOTIONS, DB_POLICIES, DB_POLICY_BRANCHES, DB_BELIEFS, DB_GAME_SPEEDS,
      DB_HANDICAPS, DB_FEATURES, DB_RELIGIONS, DB_FLAVORS, DB_CIVILIZATIONS, DB_UNIT_CLASSES, DB_BUILDING_CLASSES, DB_PROJECTS, DB_TRAITS, DB_CITY_STATES,
      ERAS, TECHNOLOGIES, YIELD_TYPES, TERRAIN_TYPES, SPECIALIST_TYPES, GREAT_WORK_SLOT_TYPES, RESOURCE_CLASSES, REGION_TYPES,
      MAJOR_CIV_APPROACHES, FLAVOR_NAMES,
      // The rows of the fixed lists and setup tables a change offers, by their picker's words.
      ...Object.values(DB_FIXED_ROWS),
      // Victories and the World Congress's rows, by the game's names.
      DB_VICTORIES, DB_RESOLUTIONS, DB_LEAGUE_SESSIONS, DB_LEAGUE_NAMES, DB_LEAGUE_PROJECTS, DB_LEAGUE_REWARDS,
      // Worker actions, Great Works, city focuses and combat types, by the words their pickers show.
      DB_BUILDS, DB_GREAT_WORKS, DB_PROCESSES, DB_UNIT_COMBATS,
    ] as readonly (readonly { type: string; label: string }[])[]
  )
    .flatMap((rows) => rows.map((r) => [r.type, britishSpelling(r.label)] as [string, string]))
    // A leader by its own name ("England (Elizabeth)" → LEADER_ELIZABETH "Elizabeth").
    .concat(BASE_CIVILIZATIONS.map((b) => [b.leader, /\(([^)]+)\)/.exec(b.label)?.[1] ?? b.label] as [string, string]))
);

/** A Type no list names, in words: its prefix dropped, each word capitalised ("UNIT_SKY_FORTRESS" → "Sky Fortress"). */
function typeWords(type: string): string {
  const rest = /^[A-Z]+_/.test(type) ? type.slice(type.indexOf('_') + 1) : type;
  return rest
    .toLowerCase()
    .split('_')
    .filter(Boolean)
    .map((w) => w[0]!.toUpperCase() + w.slice(1))
    .join(' ');
}

/** Whether the game has a name of its own for a Type, so a sentence can use it as it is. */
export const hasGameName = (type: string): boolean => GAME_NAMES.has(type);

/** The in-game name of a game Type, without the project: the game's own name, else the Type in words. */
export function gameNameOf(type: string): string {
  return GAME_NAMES.get(type) ?? typeWords(type);
}

/**
 * The in-game name of any Type, for the preview's words: this mod's own item
 * (its civilization, leader or unique ability too) by the name typed for it,
 * a game Type by the game's name, anything else in words. Never the raw Type.
 */
export function nameOf(ctx: Ctx, type: string): string {
  return ownItemName(ctx, type) ?? ownTypeName(type, ctx) ?? gameNameOf(type);
}

/**
 * The name typed for this mod's own item of a Type (its civilization's leader
 * or unique ability too; with `classes`, the unit or building whose own class
 * it is, as a picker of classes offers it), else undefined.
 */
export function ownItemName(ctx: Ctx, type: string, classes = true): string | undefined {
  const { names, withClasses } = ownNamesOf(ctx);
  return (classes ? withClasses : names).get(type);
}

/** This mod's names by Type, without and with the classes its units and buildings bring; the first item of a Type has it. */
interface OwnNames {
  components: ModProject['components'];
  names: Map<string, string>;
  withClasses: Map<string, string>;
}
/** One index per generation pass: a preview line names several Types, and looking each up in every item grew with the square of the project. */
const PASS_NAMES = new WeakMap<Ctx, OwnNames>();
function ownNamesOf(ctx: Ctx): OwnNames {
  const known = PASS_NAMES.get(ctx);
  if (known && known.components === ctx.project.components) return known;
  const made: OwnNames = { components: ctx.project.components, names: new Map(), withClasses: new Map() };
  const add = (type: string, name: string, isClass = false) => {
    if (!isClass && !made.names.has(type)) made.names.set(type, name);
    if (!made.withClasses.has(type)) made.withClasses.set(type, name);
  };
  for (const c of ctx.project.components) {
    if (isTweak(c)) continue;
    const called = (type: string, name: string, isClass?: boolean) => add(type, name.trim() || typeWords(type), isClass);
    called(componentTypeName(c.area, c, ctx.prefix), c.name);
    if (isNew(c, 'civilization')) {
      called(leaderTypeName(c, ctx.prefix), c.ext.leader.name);
      add(traitTypeName(c, ctx.prefix), c.ext.ability.name.trim() || `${possessive(c.name)} ability`);
    }
    if (isNew(c, 'unit') && c.ext.availability.mode !== 'unique') called(componentTypeName('unitClass', c, ctx.prefix), c.name, true);
    if (isNew(c, 'building') && c.ext.availability.mode !== 'unique') called(componentTypeName('buildingClass', c, ctx.prefix), c.name, true);
  }
  PASS_NAMES.set(ctx, made);
  return made;
}

/** One item-view context per generation pass (src/core/itemView.ts), built on first use. */
const PASS_VIEWS = new WeakMap<Ctx, ItemViewContext>();
export function viewsOfCtx(ctx: Ctx): ItemViewContext {
  let v = PASS_VIEWS.get(ctx);
  if (!v || v.project !== ctx.project) PASS_VIEWS.set(ctx, (v = { project: ctx.project, prefix: ctx.prefix }));
  return v;
}

/**
 * A class column's value as the game gets it, worded: the class's name, and, when it names this mod's item that is now
 * unique to a civilization, what the game gives while it is (core/itemView.ts uniqueClassNote).
 */
export function classValueWords(ctx: Ctx, table: string, column: string, stored: string): string {
  const views = viewsOfCtx(ctx);
  const written = String(classAsWritten(table, column, stored, views));
  const note = uniqueClassNote(table, column, stored, views, (t) => nameOf(ctx, t));
  return note ? `${nameOf(ctx, written)} (${note})` : nameOf(ctx, written);
}

/** "the Swordsman", "Stonehenge", "Wheat", "the Ancient era": the name with "the" where English puts one (units, improvements, buildings but not wonders, eras). */
export function theNameOf(ctx: Ctx, type: string): string {
  const name = nameOf(ctx, type);
  if (type.startsWith('ERA_')) return `the ${name} era`;
  if (/^(UNIT|IMPROVEMENT)_/.test(type)) return `the ${name}`;
  if (type.startsWith('BUILDING_')) {
    const own = ownItemOfType(viewsOfCtx(ctx), 'Buildings', type);
    const wonder = own ? isNew(own, 'building') && (own.ext.availability.mode === 'wonder' || own.ext.availability.mode === 'national') : BUILDING_BY_TYPE.get(type)?.kind !== 'building' && BUILDING_BY_TYPE.has(type);
    return wonder ? name : `the ${name}`;
  }
  return name;
}

/** Any raw Type left in a line (a value a list names by its Type), replaced by its in-game name. */
export function plainTypes(ctx: Ctx, line: string): string {
  // A text key stays a key: it names words, not an item.
  return line.replace(/\b[A-Z][A-Z0-9]*_[A-Z0-9_]*[A-Z0-9]\b/g, (t) => (t.startsWith('TXT_KEY_') ? t : nameOf(ctx, t)));
}

/**
 * Add a component's explanation: its lines in words (any Type left in them
 * named as the game names it) and, apart, the technical lines (database names,
 * files, tables) the preview folds under "Technical details".
 */
export function pushExplain(ctx: Ctx, entry: { title: string; details: string[]; technical?: string[] }): void {
  ctx.explain.push({ title: entry.title, details: entry.details.map((d) => plainTypes(ctx, d)), technical: entry.technical ?? [] });
}

/**
 * Who can build an item, in words: unique to a civilization of this mod (it
 * replaces `replaces`, already in words, if given), everyone, a
 * World or National Wonder, or nobody (Nobody, only given free).
 */
export function whoCanBuildWords(ctx: Ctx, availability: { mode: string; civilizationComponentId?: string | null; trainingLimit?: UnitTrainingLimit }, replaces?: string): string {
  switch (availability.mode) {
    case 'exclusive':
    case 'unique': {
      const civ = ctx.project.components.find((c) => c.id === availability.civilizationComponentId && isNew(c, 'civilization'));
      if (!civ) return 'Unique, but no civilization is chosen yet, so nobody can build it.';
      const civName = civ.name.trim() || 'its civilization';
      if (availability.mode === 'exclusive') return exclusiveUnitWords(civName, availability.trainingLimit);
      return replaces ? `Unique to ${civName}: replaces ${replaces}.` : `Only ${civName} can build it.`;
    }
    case 'everyone':
      return 'Every civilization can build it.';
    case 'wonder':
      return 'World wonder: only one can be built in the whole world.';
    case 'national':
      return 'National wonder: each civilization can build one.';
    case 'freeOnly':
      return 'Nobody can build it: it is only given free, by a unique ability, a policy or another building.';
    default:
      return 'Nobody can build it: it is only given free.';
  }
}

/**
 * A column's value as the preview shows it (the one formatter, for every kind and mode): "none" for
 * nothing, "yes"/"no" for a Yes/No box, a number in its box's units (a building's defence in whole points), a Type
 * by its name (this mod's own item by the name typed for it, else the words its picker shows, else the game's
 * name), any other text as it is.
 */
function columnValueWords(ctx: Ctx, table: string, column: string, v: unknown, scaleOverride?: number, choices?: ColumnChoices): string {
  if (v === undefined || v === null || v === '') return 'none';
  const words = columnWords(table, column);
  if (typeof v === 'boolean') return v ? 'yes' : 'no';
  if (words?.box === 'flag' && (v === 0 || v === 1 || v === '0' || v === '1')) return Number(v) === 1 ? 'yes' : 'no';
  // In the box's units: its scale (a building's defence in whole points) or its inverse (a route's tiles per move).
  const units: NumberUnits = scaleOverride !== undefined ? { scale: scaleOverride } : words?.box === 'number' ? (words.spec as ColumnNumberSpec) : {};
  // A value the box cannot show in its units (a cost per tile of 0 is no number of tiles) is said as the game's own.
  const inUnits = (n: number) => {
    const shown = shownNumber(units, n);
    return shown === undefined ? `none (stored as ${n})` : String(shown);
  };
  if (typeof v === 'number') return inUnits(v);
  const text = String(v);
  if (/^-?\d+(?:\.\d+)?$/.test(text)) return inUnits(Number(text));
  const spec = words?.spec;
  const choice = () => choiceLabel(choices, text) ?? (spec && 'choices' in spec ? choiceLabel(spec.choices, text) : spec && 'options' in spec ? choiceLabel(spec, text) : undefined);
  // A text key is shown as the key it is, not as a Type's name; other text as it is, unless it is one of the box's
  // choices (a wonder picture's corner, "R,T": its words, "Top right").
  if (!/^[A-Z][A-Z0-9]*_[A-Z0-9_]+$/.test(text) || text.startsWith('TXT_KEY_') || (spec && 'textKey' in spec && spec.textKey)) return (!/^[A-Z][A-Z0-9]*_/.test(text) && choice()) || text;
  const own = ownItemName(ctx, text);
  if (own) return own;
  // A unit, building or kind of resource by its name alone: its picker adds what it replaces, its era, the pack it needs or what it is for.
  if (/^(?:(?:UNIT|BUILDING)(?:CLASS)?|RESOURCECLASS)_/.test(text) && hasGameName(text)) return gameNameOf(text);
  return choice() ?? nameOf(ctx, text);
}

/**
 * {@link columnValueWords} outside a generation pass (an editor's lines, a rule's message): it reads only the project
 * and its prefix (this mod's items by their names), so a pass's other parts are not needed.
 */
export function columnValueWordsIn(project: ModProject, prefix: string, table: string, column: string, v: unknown): string {
  return columnValueWords({ project, prefix } as Ctx, table, column, v);
}

/**
 * The value a new item's box starts from, for the preview's "base → new": its base as it copies it (this mod's own
 * item, or the game's row after this mod's changes, as the editor's "Keep" and the SQL have it); undefined when
 * not known (no base, or one written fresh).
 */
export function startingValue(ctx: Ctx, c: ModComponent, column: string): unknown {
  const before = itemView(c, viewsOfCtx(ctx)).before();
  if (!before) return undefined;
  return before.get(column) ?? null;
}

/**
 * One column set, in words (the one formatter of a box's change, for every kind and mode): its
 * label from the one word source, then "was → now", or "now (as before)" when it is the value it starts with, or
 * the value alone when what it starts with is not known (`base` undefined; null is a known "none"). Records the
 * column as worded, so the orchestrator does not word it again.
 */
export function columnChangeWords(
  ctx: Ctx,
  table: string,
  column: string,
  base: unknown,
  value: unknown,
  opts: { label?: string | undefined; scale?: number | undefined; choices?: ColumnChoices | undefined } = {}
): string {
  ctx.worded?.add(`${table}.${column}`);
  const label = opts.label ?? columnLabel(table, column);
  const now = columnValueWords(ctx, table, column, value, opts.scale, opts.choices);
  const note = wholeHundredsNote(table, column, value);
  if (base === undefined) return `${label}: ${now}${note}`;
  const was = columnValueWords(ctx, table, column, base, opts.scale, opts.choices);
  if (was === now) return `${label}: ${now} (as before)`;
  // A Yes/No box says what it is now, and what it was: "no → yes" reads as a riddle.
  return /^(yes|no)$/.test(now) && /^(yes|no|none)$/.test(was) ? `${label}: ${now} (was ${was === 'none' ? 'no' : was})` : `${label}${wordsBetween(was, now)} ${was} → ${now}${note}`;
}

/** "Game lists it writes to: Units, UnitClasses.", for Technical details; `more` stands before the full stop. */
export const writesToWords = (tables: readonly string[], more = ''): string => `${tables.length === 1 ? 'Game list' : 'Game lists'} it writes to: ${tables.join(', ')}${more}.`;

/** What stands between a box's name and "old → new": a colon where either is words, which would run into the name; nothing between a name and numbers. */
const wordsBetween = (was: string, now: string): string => ([was, now].every((v) => /^[+\u2212-]?\d/.test(v)) ? '' : ':');

/** Whether a column is set to what it was before: it changes nothing, so "What this mod does" leaves it out. */
export function staysSame(ctx: Ctx, table: string, column: string, base: unknown, value: unknown, scale?: number): boolean {
  if (base === undefined) return false;
  return columnValueWords(ctx, table, column, value, scale) === columnValueWords(ctx, table, column, base, scale);
}

/** A box's label and its value, as a sentence has them: "City-state influence: 50%" for the box "City-state influence (%)". */
export function labelledValue(label: string, value: unknown): string {
  const percent = / \(%\)$/;
  return percent.test(label) ? `${label.replace(percent, '')}: ${String(value)}%` : `${label}: ${String(value)}`;
}

/** Record columns a hand-written line words in its own way (a promotion's "needs one of these first" list), so the orchestrator leaves them. */
export function markWorded(ctx: Ctx, table: string, columns: Iterable<string>): void {
  for (const column of columns) ctx.worded?.add(`${table}.${column}`);
}

/**
 * One box of a new item set away from the item it is based on: the column (for its label, scale and value words,
 * from the one word source) or, for a box of the item's own parts with no column, its label; the base's value and the new one.
 */
export interface OwnValue {
  /** The column the box writes; its words and value words come from the one word source. */
  table?: string | undefined;
  column?: string | undefined;
  /** The label, when it is not the column's (a box of the item's own parts with no column). */
  label?: string | undefined;
  base: unknown;
  value: unknown;
  /** The game stores the value this many times the box's, when the column's words do not say. */
  scale?: number | undefined;
  /** The box is set to nothing ("None"), which is shown, unlike an unset box. */
  none?: boolean | undefined;
}

/**
 * "Its own values: Combat strength 14 → 17, Moves 2 → 3.": the boxes a new unit, building or other item sets, each from
 * its base's value to the new one, through the one formatter a change to the
 * game's item uses too ({@link columnChangeWords}). A box whose base value is
 * not known shows the new value alone; one set to what the base has is left out ({@link staysSame}): the
 * line that says what it is based on tells that. Null when no box is left to say.
 */
export function ownValuesLine(ctx: Ctx, values: OwnValue[]): string | null {
  // A column listed twice is said once, with the value written: the later one.
  const last = new Map<string, number>();
  values.forEach((v, i) => {
    if (v.table && v.column && (v.none || (v.value !== undefined && v.value !== null && v.value !== ''))) last.set(`${v.table}.${v.column}`, i);
  });
  const same = (v: OwnValue) => staysSame(ctx, v.table ?? '', v.column ?? '', v.base, v.value, v.scale);
  const said = values
    .filter((v, i) => !v.table || !v.column || !last.has(`${v.table}.${v.column}`) || last.get(`${v.table}.${v.column}`) === i)
    .filter((v) => v.none || (v.value !== undefined && v.value !== null && v.value !== ''));
  // Said or left out, each is dealt with here.
  for (const v of said) if (v.table && v.column) markWorded(ctx, v.table, [v.column]);
  const parts = said
    .filter((v) => !same(v))
    .map((v) => columnChangeWords(ctx, v.table ?? '', v.column ?? '', v.base, v.value, { label: v.label, scale: v.scale }));
  return parts.length > 0 ? `Its own values: ${parts.join(', ')}.` : null;
}

/** The most characters of a text "What this mod does" quotes. */
const QUOTED = 60;

/** The game's markup in a text: [ICON_CULTURE], [NEWLINE], [COLOR_POSITIVE_TEXT], [ENDCOLOR], [COLOR:255:0:0:255], {TXT_KEY_…}. */
const MARKUP = /\[(?:[A-Z0-9_]+|COLOR:[0-9:]+)\]|\{TXT_KEY_[A-Z0-9_]+\}/g;

/** A text's words as a player reads them: the game's markup left out, spaces collapsed. */
function plainWords(words: string): string {
  return words.replace(MARKUP, ' ').trim().replace(/\s+/g, ' ');
}

/**
 * Words quoted for "What this mod does", shortened to their start ("“The first sixty characters…”"), cut between
 * characters (never inside an emoji). The game's markup is left out, as the words read without it; a text of markup
 * only, or of spaces only, is said to be one.
 */
export function quoted(words: string): string {
  // A game text key typed in a words box (kept as that key) is the game's own text, not words.
  if (/^TXT_KEY_[A-Z0-9_]+$/.test(words.trim())) return '(a text of the game)';
  const w = plainWords(words);
  if (!w) return words.trim() ? '(game markup only)' : '(only spaces)';
  return `“${shortened(w, QUOTED)}”`;
}

/**
 * A new unit with an icon of its own, based on a unit whose art definitions carry an icon (ArtDefine_UnitInfos: the
 * Caravan, the Cargo Ship, the Great Writer, Artist and Musician, the late looks of the Worker, Work Boat and five Great
 * People), whose portrait the screens may take from there (UI.GetUnitPortraitIcon, the game's program; G354): its art
 * definitions are copied under its own name (`ART_DEF_<unit>`, and each era look with its own ending), with their
 * members and map symbol, the icon set to its own atlas where the base's had one, and the unit pointed at the copy.
 * Run when the game loads, and only when the base's art definitions carry an icon, so every other unit keeps its own.
 * The look is the base's, unchanged.
 * `noIconIn`: the look's name when the game's own art definitions of it carry no icon, for the comment.
 */
export function ownArtDefineStatements(unitType: string, atlas: string, noIconIn?: string): string[] {
  const tag = sqlQuote(`ART_DEF_${unitType}`);
  const base = `(SELECT UnitArtInfo FROM Units WHERE Type = ${sqlQuote(unitType)})`;
  const family = (col: string) => `(${col} = ${base} OR ${col} LIKE ${base} || '\\_%' ESCAPE '\\')`;
  const renamed = (col: string) => `${tag} || substr(${col}, length(${base}) + 1)`;
  const carries = `EXISTS (SELECT 1 FROM ArtDefine_UnitInfos x WHERE ${family('x.Type')} AND x.IconAtlas IS NOT NULL)`;
  // One clause a line, so a reader can follow it.
  const copy = (table: string, columns: string, alias: string, values: string[], type: string) =>
    [
      `INSERT INTO ${table} (${columns})`,
      `SELECT ${values.join(',\n  ')}`,
      `FROM ${table} ${alias}`,
      `WHERE ${family(type)}`,
      `  AND ${carries};`,
    ].join('\n');
  return [
    `-- Its own art definitions, copied from the base's with its icon, when the base's carry an icon of their own.` +
      (noIconIn ? `\n-- In the game, ${noIconIn} carries none, so these lines add nothing unless another mod gives it one.` : ''),
    copy('ArtDefine_UnitInfos', 'Type, DamageStates, Formation, UnitFlagAtlas, UnitFlagIconOffset, IconAtlas, PortraitIndex', 'a', [
      renamed('a.Type'),
      'a.DamageStates, a.Formation, a.UnitFlagAtlas, a.UnitFlagIconOffset',
      `CASE WHEN a.IconAtlas IS NULL THEN NULL ELSE ${sqlQuote(atlas)} END`,
      'CASE WHEN a.IconAtlas IS NULL THEN a.PortraitIndex ELSE 0 END',
    ], 'a.Type'),
    copy('ArtDefine_UnitInfoMemberInfos', 'UnitInfoType, UnitMemberInfoType, NumMembers', 'm', [renamed('m.UnitInfoType'), 'm.UnitMemberInfoType, m.NumMembers'], 'm.UnitInfoType'),
    copy('ArtDefine_StrategicView', 'StrategicViewType, TileType, Asset', 's', [renamed('s.StrategicViewType'), 's.TileType, s.Asset'], 's.StrategicViewType'),
    `UPDATE Units SET UnitArtInfo = ${tag} WHERE Type = ${sqlQuote(unitType)} AND EXISTS (SELECT 1 FROM ArtDefine_UnitInfos WHERE Type = ${tag});`,
  ];
}
