/**
 * One view of an item, whichever way the mod makes it:
 * the game row and lists it ends with, the same for a new item (based on a
 * game row, or written fresh) and for a change to one of the game's own rows.
 * Validation rules, list specs (`NeededContext`) and the checks of the preview
 * read an item through it, so a rule is written once and holds in both modes.
 *
 * What the game gets is the guide (tests/item-view-db.test.ts compares a view
 * with the database every example project leaves):
 * - a change to a game row reads the row as all of this mod's changes to it
 *   leave it (they are UPDATEs, the last one wins), so every change to a row
 *   sees the same end state; `keptRows` alone is the state before it;
 * - a new item starts from its base as the game holds it when the copy is
 *   made: this mod's own item, or the game's row after this mod's changes
 *   (every change is written before every copy);
 * - an item written fresh (a technology, a civilization) holds only what it
 *   writes; a column it leaves out is the table's default, not known here
 *   (undefined).
 *
 * Browser-safe, no React.
 *
 * Every item is one item edit (project format 10): its columns in `columns`, its lists in
 * `lists`:
 * - a new unit, building, resource, improvement, technology, era or civilization: its `columns` over what its
 *   bespoke parts write ({@link HOOK_COLUMNS}: who can build it, its class, a resource kind's usage, a
 *   civilization's colours and city look), and its lists with an improvement's bespoke ones ({@link hookListRows});
 *   a civilization's leader and ability are linked edits (`ext.leader`, `ext.ability`) read as its Leaders and
 *   Traits rows;
 * - cloned-row kinds (promotion, policy, belief, game speed, difficulty, project, city-state): `columns` and
 *   `lists` over the row they copy (`row.new`);
 * - changes to the game (`row.existing`): `columns` and `lists` over the game's row.
 *
 * Views are memoised per {@link ItemViewContext}: build one context per pass
 * ({@link viewContext}) and hand it to every call, so a pass builds each view
 * once and finds rows by name through one index.
 */

import { otherSideRows, partnerList, withOtherSide } from './schema/sharedLists';
import type { ChildRow, ChildRowKey, ChildRowsEdit, ComponentKind, ImprovementComponent, ModComponent, ModProject, TweakComponent, TweakTarget } from './types';
import { type NewComponent, isNew, isTweak, kindOf } from './types';
import { componentTypeName } from './ids';
import { editedTypes } from './generate/order';
import { followedMusicTag } from './civilizationMusic';
import { gameColumnsOnly } from './otherMods';
import { BASE_MAIN } from './schema/baseRows.generated';
import { baseChildRows, type BaseValues } from './schema/baseRows';
import { cloneChildTables } from './schema/cloneCoverage';
import { gameTypeLabel } from './schema/catalog';
import { TWEAK_TARGETS, tweakTargetInfo } from './schema/tweaks';
import { writableExtraColumns } from './schema/managedColumns';
import { ownFlagOn } from './ownColumns';
import { prereqOrClears } from './schema/promotionPrereqOr';
import { PERSONALITY_FIELDS, RESOURCE_USAGE_BY_CLASS } from './schema/civ5data';
import { DB_CIVILIZATIONS } from './schema/civ5db.generated';
import { derivedColumn } from './schema/derivedColumns';
import { childTableSpec, componentSourceType, copiesBaseList, editedRows, inOrder, listParentOf, mirroredRowsFrom, sameChildKey, type ChildTableSpec, type TypeNames } from './schema/childTables';
import { EFFECT_COLUMNS, gameResolution, resolutionPick, YES_OR_NO } from './schema/resolutions';
import { changePictureFile, congressPictureFile, projectProcessType } from './schema/worldCongress';
import { areaAssets, assetColumn } from './schema/areas';

/**
 * Work that reads the whole project for one item's check, done once per pass and shared by every item: done per item,
 * its cost grew with the square of the project. What it returns is shared, so nothing may change it.
 */
export function oncePerPass<T>(work: (view: ItemView) => T): (view: ItemView) => T {
  const done = new WeakMap<ViewIndex, { result: T }>();
  return (view) => {
    const ix = indexOf(view.context);
    let known = done.get(ix);
    if (!known) done.set(ix, (known = { result: work(view) }));
    return known.result;
  };
}

/** A new item (a row this mod adds) or an existing one (a game row this mod changes). */
export type ItemMode = 'new' | 'existing';

/** What an item view reads besides the item: the project (its other edits) and its prefix (game names). */
export interface ItemViewContext {
  project?: ModProject | undefined;
  prefix: string;
  /** The pass's index and memo, built on first use ({@link viewContext} makes one up front). */
  index?: ViewIndex | undefined;
}

/** The item as it ends, the same in both modes. */
export interface ItemView {
  /** The component, or undefined for a game row this mod does not edit directly (see {@link gameRowView}). */
  readonly component: ModComponent | undefined;
  readonly mode: ItemMode;
  /** Its area: the kind of a new item ('unit'), the area of a change ('unit', 'trait', 'feature', …). */
  readonly area: string;
  /** Its own game table ('Units'), or undefined for one with none (global rules). */
  readonly table: string | undefined;
  /** Its game name: a new item's own (UNIT_BARD), a change's target (UNIT_WARRIOR). */
  readonly ownType: string | undefined;
  /** The game row it starts from: a new item's base (UNIT_ARCHER; none for one written fresh), a change's target. */
  readonly sourceType: string | undefined;
  readonly project: ModProject | undefined;
  readonly prefix: string;
  /** The context it was built in (its index and memo), for views of other rows in the same pass. */
  readonly context: ItemViewContext;
  /**
   * The value it ends with in a column of one of its own game rows (null =
   * NULL; undefined = not known here, such as a fresh row's default). `table`
   * is its own table, or a row written with it (a civilization's Traits and Leaders).
   */
  value(table: string, column: string): unknown;
  /** {@link value} for its own table. */
  get(column: string): unknown;
  /** Whether it sets this column itself (its own column edit, or what a bespoke part of it writes: who can build it, its class). */
  changed(column: string): boolean;
  /** The columns of its own row it sets itself. */
  columnsSet(): string[];
  /** Whether it edits this list itself (added, removed or reordered rows, or rows a bespoke part writes: the hills row). */
  editsList(table: string): boolean;
  /** The rows it ends with in a list. */
  rows(table: string): ChildRow[];
  /** Its own edit of a list as it is written (none for a list its kind or area does not write). */
  ownEdit(table: string): ChildRowsEdit | undefined;
  /**
   * What it starts from, before it: a new item's base (this mod's item, or the
   * game's row after this mod's changes); for a change, the game's own row with
   * none of this mod's changes. Undefined for an item written fresh.
   */
  before(): ItemView | undefined;
  /** The rows it keeps in a list before its own edits (its base's as copied; for a change, the game's after this mod's earlier changes). */
  keptRows(table: string): ChildRow[];
  /** Whose game rows it keeps in a list: its base (when it copies the list), a change's target (or its build, for a build's list), or none. */
  keptFrom(table: string): string | undefined;
  /** The component field (or column) a problem with this column goes to, for "Go to"; `table` as in {@link value}. */
  fieldOf(column: string, table?: string): string;
  /** The field a problem with this list goes to: a bespoke control that edits it (an improvement's resources), else the table. */
  fieldOfList(table: string): string;
}

const isSet = (v: unknown) => v !== undefined && v !== '';

/** A change's area by game table (Units → unit), for the game rows other rows name. */
const AREA_BY_TABLE = new Map<string, TweakTarget>(TWEAK_TARGETS.filter((t) => t.target !== 'defines').map((t) => [t.table, t.target]));
/** The change area whose lists hold a table (BuildFeatures → build), for a list keyed by another row. */
let areaByList: Map<string, TweakTarget> | undefined;
function areaOfList(table: string): TweakTarget | undefined {
  if (!areaByList) {
    areaByList = new Map();
    for (const t of TWEAK_TARGETS) if (t.target !== 'defines') for (const c of t.childTables) if (!areaByList.has(c.table)) areaByList.set(c.table, t.target);
  }
  return areaByList.get(table);
}

// The game table of a kind of new item: in a module that imports nothing back (./kindTables.ts), so the modules this one
// reaches may read it without an import cycle.
export { kindTable } from './kindTables';
import { kindTable } from './kindTables';

/**
 * The game's value of a column in its row `type` (the base data's semantics:
 * a NULL the row holds stays null; a column the row does not differ in is the
 * table's usual value). Undefined for a row or table with no data here.
 */
export function gameValue(table: string, type: string | undefined, column: string): unknown {
  const t = BASE_MAIN[table];
  const row = type ? t?.rows[type] : undefined;
  if (!t || !row) return undefined;
  return column in row ? row[column] : t.usual[column];
}

// ---------------------------------------------------------------------------
// The pass's index and memo.

/** One pass's index of the project and its views. */
export interface ViewIndex {
  project: ModProject | undefined;
  prefix: string;
  /** This mod's new items by game table and name. */
  own: Map<string, Map<string, ModComponent>>;
  /** This mod's changes by area and row, in the project's order. */
  changes: Map<string, TweakComponent[]>;
  /** The first building or unit of this mod with each class of its own, by the class; made on first use ({@link ownItemOfClass}). */
  classOwners?: Map<string, ModComponent> | undefined;
  sharedStarts: Map<string, Map<string, ChildRow[]>>;
  views: Map<string, ItemView>;
  gameViews: Map<string, ItemView>;
  /** Views built in this pass (a check that a pass does not rebuild them). */
  built: number;
  /** The game with none of this mod's changes, for what a change starts from. */
  pure?: ItemViewContext | undefined;
}

function buildIndex(project: ModProject | undefined, prefix: string): ViewIndex {
  const own = new Map<string, Map<string, ModComponent>>();
  const changes = new Map<string, TweakComponent[]>();
  for (const c of project?.components ?? []) {
    if (isTweak(c)) {
      if (c.area === 'defines' || !c.row.existing) continue;
      const key = `${c.area}\u0000${c.row.existing}`;
      (changes.get(key) ?? changes.set(key, []).get(key)!).push(c);
      continue;
    }
    const table = kindTable(kindOf(c));
    if (!table) continue;
    const byType = own.get(table) ?? own.set(table, new Map()).get(table)!;
    const type = componentTypeName(c.area, c, prefix);
    if (!byType.has(type)) byType.set(type, c);
  }
  return { project, prefix, own, changes, sharedStarts: new Map(), views: new Map(), gameViews: new Map(), built: 0 };
}

/** A context with its index built, for one pass over a project. */
export function viewContext(project: ModProject | undefined, prefix: string): ItemViewContext {
  return { project, prefix, index: buildIndex(project, prefix) };
}

function indexOf(ctx: ItemViewContext): ViewIndex {
  if (!ctx.index || ctx.index.project !== ctx.project || ctx.index.prefix !== ctx.prefix) ctx.index = buildIndex(ctx.project, ctx.prefix);
  return ctx.index;
}

const changesOf = (ix: ViewIndex, area: TweakTarget, type: string): TweakComponent[] => ix.changes.get(`${area}\u0000${type}`) ?? [];

/** A list per table, worked out once. */
function memo<T>(f: (key: string) => T): (key: string) => T {
  const cache = new Map<string, T>();
  return (key) => {
    if (cache.has(key)) return cache.get(key)!;
    const v = f(key);
    cache.set(key, v);
    return v;
  };
}

// ---------------------------------------------------------------------------
// What a new item's bespoke parts write (its availability, class, colours).

/** A building's class, by Type: this mod's (its own, or the class it replaces for a unique one), else the game's. */
function buildingClassOf(type: string, ix: ViewIndex, depth = 0): unknown {
  const own = ix.own.get('Buildings')?.get(type);
  if (own && isNew(own, 'building')) {
    return own.ext.availability.mode === 'unique' && depth < 8 ? buildingClassOf(own.row.new, ix, depth + 1) : componentTypeName('buildingClass', own, ix.prefix);
  }
  return gameValue('Buildings', type, 'BuildingClass');
}

/**
 * The building class a building of this mod (`type` its game name) or of the game has, as the database holds it once
 * the mod is loaded; undefined for a Type neither has. Read by the format-7 migration (core/migrate.ts).
 */
export function buildingClassOfType(type: string, ctx: ItemViewContext): string | undefined {
  const c = buildingClassOf(type, indexOf(ctx));
  return typeof c === 'string' && c ? c : undefined;
}

/** A unit's class, by Type: this mod's (its own, or its base's for a unique one), else the game's. */
function unitClassOf(type: string, ix: ViewIndex, depth = 0): unknown {
  const own = ix.own.get('Units')?.get(type);
  if (own && isNew(own, 'unit')) {
    return own.ext.availability.mode === 'unique' && depth < 8 ? unitClassOf(own.row.new, ix, depth + 1) : componentTypeName('unitClass', own, ix.prefix);
  }
  return gameValue('Units', type, 'Class');
}

/**
 * The unit class a unit of this mod (`type` its game name) or of the game has, as the database holds it once the mod
 * is loaded; undefined for a Type neither has. Read by the format-8 migration (core/migrate.ts): an ability's free
 * unit was a unit and is its class.
 */
export function unitClassOfType(type: string, ctx: ItemViewContext): string | undefined {
  const c = unitClassOf(type, indexOf(ctx));
  return typeof c === 'string' && c ? c : undefined;
}

/**
 * Columns that store a kind of building or unit (a class) and may name this mod's item by the class it has while it is
 * everyone's (`BUILDINGCLASS_<its name>`): Buildings.FreeBuilding and Traits.FreeUnit.
 */
const CLASS_COLUMNS: Readonly<Record<string, Readonly<Record<string, 'buildingClass' | 'unitClass'>>>> = {
  Buildings: { FreeBuilding: 'buildingClass' },
  Traits: { FreeUnit: 'unitClass' },
};

/**
 * This mod's building or unit whose own class `value` is (`BUILDINGCLASS_WALRUS_HALL`), whatever who can build it now:
 * a class column stores that name for this mod's item, and keeps it when the item is made unique to a
 * civilization (it then has no class of its own) so the link follows the item back when it is everyone's again.
 */
export function ownItemOfClass(kind: 'buildingClass' | 'unitClass', value: unknown, ctx: ItemViewContext): ModComponent | undefined {
  if (typeof value !== 'string' || !value) return undefined;
  const ix = indexOf(ctx);
  if (!ix.classOwners) {
    ix.classOwners = new Map();
    for (const c of ctx.project?.components ?? []) {
      const own = isNew(c, 'building') ? 'buildingClass' : isNew(c, 'unit') ? 'unitClass' : undefined;
      const type = own && componentTypeName(own, c, ctx.prefix);
      if (type && !ix.classOwners.has(type)) ix.classOwners.set(type, c);
    }
  }
  const owner = ix.classOwners.get(value);
  return owner && kindOf(owner) === (kind === 'buildingClass' ? 'building' : 'unit') ? owner : undefined;
}

/**
 * The class a class column's value is as the game gets it (one shared place: generation, validation, ItemView and the
 * box read it): the class of this mod's item it names — its own, or while it is unique to a civilization the class of
 * the item it is based on, which each civilization gets its own version of — else the value as it is.
 */
export function classAsWritten(table: string, column: string, value: unknown, ctx: ItemViewContext): unknown {
  const kind = CLASS_COLUMNS[table]?.[column];
  const item = kind ? ownItemOfClass(kind, value, ctx) : undefined;
  if (!item) return value;
  const ix = indexOf(ctx);
  const type = componentTypeName(kind === 'buildingClass' ? 'building' : 'unit', item, ctx.prefix);
  const c = kind === 'buildingClass' ? buildingClassOf(type, ix) : unitClassOf(type, ix);
  return typeof c === 'string' && c ? c : value;
}

/**
 * What a class column gives while the item of this mod it names is unique to a civilization (it then has no class of
 * its own), in words for its box's hint and the preview; undefined when it names no such item. `nameOf` words a class.
 */
export function uniqueClassNote(table: string, column: string, stored: unknown, ctx: ItemViewContext, nameOf: (type: string) => string): string | undefined {
  const kind = CLASS_COLUMNS[table]?.[column];
  const item = kind ? ownItemOfClass(kind, stored, ctx) : undefined;
  if (!item || (!isNew(item, 'building') && !isNew(item, 'unit')) || item.ext.availability.mode !== 'unique') return undefined;
  const written = classAsWritten(table, column, stored, ctx);
  const name = item.name.trim() || 'it';
  const civId = item.ext.availability.civilizationComponentId;
  const civ = ctx.project?.components.find((x) => x.id === civId);
  const civName = civ?.name.trim() || 'its civilization';
  return (
    `${name} is unique to ${civName} now, so it has no kind of its own: the game gives the kind it is based on, ` +
    `${written === stored ? 'which it cannot find' : nameOf(String(written))}, and each civilization gets its own version of that (${civName} gets ${name}). ` +
    `Make ${name} available to everyone again and this gives it.`
  );
}

const civTypeOf = (id: string | null | undefined, ix: ViewIndex): string | undefined => {
  const civ = ix.project?.components.find((x) => x.id === id && isNew(x, 'civilization'));
  return civ ? componentTypeName('civilization', civ, ix.prefix) : undefined;
};

/**
 * Columns of a new item's own row that a bespoke part of it writes (its availability and class, a
 * resource kind's usage, a civilization's colours and city look), as the generator writes them: the value, or
 * undefined when that part writes nothing. `field` is the control's key, for "Go to". The item's own column edits
 * (`columns`) are written after them and win, except where `over` says the bespoke part wins (a building only given
 * free has no production cost and, with no Great Work slots, -1 slots, whatever its boxes hold).
 */
type HookColumn = { field: string; over?: boolean; get: (c: ModComponent, ix: ViewIndex) => unknown };

const availabilityOf = (c: ModComponent): string | undefined => (!isTweak(c) && 'availability' in c.ext ? c.ext.availability.mode : undefined);

/** A building only given free with no Great Work slots of its own or its base's shows in no city list: -1 slots (generate/building.ts). */
export function freeOnlyGreatWorkCount(c: ModComponent, ctx: ItemViewContext): number | undefined {
  if (!isNew(c, 'building') || c.ext.availability.mode !== 'freeOnly') return undefined;
  return greatWorkSlots(c, ctx) > 0 ? undefined : -1;
}

/** A building's own Great Work slots, else its base's as this mod leaves them. */
function greatWorkSlots(c: ModComponent, ctx: ItemViewContext, seen = new Set<string>()): number {
  if (!isNew(c, 'building')) return 0;
  if (typeof c.columns.GreatWorkCount === 'number') return c.columns.GreatWorkCount;
  const base = ownItemOfType(ctx, 'Buildings', c.row.new);
  if (base) return seen.has(base.id) ? 0 : greatWorkSlots(base, ctx, seen.add(c.id));
  return Number(gameRowView('building', c.row.new, ctx).get('GreatWorkCount') ?? 0);
}

const HOOK_COLUMNS: Partial<Record<ComponentKind, Record<string, HookColumn>>> = {
  unit: {
    // Its own class, unless it is a civilization's unique unit (its base's class).
    Class: { field: 'ext.availability', get: (c, ix) => (isNew(c, 'unit') && c.ext.availability.mode !== 'unique' ? componentTypeName('unitClass', c, ix.prefix) : undefined) },
  },
  building: {
    // Only given free: no production cost (the box's value is kept for when it is buildable again).
    Cost: { field: 'ext.availability', over: true, get: (c) => (availabilityOf(c) === 'freeOnly' ? -1 : undefined) },
    // Only given free: no technology to wait for unless one is chosen.
    PrereqTech: { field: 'ext.availability', get: (c) => (availabilityOf(c) === 'freeOnly' ? null : undefined) },
    GreatWorkCount: { field: 'ext.availability', over: true, get: (c, ix) => freeOnlyGreatWorkCount(c, { project: ix.project, prefix: ix.prefix, index: ix }) },
    BuildingClass: { field: 'ext.availability', get: (c, ix) => (isNew(c, 'building') && c.ext.availability.mode !== 'unique' ? componentTypeName('buildingClass', c, ix.prefix) : undefined) },
    // A world wonder and a national wonder cannot be bought and survive (or never fall to) conquest; one only given free is never captured.
    HurryCostModifier: { field: 'ext.availability', get: (c) => (['wonder', 'national', 'freeOnly'].includes(availabilityOf(c) ?? '') ? -1 : undefined) },
    ConquestProb: {
      field: 'ext.availability',
      get: (c) => (availabilityOf(c) === 'wonder' ? 100 : availabilityOf(c) === 'national' || availabilityOf(c) === 'freeOnly' ? 0 : undefined),
    },
    NeverCapture: { field: 'ext.availability', get: (c) => (availabilityOf(c) === 'freeOnly' ? 1 : undefined) },
    FaithCost: { field: 'ext.availability', get: (c) => (availabilityOf(c) === 'freeOnly' ? 0 : undefined) },
    // Only given free: no free start era. Harmless either way (the late-start gift asks canConstruct, CvPlayer.cpp
    // 6584-6595, which refuses a building of cost -1, 6991-6997), written so for the same row as the bonus button's.
    FreeStartEra: { field: 'ext.availability', get: (c) => (availabilityOf(c) === 'freeOnly' ? null : undefined) },
  },
  resource: {
    // Its kind also writes the kind's usage, and (with no happiness of its own) the kind's happiness: 4 for a luxury, else 0.
    ResourceUsage: { field: 'ResourceClassType', get: (c) => resourceKindColumns(c)?.ResourceUsage },
    Happiness: { field: 'ResourceClassType', get: (c) => resourceKindColumns(c)?.Happiness },
  },
  improvement: {
    // A unique improvement is locked to its civilization; any other is open to everyone.
    SpecificCivRequired: {
      field: 'ext.availability',
      get: (c, ix) => (!isNew(c, 'improvement') ? undefined : c.ext.availability.mode === 'unique' ? (civTypeOf(c.ext.availability.civilizationComponentId, ix) ? 1 : undefined) : 0),
    },
    CivilizationType: { field: 'ext.availability', get: (c, ix) => (!isNew(c, 'improvement') ? undefined : c.ext.availability.mode === 'unique' ? civTypeOf(c.ext.availability.civilizationComponentId, ix) : null) },
  },
  // A new resolution is voted on Yea or Nay and its proposer picks what its effects read; a new
  // World Congress project is built through a city focus of its own (generate/clonedComponent.ts).
  resolution: {
    VoterDecision: { field: 'row', over: true, get: (c) => (isNew(c, 'resolution') ? YES_OR_NO : undefined) },
    ProposerDecision: { field: 'row', over: true, get: (c, ix) => (isNew(c, 'resolution') ? resolutionPick((col) => resolutionValue(c, col, ix)).pick : undefined) },
  },
  leagueProject: {
    Process: { field: 'name', over: true, get: (c, ix) => (isNew(c, 'leagueProject') ? projectProcessType(componentTypeName('leagueProject', c, ix.prefix)) : undefined) },
    ProjectSplashImage: { field: 'assets.projectSplash', get: (c, ix) => congressPictureFile(c, ix.project?.properties.guid ?? '') },
  },
  leagueSession: {
    SessionSplashImage: { field: 'assets.sessionSplash', get: (c, ix) => congressPictureFile(c, ix.project?.properties.guid ?? '') },
  },
  civilization: {
    DefaultPlayerColor: { field: 'ext.primaryColor', get: (c, ix) => (isNew(c, 'civilization') ? componentTypeName('playerColor', c, ix.prefix) : undefined) },
    // Its music follows "Looks like" while its box is blank.
    SoundtrackTag: { field: 'SoundtrackTag', get: (c) => (isNew(c, 'civilization') ? followedMusicTag(c) : undefined) },
    ...Object.fromEntries(
      (['ArtStyleType', 'ArtStyleSuffix', 'ArtStylePrefix'] as const).map((col) => [
        col,
        {
          field: 'cityLook',
          get: (c: ModComponent) => {
            if (!isNew(c, 'civilization')) return undefined;
            // Its own city look, else the "Looks like" civilization's (Greece when none is chosen yet).
            const own = c.columns[col];
            if (own !== undefined && own !== '') return own;
            return gameValue('Civilizations', c.ext.borrowArtFromCiv || 'CIVILIZATION_GREECE', col);
          },
        },
      ])
    ),
  },
};

/** A new resolution's value in a column: its own, else its base's (this mod's resolution it is based on, then the game's row). */
function resolutionValue(c: ModComponent, column: string, ix: ViewIndex, seen = new Set<string>()): unknown {
  if (!isNew(c, 'resolution')) return undefined;
  const own = c.columns[column];
  if (own !== undefined && own !== '') return own;
  const base = ix.own.get('Resolutions')?.get(c.row.new);
  if (base && !seen.has(base.id)) return resolutionValue(base, column, ix, seen.add(c.id));
  return gameValue('Resolutions', c.row.new, column);
}

/**
 * The columns a new civilization's ability writes from its settings (generate/civilization.ts): a setting of 0, No
 * or blank is not written (a box added and never filled), and the technology of its free unit only with a free unit
 * (it gives nothing alone, and format 8 wrote it only then).
 */
export function writtenTraitColumns(modifiers: Readonly<Record<string, string | number | boolean | null>>): Record<string, string | number | boolean | null> {
  const blank = (v: unknown) => v === undefined || v === 0 || v === false || v === '' || v === '0';
  // A column another mod adds is written after the ability, in a file of its own (generate/otherMods.ts).
  const out = gameColumnsOnly('Traits', Object.fromEntries(Object.entries(modifiers).filter(([, v]) => !blank(v))));
  if (blank(modifiers.FreeUnit)) delete out.FreeUnitPrereqTech;
  return out;
}

/**
 * What a new resource's kind (its ResourceClassType) writes with it (generate/resource.ts): the kind's usage (bonus 0,
 * strategic 1, luxury 2, as every base resource has it) and, unless it sets its own, the kind's happiness (4 for a
 * luxury, as every base luxury gives; else 0). Undefined when it keeps its base's kind.
 */
export function resourceKindColumns(c: ModComponent): { ResourceUsage?: number; Happiness: number } | undefined {
  if (!isNew(c, 'resource')) return undefined;
  const kind = c.columns.ResourceClassType;
  if (typeof kind !== 'string' || !kind) return undefined;
  const usage = RESOURCE_USAGE_BY_CLASS[kind];
  return { ...(usage !== undefined ? { ResourceUsage: usage } : {}), Happiness: kind === 'RESOURCECLASS_LUXURY' ? 4 : 0 };
}

/** Rows a bespoke part (a hook) of a new item writes in a list, each replacing a row of the same key. */
interface HookRows {
  set: ChildRow[];
}

const listRows = (values: readonly string[] | undefined, column: string): HookRows | undefined =>
  values && values.filter(Boolean).length > 0 ? { set: [...new Set(values.filter(Boolean))].map((v) => ({ [column]: v })) } : undefined;

/**
 * Lists a bespoke part of a new item writes: an improvement's hills row ("Also
 * on hills", its HillsMakesValid column, also writes the hills terrain) and the
 * resources it works (rows of the resources' list). Every other list of a new
 * item is its `lists` since format 8, as a change's are since format 7.
 */
export function hookListRows(c: ModComponent, table: string): HookRows | undefined {
  if (!isNew(c, 'improvement')) return undefined;
  // "Also on hills" writes the hills terrain row too (generate/improvement.ts); its terrains are a list (format 8).
  if (table === 'Improvement_ValidTerrains') return ownFlagOn(c, 'HillsMakesValid') ? listRows(['TERRAIN_HILL'], 'TerrainType') : undefined;
  // The resources it works are rows of the resources' list, written from its own field.
  if (table === 'Improvement_ResourceTypes') return listRows(c.ext.resourceTypes, 'ResourceType');
  return undefined;
}

/** The box of a list a hook writes, by table, for "Go to" (the improvement's resources). */
const HOOK_LIST_FIELD: Partial<Record<ComponentKind, Record<string, string>>> = {
  improvement: { Improvement_ResourceTypes: 'ext.resourceTypes' },
};

/** The lists a new item's hooks may write, by table (a change has none: its lists are all `lists`). */
export function hookListTables(c: ModComponent): string[] {
  return isTweak(c) ? [] : Object.keys(HOOK_LIST_FIELD[kindOf(c)] ?? {});
}

/** Rows with a hook's rows applied: each replaces the row of the same key. */
function withHookRows(spec: ChildTableSpec | undefined, rows: ChildRow[], hook: HookRows | undefined): ChildRow[] {
  if (!hook) return rows;
  const same = (a: ChildRow, b: ChildRowKey) => (spec ? sameChildKey(spec, a, b) : Object.keys(b).every((k) => a[k] === b[k]));
  return [...rows.filter((r) => !hook.set.some((g) => same(r, g))), ...hook.set];
}

/** Rows with a list edit applied: removed rows go, a changed row of an ordered list keeps its place, added rows follow, in the stored order (`editedRows`). */
function withEdit(spec: ChildTableSpec, rows: ChildRow[], edit: ChildRowsEdit | undefined): ChildRow[] {
  if (!edit) return rows;
  return inOrder(spec, editedRows(spec, rows, edit), edit.order);
}

const editTouches = (edit: ChildRowsEdit | undefined) => (edit?.added?.length ?? 0) + (edit?.removed?.length ?? 0) + (edit?.order?.length ?? 0) > 0;

// ---------------------------------------------------------------------------
// Views.

/** Build (or find, in this pass) the view of any component. */
export function itemView(c: ModComponent, ctx: ItemViewContext): ItemView {
  const ix = indexOf(ctx);
  const known = ix.views.get(c.id);
  // The memo holds the component a view was built for: a component edited in place gets a new view.
  if (known && known.component === c) return known;
  ix.built++;
  const view = isTweak(c) ? changeView(c, ctx, ix) : newView(c, ctx, ix);
  ix.views.set(c.id, view);
  return view;
}

/** The game name an item has (a change's target, a new item's own), or undefined. */
export function itemType(c: ModComponent, prefix: string): string | undefined {
  return isTweak(c) ? c.row.existing || undefined : componentTypeName(c.area, c, prefix);
}

/**
 * The view of whatever has the game name `type` in `table`: this mod's own item
 * with that name, else the game's row after all of this mod's changes to it.
 * Undefined when neither exists here.
 */
export function viewOfType(table: string, type: string, ctx: ItemViewContext): ItemView | undefined {
  const ix = indexOf(ctx);
  const own = ix.own.get(table)?.get(type);
  if (own) return itemView(own, ctx);
  const area = AREA_BY_TABLE.get(table);
  return area ? gameRowView(area, type, ctx) : undefined;
}

/** This mod's own new item with the game name `type` in `table`, found in the pass's index. */
export function ownItemOfType(ctx: ItemViewContext, table: string, type: string): ModComponent | undefined {
  return indexOf(ctx).own.get(table)?.get(type);
}

/** The game's row `type` of an area as all of this mod's changes leave it (no component of its own). */
export function gameRowView(area: TweakTarget, type: string, ctx: ItemViewContext): ItemView {
  const ix = indexOf(ctx);
  const key = `${area}\u0000${type}`;
  const known = ix.gameViews.get(key);
  if (known) return known;
  ix.built++;
  const view = rowView(area, type, undefined, ctx, ix);
  ix.gameViews.set(key, view);
  return view;
}

function changeView(c: TweakComponent, ctx: ItemViewContext, ix: ViewIndex): ItemView {
  if (c.area === 'defines' || !c.row.existing) return rowView(c.area, c.row.existing || undefined, c, ctx, ix);
  return rowView(c.area, c.row.existing, c, ctx, ix);
}

/**
 * A game row as all of this mod's changes leave it, seen from `self` (one of
 * those changes) or from nowhere: the end state is the same for every change;
 * what `self` sets, edits and kept before it is its own.
 */
function rowView(area: TweakTarget, type: string | undefined, self: TweakComponent | undefined, ctx: ItemViewContext, ix: ViewIndex): ItemView {
  const table = area === 'defines' ? undefined : tweakTargetInfo(area).table;
  // Only the lists of its area are written (a hand edit may hold others).
  const lists = new Set(area === 'defines' ? [] : tweakTargetInfo(area).childTables.map((t) => t.table));
  const listEdit = (x: TweakComponent, t: string) => (lists.has(t) ? x.lists?.[t] : undefined);
  const all = type ? changesOf(ix, area, type) : self ? [self] : [];
  // A change being checked that is not in the project yet comes after all of them.
  const chain = self && !all.includes(self) ? [...all, self] : all;
  const before = self ? chain.slice(0, chain.indexOf(self)) : chain;
  /** A change's own value of a column, if it sets one: a promotion's emptied or shortened "needs one of these" clears the slots it leaves. */
  const setBy = (x: TweakComponent, column: string): { value: unknown } | undefined => {
    // A picture of its own replaces the one picked among the game's (generate/tweak.ts).
    const places = areaAssets(area, 'existing').map((a) => ({ place: a.place, column: assetColumn(a, type) }));
    const picture = changePictureFile(x, ctx.project?.properties.guid ?? '', column, places);
    if (picture) return { value: picture };
    if (isSet(x.columns[column])) return { value: table ? classAsWritten(table, column, x.columns[column], ctx) : x.columns[column] };
    // A change of a resource's kind writes how the game uses it too (generate/tweak.ts).
    if (area === 'resource' && column === 'ResourceUsage') {
      const usage = RESOURCE_USAGE_BY_CLASS[String(x.columns.ResourceClassType ?? '')];
      if (usage !== undefined) return { value: usage };
    }
    if (area === 'promotion' && prereqOrClears(x.columns, x.ext.noPrereqOr).includes(column)) return { value: null };
    return undefined;
  };
  const get = memo((column: string): unknown => {
    // A column the app writes from the change's boxes (an encyclopedia page's place: generate/areaWrites.ts).
    const derived = type ? derivedColumn(area, type, column, ctx) : undefined;
    if (derived) return derived.value;
    // A game resolution voted on Yea or Nay whose effects this mod changes: its proposer's pick follows them, as the
    // change writes it (generate/tweak.ts).
    if (area === 'resolution' && column === 'ProposerDecision' && gameResolution(type)?.voter === YES_OR_NO && chain.some((x) => EFFECT_COLUMNS.some((e) => e in x.columns))) {
      return resolutionPick((e) => get(e)).pick;
    }
    for (let i = chain.length - 1; i >= 0; i--) {
      const hit = setBy(chain[i]!, column);
      if (hit) return hit.value;
    }
    return table ? gameValue(table, type, column) : undefined;
  });
  // A list keyed by another row of it (a build's lists, for an improvement) is that row's.
  const parentOf = (spec: ChildTableSpec) => (type && spec.baseParent ? (spec.baseParent(area as ComponentKind, type) ?? type) : type);
  const listChain = (spec: ChildTableSpec, changes: readonly TweakComponent[]): ChildRow[] => {
    const parent = parentOf(spec);
    if (!parent) return [];
    // Another row's list (an improvement's build): that row's, as this mod's changes leave it.
    if (parent !== type) {
      const other = areaOfList(spec.table);
      return other ? gameRowView(other, parent, ctx).rows(spec.table) : (baseChildRows(spec.table, parent) as ChildRow[]);
    }
    let rows = baseChildRows(spec.table, parent) as ChildRow[];
    for (const x of changes) rows = withEdit(spec, rows, listEdit(x, spec.table));
    return rows;
  };
  const rows = memo((t: string): ChildRow[] => {
    const spec = childTableSpec(t);
    // A list that shares its game table with another (listTables.ts): what this mod's items on the other side write for it.
    const out = spec && type ? (partnerList(t) ? withOtherSide(t, listChain(spec, chain), otherSideRows(t, type, ctx.project, ctx.prefix, undefined, ix.sharedStarts)) : listChain(spec, chain)) : [];
    return spec && type ? withImprovementRows(spec, out, type, ix) : out;
  });
  const keptRows = memo((t: string): ChildRow[] => {
    const spec = childTableSpec(t);
    return spec && type ? listChain(spec, before) : [];
  });
  const value = (t: string, column: string): unknown => {
    if (t === table) return get(column);
    // A game civilization's leader and its ability are rows of their own, as this mod's changes leave them
    // (its leader's ability may be swapped by a change to the leader's Leader_Traits).
    if (area === 'civilization' && type && (t === 'Leaders' || t === 'Traits')) {
      const leader = DB_CIVILIZATIONS.find((x) => x.type === type)?.leader;
      if (!leader) return undefined;
      const leaderView = gameRowView('leader', leader, ctx);
      if (t === 'Leaders') return leaderView.get(column);
      const trait = leaderView.rows('Leader_Traits')[0]?.TraitType;
      return typeof trait === 'string' ? gameRowView('trait', trait, ctx).get(column) : undefined;
    }
    return undefined;
  };
  return {
    component: self,
    mode: 'existing',
    area,
    table,
    ownType: type,
    sourceType: type,
    project: ctx.project,
    prefix: ctx.prefix,
    context: ctx,
    value,
    get,
    changed: (column) => !!self && !!setBy(self, column),
    columnsSet: () => (self && table ? Object.keys(self.columns).filter((col) => setBy(self, col)) : []),
    editsList: (t) => !!self && editTouches(listEdit(self, t)),
    rows,
    ownEdit: (t) => (self ? listEdit(self, t) : undefined),
    before: () => {
      if (!type || area === 'defines') return undefined;
      ix.pure ??= { project: undefined, prefix: ctx.prefix };
      return gameRowView(area, type, ix.pure);
    },
    keptRows,
    keptFrom: (t) => {
      const spec = childTableSpec(t);
      return spec ? parentOf(spec) : type;
    },
    fieldOf: (column) => (area !== 'defines' && self ? ((tweakTargetInfo(area).columnSets ?? []).find((s) => s.columns.includes(column))?.field ?? column) : column),
    fieldOfList: (t) => t,
  };
}

/** The improvements a project adds, looked for once per pass: every unit's list of builds asks. */
const PASS_IMPROVEMENTS = new WeakMap<object, { of: ModProject['components']; count: number; found: ImprovementComponent[] }>();
function newImprovementsOf(ix: Pick<ViewIndex, 'project' | 'prefix'>): readonly ImprovementComponent[] {
  const of = ix.project?.components;
  if (!of) return [];
  const known = PASS_IMPROVEMENTS.get(ix);
  if (known && known.of === of && known.count === of.length) return known.found;
  const found = of.filter((c): c is ImprovementComponent => isNew(c, 'improvement'));
  PASS_IMPROVEMENTS.set(ix, { of, count: of.length, found });
  return found;
}

/**
 * Rows this mod's new improvements write into another item's list (generate/improvement.ts): a build
 * action on each unit it is built by (Unit_Builds), and a row for each resource it works (Improvement_ResourceTypes,
 * the resource making the tile buildable and connecting it). Folded into that item's rows as the game ends with them,
 * and so into what a copy of it keeps (generate/order.ts writes the improvement first).
 */
export function improvementRowsFor(table: string, type: string, ix: Pick<ViewIndex, 'project' | 'prefix'>): { by: ImprovementComponent; row: ChildRow }[] {
  if (table !== 'Unit_Builds' && table !== 'Improvement_ResourceTypes') return [];
  const out: { by: ImprovementComponent; row: ChildRow }[] = [];
  for (const c of newImprovementsOf(ix)) {
    if (table === 'Unit_Builds' && (c.ext.builderUnits ?? []).includes(type)) out.push({ by: c, row: { BuildType: componentTypeName('build', c, ix.prefix) } });
    if (table === 'Improvement_ResourceTypes' && (c.ext.resourceTypes ?? []).includes(type)) out.push({ by: c, row: { ImprovementType: componentTypeName('improvement', c, ix.prefix), ResourceMakesValid: 1, ResourceTrade: 1 } });
  }
  return out;
}
function withImprovementRows(spec: ChildTableSpec, rows: ChildRow[], type: string, ix: ViewIndex): ChildRow[] {
  const more = improvementRowsFor(spec.table, type, ix).map((r) => r.row).filter((r) => !rows.some((o) => sameChildKey(spec, o, r)));
  return more.length ? [...rows, ...more] : rows;
}

/** A new item: its own values over its base as the game holds it when it is copied (none for one written fresh). */
function newView(c: NewComponent, ctx: ItemViewContext, ix: ViewIndex): ItemView {
  const table = kindTable(kindOf(c));
  const ownType = componentTypeName(c.area, c, ctx.prefix);
  const source = componentSourceType(c);
  // Its base: this mod's own item of that name (a promotion based on another of this mod's), else the game's
  // row after this mod's changes to it. Worked out on first use; a loop of bases reads nothing.
  let base: ItemView | undefined;
  let baseDone = false;
  let resolving = false;
  const baseView = (): ItemView | undefined => {
    if (baseDone) return base;
    if (resolving) return undefined;
    resolving = true;
    if (source && table) {
      const own = ix.own.get(table)?.get(source);
      if (own && own.id !== c.id) base = itemView(own, ctx);
      else if (!own) {
        const area = AREA_BY_TABLE.get(table);
        if (area) base = gameRowView(area, source, ctx);
      }
    }
    resolving = false;
    baseDone = true;
    return base;
  };

  const hooks = HOOK_COLUMNS[kindOf(c)] ?? {};
  // Its column edits, less the columns the app writes itself (its identity, texts, icon: refused by validation).
  const changes = table ? writableExtraColumns(table, c.columns) : c.columns;
  const setHere = (column: string): { value: unknown } | undefined => {
    const hook = hooks[column];
    const hooked = hook?.get(c, ix);
    if (hook?.over && hooked !== undefined) return { value: hooked };
    // Its own edits are written after what its bespoke parts write, so they win.
    if (isSet(changes[column])) return { value: table ? classAsWritten(table, column, changes[column], ctx) : changes[column] };
    if (isNew(c, 'promotion') && prereqOrClears(changes, c.ext.noPrereqOr).includes(column)) return { value: null };
    return hooked !== undefined ? { value: hooked } : undefined;
  };
  let getting = false;
  const get = memo((column: string): unknown => {
    const hit = setHere(column);
    if (hit) return hit.value;
    if (getting) return undefined;
    getting = true;
    try {
      return baseView()?.get(column);
    } finally {
      getting = false;
    }
  });

  const keptCtx = { component: c, project: ctx.project, prefix: ctx.prefix, sharedStarts: ix.sharedStarts };
  // Only the lists its kind writes (a hand edit may hold others).
  const ownEdit = (t: string) => (childTableSpec(t)?.kinds.includes(kindOf(c)) ? c.lists?.[t] : undefined);
  const keptFrom = (t: string): string | undefined => {
    const spec = childTableSpec(t);
    // A list keyed by another row of the item's (a build's lists on an improvement): the generator keeps that row's.
    if (spec?.baseParent) return source ? spec.baseParent(kindOf(c), source) : undefined;
    // The one rule the generator's keptBaseRowsOf reads too (childTables copiesBaseList).
    return copiesBaseList(c, t) ? source : undefined;
  };
  let keeping = false;
  const keptRows = memo((t: string): ChildRow[] => {
    const spec = childTableSpec(t);
    if (!spec) return [];
    // Rows every new item of the list's kinds starts with (a civilization's starting kit) stand in for a base it does not have.
    if (spec.startsWith && spec.kinds.includes(kindOf(c))) return spec.startsWith(keptCtx);
    const from = keptFrom(t);
    if (!from || keeping) return [];
    keeping = true;
    try {
      let rows: ChildRow[];
      if (from === source) rows = baseView()?.rows(t) ?? [];
      else {
        // Another row's list (a build's, for an improvement): that row's, as this mod's changes leave it.
        const area = areaOfList(t);
        rows = area ? gameRowView(area, from, ctx).rows(t) : (baseChildRows(t, from) as ChildRow[]);
      }
      return spec.kept ? spec.kept(rows, keptCtx) : rows;
    } finally {
      keeping = false;
    }
  });
  const rows = memo((t: string): ChildRow[] => {
    const spec = childTableSpec(t);
    const hookRows = hookListRows(c, t);
    // A list no spec knows is only a hook's.
    if (!spec) return hookRows?.set ?? [];
    const own = withImprovementRows(spec, withEdit(spec, withHookRows(spec, keptRows(t), hookRows), ownEdit(t)), ownType, ix);
    // A list that shares its game table with another (listTables.ts, sharedLists.ts): what this mod's items on the other
    // side write for it. A two-way list (an encyclopedia page's related pages, a branch's closed branches) is one list
    // whose rows are written twice: the rows this mod's other items write for it through their mirror are in the game too.
    if (partnerList(t)) return withOtherSide(t, own, otherSideRows(t, ownType, ctx.project, ctx.prefix, c, ix.sharedStarts));
    if (!spec.twoWay || !ctx.project) return own;
    const mirrored = mirroredRowsFrom(spec, ctx.project.components, ownType, listParentOf(spec, ctx.prefix))
      .map((m) => m.row)
      .filter((r) => !own.some((o) => sameChildKey(spec, o, r)));
    return [...own, ...mirrored];
  });

  /**
   * A new civilization's ability is written with it: its settings (0, off and blank are not written). Its free unit's
   * technology is read as set even with no free unit (it is then not written), so the rule that says it gives nothing
   * sees it, as format 8's view read the box.
   */
  const traitValue = (column: string): unknown => {
    if (!isNew(c, 'civilization')) return undefined;
    const m = c.ext.ability.columns[column];
    return m !== undefined && m !== 0 && m !== false && m !== '' && m !== '0' ? classAsWritten('Traits', column, m, ctx) : undefined;
  };
  /** A new civilization's leader: its own edits, else every personality box's starting value (generate/civilization.ts). */
  const leaderColumn = (column: string): unknown => {
    if (!isNew(c, 'civilization')) return undefined;
    const own = c.ext.leader.columns[column];
    return own !== undefined ? own : PERSONALITY_FIELDS.find((f) => f.column === column)?.start;
  };

  return {
    component: c,
    mode: 'new',
    area: kindOf(c),
    table,
    ownType,
    sourceType: source,
    project: ctx.project,
    prefix: ctx.prefix,
    context: ctx,
    value: (t, column) => (t === table ? get(column) : t === 'Traits' ? traitValue(column) : t === 'Leaders' ? leaderColumn(column) : undefined),
    get,
    changed: (column) => !!setHere(column),
    columnsSet: () => [...new Set([...Object.keys(changes), ...Object.keys(hooks)])].filter((col) => setHere(col)),
    editsList: (t) => !!hookListRows(c, t) || editTouches(ownEdit(t)),
    rows,
    ownEdit,
    before: baseView,
    keptRows,
    keptFrom,
    fieldOf: (column, t) => {
      // A new civilization's ability: its settings, shown by their column; its leader's boxes, by `Leaders.<column>`
      // (a leader and a civilization could share a column's name).
      if (t === 'Leaders') return `Leaders.${column}`;
      if (t && t !== table) return column;
      // A column its bespoke part writes (and its own edit does not): that part's control.
      const hook = hooks[column];
      if (hook && (hook.over ? hook.get(c, ix) !== undefined : !isSet(changes[column]) && hook.get(c, ix) !== undefined)) return hook.field;
      return column;
    },
    fieldOfList: (t) => HOOK_LIST_FIELD[kindOf(c)]?.[t] ?? (childTableSpec(t)?.editField || t),
  };
}

/**
 * What a new item starts from, by column, as it copies it: its base (a game row after this mod's changes to it, or this
 * mod's own item) with every column the base's table has a value for. A column that is NULL is left out, as `baseRow`
 * leaves it out. Undefined for an item written fresh and for a change.
 */
export function startingValues(view: ItemView): BaseValues | undefined {
  if (view.mode !== 'new' || !view.table) return undefined;
  const before = view.before();
  if (!before) return undefined;
  const columns = new Set<string>();
  let game: string | undefined;
  for (let v: ItemView | undefined = before; v; v = v.mode === 'new' ? v.before() : undefined) {
    if (v.mode === 'existing') game = v.ownType;
    if (v.component) for (const c of v.columnsSet()) columns.add(c);
  }
  const t = BASE_MAIN[view.table];
  for (const c of [...Object.keys(t?.usual ?? {}), ...Object.keys((game && t?.rows[game]) || {})]) columns.add(c);
  for (const change of view.project?.components ?? []) if (isTweak(change) && change.row.existing === game) for (const c of Object.keys(change.columns)) columns.add(c);
  const out: Record<string, string | number> = {};
  for (const c of columns) {
    const v = before.get(c);
    if (v !== null && v !== undefined) out[c] = typeof v === 'boolean' ? Number(v) : (v as string | number);
  }
  return out;
}

// ---------------------------------------------------------------------------
// What a new item gets from this mod's changes to its base.

/** A difference this mod makes to a new item's base, with the items of this mod behind it. */
interface InheritedRow {
  row: ChildRow;
  by: ModComponent[];
}

/** What a new item gets from this mod's other items' edits to the game row it is based on: see {@link inheritedFromChanges}. */
export interface InheritedFromChanges {
  /** The game row it is based on (UNIT_MECHANIZED_INFANTRY). */
  base: string;
  /** The items of this mod that edit that row: its changes to it, and items that write rows for it (an improvement's build on a worker). */
  sources: ModComponent[];
  /**
   * Columns of the base those changes leave other than the game's: the value it copies, the game's, the changes that
   * set it, and whether it applies: `box` when its own box replaces it, `written` when what it writes itself does (a
   * building only given free writes its own cost), undefined when it copies it.
   */
  columns: { column: string; value: unknown; game: unknown; by: ModComponent[]; own: 'box' | 'written' | undefined }[];
  /** Per list it copies: the rows those items add (or change) and the game's rows they take away. */
  lists: { table: string; added: InheritedRow[]; removed: InheritedRow[] }[];
}

const sameValue = (a: unknown, b: unknown) => (a ?? null) === (b ?? null) || (a !== null && a !== undefined && b !== null && b !== undefined && String(a) === String(b));
const sameRow = (a: ChildRow, b: ChildRow) => [...new Set([...Object.keys(a), ...Object.keys(b)])].every((k) => sameValue(a[k], b[k]));

/**
 * What a new item based on a game row gets from this mod's other items' edits to that row. Every edit of a row (a
 * change to it, an improvement's build action on a worker it lists, a resource an improvement lists) is written before
 * any copy of it (generate/order.ts), so the copy starts with the row and lists as they leave them: intended, and said
 * where the item is edited ("What it keeps") and by the rules that follow the item as it ends. Each difference names
 * the items behind it: a list row by the view of the base without each item in turn. Undefined for an item based on
 * none of the game's rows, or on one nothing of this mod edits.
 */
export function inheritedFromChanges(c: ModComponent, ctx: ItemViewContext): InheritedFromChanges | undefined {
  if (isTweak(c) || !ctx.project) return undefined;
  const view = itemView(c, ctx);
  const base = view.before();
  if (!base || base.mode !== 'existing' || !base.ownType) return undefined;
  const type = base.ownType;
  const area = base.area as TweakTarget;
  const changes = changesOf(indexOf(ctx), area, type);
  const others = ctx.project.components.filter((x) => !isTweak(x) && x.id !== c.id && editedTypes(x).includes(type));
  const editors: ModComponent[] = [...changes, ...others];
  if (editors.length === 0) return undefined;
  const game = base.before();
  if (!game) return undefined;
  const project = ctx.project;
  // The base as the project leaves it without one of its editors: what that editor adds or takes away.
  const without = new Map<string, ItemView>();
  const baseWithout = (e: ModComponent): ItemView => {
    let v = without.get(e.id);
    if (!v) without.set(e.id, (v = gameRowView(area, type, viewContext({ ...project, components: project.components.filter((x) => x.id !== e.id) }, ctx.prefix))));
    return v;
  };
  const columns: InheritedFromChanges['columns'] = [];
  if (base.table) {
    const named = [...new Set(changes.flatMap((x) => Object.keys(x.columns)))];
    for (const column of named) {
      const value = base.get(column);
      const was = game.get(column);
      if (sameValue(value, was)) continue;
      const box = isSet((c.columns as Record<string, unknown>)[column]);
      columns.push({ column, value, game: was, by: changes.filter((x) => isSet(x.columns[column])), own: box ? 'box' : view.changed(column) ? 'written' : undefined });
    }
  }
  const lists: InheritedFromChanges['lists'] = [];
  for (const t of cloneChildTables(kindOf(c)).filter((x) => copiesBaseList(c, x.table))) {
    const spec = childTableSpec(t.table);
    if (!spec) continue;
    const now = base.rows(t.table);
    const was = game.rows(t.table);
    const has = (rows: ChildRow[], r: ChildRow) => rows.some((w) => sameChildKey(spec, w, r) && sameRow(w, r));
    const byOf = (r: ChildRow, added: boolean): ModComponent[] => {
      const found = editors.filter((e) => has(baseWithout(e).rows(t.table), r) !== added);
      return found.length ? found : editors;
    };
    const added = now.filter((r) => !has(was, r)).map((row) => ({ row, by: byOf(row, true) }));
    const removed = was.filter((w) => !now.some((r) => sameChildKey(spec, r, w))).map((row) => ({ row, by: byOf(row, false) }));
    if (added.length || removed.length) lists.push({ table: t.table, added, removed });
  }
  if (!columns.length && !lists.length) return undefined;
  const used = new Set([...columns.flatMap((x) => x.by), ...lists.flatMap((l) => [...l.added, ...l.removed].flatMap((r) => r.by))].map((x) => x.id));
  return { base: type, sources: editors.filter((e) => used.has(e.id)), columns, lists };
}

/** This mod's names by Type, for one list of items and prefix: words about a list look up every Type in it, so not item by item. */
const OWN_NAMES = new WeakMap<readonly ModComponent[], Map<string, ReadonlyMap<string, string>>>();
function ownNamesByType(components: readonly ModComponent[], prefix: string): ReadonlyMap<string, string> {
  const byPrefix = OWN_NAMES.get(components) ?? new Map<string, ReadonlyMap<string, string>>();
  OWN_NAMES.set(components, byPrefix);
  const known = byPrefix.get(prefix);
  if (known) return known;
  const names = new Map<string, string>();
  // The class a unit or building had until it was made unique comes last: whoever still names it named that item.
  const once = new Map<string, string>();
  for (const c of components) {
    if (isTweak(c)) continue;
    const name = c.name.trim() || 'Unnamed';
    const add = (to: Map<string, string>, type: string) => { if (!to.has(type)) to.set(type, name); };
    add(names, componentTypeName(c.area, c, prefix));
    if (isNew(c, 'unit') || isNew(c, 'building')) add(c.ext.availability.mode === 'unique' ? once : names, componentTypeName(c.area === 'unit' ? 'unitClass' : 'buildingClass', c, prefix));
  }
  for (const [type, name] of once) if (!names.has(type)) names.set(type, name);
  byPrefix.set(prefix, names);
  return names;
}

/**
 * The name typed for this mod's item whose game name `type` is, or whose own class it is (a picker of classes offers
 * this mod's unit or building by its class), else undefined: for words a beginner reads (no raw game names).
 */
export function ownTypeName(type: string, ctx: ItemViewContext): string | undefined {
  return ctx.project && ownNamesByType(ctx.project.components, ctx.prefix).get(type);
}

/** This mod's names for words about a list's row (childTables describeChildRow). */
export const ownNamesIn = (ctx: ItemViewContext): TypeNames => (type) => ownTypeName(type, ctx);

/** A Type's name for a sentence: this mod's item's, else the game's. */
export const typeNameOf = (type: string, ctx: ItemViewContext): string => ownTypeName(type, ctx) ?? gameTypeLabel(type);

/** Words with every game name of this mod's own items in them replaced by the item's name (see {@link ownTypeName}). */
export function withOwnNames(words: string, ctx: ItemViewContext): string {
  return words.replace(/\b[A-Z][A-Z0-9]*_[A-Z0-9_]*[A-Z0-9]\b/g, (t) => ownTypeName(t, ctx) ?? t);
}

/**
 * The effects a new item keeps from its base and leaves as they are: the rows of the lists it copies that are effects
 * (cloneCoverage.ts), as it copies them (with this mod's changes to its base), less the rows it removes or sets itself.
 * None for a change, or with no copied effects.
 */
export function keptEffects(view: ItemView): { table: string; rows: ChildRow[] }[] {
  const c = view.component;
  if (!c || isTweak(c) || view.mode !== 'new') return [];
  const out: { table: string; rows: ChildRow[] }[] = [];
  for (const t of cloneChildTables(kindOf(c)).filter((x) => copiesBaseList(c, x.table))) {
    if (t.role !== 'effect') continue;
    const spec = childTableSpec(t.table);
    if (!spec) continue;
    const edit = view.ownEdit(t.table);
    const rows = view.keptRows(t.table).filter((r) => !(edit?.removed ?? []).some((k) => sameChildKey(spec, r, k)) && !(edit?.added ?? []).some((a) => sameChildKey(spec, a, r)));
    if (rows.length) out.push({ table: t.table, rows });
  }
  return out;
}
