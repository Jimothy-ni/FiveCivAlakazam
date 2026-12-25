import { isOtherModSchema, newerLearnedPart } from './otherMods';
import { isMapScriptInfo, isProjectPack, newerPackPart } from './packFiles';
/**
 * Project-file load pipeline: rough-envelope validation, version-by-version
 * migration, and identity normalisation, kept Electron-free so it can be unit
 * tested directly and reused by the renderer.
 *
 * The pipeline is deliberately staged (read JSON → assert envelope → migrate →
 * normalise) so each step has one job and a load bug is easy to localise:
 *
 *   const project = loadProject(JSON.parse(text));
 */

import { validTrainingLimit } from './unitLimits';
import { isFitKey, PICTURE_FITS, PICTURES, pictureKindOf } from './art/pictures';
import { isGameplayRule } from './gameplay';
import { effectsAsTables, freePromotionsByUnitType, legacyRowsAsChanges } from './migrateFormat13';
import { CURRENT_FORMAT_VERSION, helpTextColumn, isNew, isTweak, type ChildRow, type ChildRowKey, type ChildRowsEdit, type ComponentKind, type TweakTarget } from './types';
import type { ModComponent as CurrentComponent, ModProject as CurrentProject } from './types';
import { CLONED_ROW_KINDS, FORMAT_9_DEFAULTS, normalizeFormat9Component, type Format9Kind, type CivilizationComponent, type Format10Properties, type ModComponent, type ModProject } from './format9';
import { DLC_PACKAGES, PACKAGE_CHOICES, PACKAGE_IDS, cleanGuid, packageByGuid, packageById, requiredPackages } from './schema/packages';
import type { ModProperties, PackageChoices } from './types';
import { validateProjectWithNeeds } from './validate';
import { abilityIdentity, componentTypeName, dbFragment, hasTypeFragment, leaderIdentity, normalizeTypePrefix, toTypeFragment, withNamesAsBefore, type NamedItem } from './ids';
import { toFormat16 } from './migrateFormat16';
import { andList, messageHead, withArticle, quotedName } from './format';
import { DamagedProjectError } from './damagedProject';
import { childTableSpec, componentSourceType, describeChildRow, keptBaseRowsOf, sameChildKey } from './schema/childTables';
import { baseChildRows, PLACED_LISTS } from './schema/baseRows';
import { gameNameOf } from './generate/shared';
import { listWords } from './schema/listWords';
import { COMPONENT_DEFS, COMPONENT_KINDS, normalizeComponent } from './registry';
import { buildingClassOfType, unitClassOfType, viewContext } from './itemView';
import { itemCalendar } from './schema/gameSpeedCalendar';
import { ERA_TECH_SPANS, eraTechSpan, freeTechSpot } from './schema/tableFields/technologies';
import { columnWords } from './schema/tableFields';
import { CITY_LOOK_COLUMNS, CITY_LOOKS, PERSONALITY_FIELDS, RESOURCE_USAGE_BY_CLASS } from './schema/civ5data';
import { BUILDING_BY_TYPE, UNIT_BY_TYPE } from './schema/catalog';
import { TWEAK_TARGETS, tweakTargetInfo } from './schema/tweaks';

function isObject(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

/** A setting of Mod properties as the page names it. */
const PROPERTY_WORDS = {
  name: 'mod name',
  teaser: 'one-line summary',
  description: 'description',
  authors: 'author',
  guid: 'mod id',
  typePrefix: 'identifier prefix',
  frozenTypePrefix: 'identifier prefix',
  version: 'version',
  affectsSavedGames: '“Games saved with this mod need it to load” box',
  supportsSinglePlayer: '“Single player” box',
  supportsMultiplayer: '“Multiplayer” box',
  supportsHotSeat: '“Hot seat” box',
  requiresGodsAndKings: 'choice for Gods and Kings',
  requiresBraveNewWorld: 'choice for Brave New World',
} as const;

/**
 * Field-level structural checks for the properties block. The rest of the
 * pipeline (validation, generation, the .modinfo) reads these as their declared
 * scalar types, so a wrong type here must be rejected at the door rather than
 * crashing later (e.g. `properties.name.trim()` on a number).
 */
function assertProperties(props: Record<string, unknown>): void {
  const scalar = (key: keyof typeof PROPERTY_WORDS, type: 'string' | 'number' | 'boolean') => {
    if (key in props && props[key] !== undefined && typeof props[key] !== type) {
      const should = { string: 'words in quotes', number: 'a number, without quotes', boolean: 'true or false, without quotes' }[type];
      throw new DamagedProjectError(`its ${PROPERTY_WORDS[key]}, under Mod properties, cannot be read`, `properties.${key} should be ${should}`);
    }
  };
  for (const key of ['name', 'teaser', 'description', 'authors', 'guid', 'typePrefix', 'frozenTypePrefix'] as const) {
    scalar(key, 'string');
  }
  scalar('version', 'number');
  for (const key of [
    'affectsSavedGames',
    'supportsSinglePlayer',
    'supportsMultiplayer',
    'supportsHotSeat',
    'requiresGodsAndKings',
    'requiresBraveNewWorld',
  ] as const) {
    scalar(key, 'boolean');
  }
  if (props.pictureFiles !== undefined && props.pictureFiles !== 'compressed' && props.pictureFiles !== 'exact') {
    throw new DamagedProjectError('its choice for “Saving big pictures”, under Mod properties, is not one 5CAM knows', 'properties.pictureFiles should be “compressed” or “exact”');
  }
  if (typeof props.name !== 'string') {
    throw new DamagedProjectError('it has no mod name', 'properties.name should be words in quotes');
  }
  if (props.modRelationships !== undefined && !Array.isArray(props.modRelationships)) {
    throw new DamagedProjectError('its rules about other mods (Mod properties, “If this mod needs another mod”) cannot be read', 'properties.modRelationships should be a list');
  }
  (props.modRelationships as unknown[] | undefined)?.forEach((r, i) => {
    if (!isObject(r)) throw new DamagedProjectError(`rule ${i + 1} about another mod (Mod properties, “If this mod needs another mod”) cannot be read`, `entry ${i + 1} of properties.modRelationships`);
    for (const [key, words] of [['id', 'mod id'], ['title', 'mod name']] as const) {
      if (r[key] !== undefined && r[key] !== null && typeof r[key] !== 'string') {
        throw new DamagedProjectError(`the ${words} in rule ${i + 1} about another mod (Mod properties, “If this mod needs another mod”) cannot be read`, `${key} in entry ${i + 1} of properties.modRelationships should be words in quotes`);
      }
    }
  });
  // Format 11: a choice per expansion or pack, by its id (schema/packages.ts).
  if (props.packages !== undefined) {
    if (!isObject(props.packages)) throw new DamagedProjectError('its choices of expansions and packs, under Mod properties, cannot be read', 'properties.packages should be a set of choices, in { }');
    for (const [id, choice] of Object.entries(props.packages)) {
      if (!PACKAGE_IDS.has(id)) throw new DamagedProjectError('it has a choice for an expansion or pack that 5CAM does not know', `properties.packages names ${JSON.stringify(id)}`);
      if (!PACKAGE_CHOICES.includes(choice as never)) throw new DamagedProjectError(`its choice for ${packageById(id as (typeof DLC_PACKAGES)[number]['id']).name}, under Mod properties, is not one 5CAM knows`, `properties.packages.${id} should be one of ${PACKAGE_CHOICES.map((x) => JSON.stringify(x)).join(', ')}`);
    }
  }
}

/** Field-level structural checks for one component, pointing at its index. */
function assertComponentShape(c: unknown, index: number, format: number): void {
  if (!isObject(c)) {
    throw new DamagedProjectError(`part ${index + 1} of your mod cannot be read`, `entry ${index + 1} of components should be a part, in { }`);
  }
  if (typeof c.id !== 'string' || !c.id) {
    throw damaged(index, c.name, undefined, 'its hidden number is missing', 'id, words in quotes that no other part has');
  }
  // Format 10 holds one item edit; older files hold the format-9 shapes, checked against what its factory made.
  if (format >= 10) return assertItemEditShape(c, index);
  // Only the kinds format 9 had: a Great Work and a religion came later, a city focus,
  // a unit type and an ancient ruin reward and an encyclopedia page, so an older file holding one
  // is not one this app wrote.
  if (typeof c.kind !== 'string' || !Object.hasOwn(FORMAT_9_DEFAULTS, c.kind)) {
    throw damaged(index, c.name, undefined, '5CAM does not know its kind', `kind is ${JSON.stringify(c.kind) ?? 'missing'}`);
  }
  if (typeof c.name !== 'string') {
    throw damaged(index, c.name, c.kind, 'it has no name', 'name should be words in quotes');
  }
  if (c.dbName !== undefined && typeof c.dbName !== 'string') {
    throw damaged(index, c.name, c.kind, `${HIDDEN_NAME} cannot be read`, 'dbName should be words in quotes');
  }
  // A nested field the factory makes as a list or a record must be one when it
  // is present; anything else would crash the editors, validation and export
  // later with a raw TypeError instead of a message here.
  const defaults = FORMAT_9_DEFAULTS[c.kind as Format9Kind] as Record<string, unknown>;
  for (const [key, def] of Object.entries(defaults)) {
    const value = c[key];
    if (value === undefined || value === null || def === null || def === undefined) continue;
    if (Array.isArray(def) ? !Array.isArray(value) : isObject(def) && !isObject(value)) {
      throw damagedField(index, c.name, c.kind, key);
    }
  }
  // Format 9: every item's own-row settings (`changes`) and a civilization's leader settings (`leaderChanges`) are
  // sets of columns; empty (null) or a list is a hand edit that would crash validation and export later.
  if (format >= 9) {
    for (const key of ['changes', 'leaderChanges']) {
      if (c[key] !== undefined && !isObject(c[key])) throw damagedField(index, c.name, c.kind as string, key, 'it is not a set of settings');
    }
  }
}

/** Field-level structural checks for one art asset, pointing at its index. */
function assertAssetShape(a: unknown, index: number): void {
  const which = `picture or sound ${index + 1}`;
  const entry = `entry ${index + 1} of assets`;
  if (!isObject(a)) {
    throw new DamagedProjectError(`${which} cannot be read`, `${entry} should be in { }`);
  }
  if (typeof a.id !== 'string' || !a.id) {
    throw new DamagedProjectError(`the hidden number of ${which} is missing`, `id in ${entry}`);
  }
  if (typeof a.fileName !== 'string' || !a.fileName) {
    throw new DamagedProjectError(`the file name of ${which} is missing`, `fileName in ${entry}`);
  }
}

/**
 * Formats no version ended on that this version reads as its own (format 14:
 * read as 13 by 0.4.x, and by this version as 15, which holds all it held). A number taken by one is never reused:
 * the format after them is 15.
 */
export const DEV_FORMATS: readonly number[] = [14];

/** One entry of an item's `translations` as types.ts `Translation` holds it. */
function isTranslation(v: unknown): boolean {
  if (!isObject(v) || typeof v.key !== 'string' || typeof v.of !== 'string' || !isObject(v.words) || !Object.values(v.words).every((w) => typeof w === 'string')) return false;
  for (const k of ['gender', 'article']) if (v[k] !== undefined && !(isObject(v[k]) && Object.values(v[k]).every((g) => typeof g === 'string'))) return false;
  return v.plural === undefined || (isObject(v.plural) && Object.values(v.plural).every((x) => typeof x === 'boolean'));
}

/** A project only a newer 5CAM can open: refused, never treated as damaged (main/projectFiles.ts opens no backup for it). */
export class NewerProjectError extends Error {}

/**
 * Validate that a parsed JSON document has the shape of a project before any
 * migration touches it. A bare cast otherwise turns a corrupt or hand-edited
 * file into confusing crashes deep in the renderer.
 *
 * It guards the envelope (version, properties, the two arrays), rejects a file
 * from a *newer* app, then decodes the nested shape field by field —
 * properties' scalar types and each component/asset's identity fields — so a
 * malformed file fails here with a message that points at the offending part.
 * Gameplay/semantic validation (real Type references, ranges) stays in
 * {@link ./validate}, which can now assume a structurally sound project.
 */
export function assertProjectEnvelope(value: unknown): asserts value is { formatVersion: number } & Record<string, unknown> {
  if (typeof value !== 'object' || value === null) {
    throw new Error('That file is not a 5CAM project.');
  }
  const p = value as Record<string, unknown>;
  if (typeof p.formatVersion !== 'number' || !Number.isInteger(p.formatVersion) || p.formatVersion < 1) {
    throw new DamagedProjectError('it does not say which version of the project file it is', `formatVersion should be a whole number, ${CURRENT_FORMAT_VERSION} for a file this 5CAM saved`);
  }
  // Format 14 is read as format 15, which holds all it held.
  if (p.formatVersion > CURRENT_FORMAT_VERSION && !DEV_FORMATS.includes(p.formatVersion)) {
    throw new Error(
      `This project was created by a newer version of 5CAM (project format ${p.formatVersion}). This version opens project formats up to ${CURRENT_FORMAT_VERSION}: open it with the version that saved it, or a later one.`
    );
  }
  if (!isObject(p.properties)) {
    throw new DamagedProjectError('its Mod properties are missing', 'properties');
  }
  if (!Array.isArray(p.components) || !Array.isArray(p.assets)) {
    throw new DamagedProjectError('its list of parts or of pictures is missing', `${Array.isArray(p.components) ? 'assets' : 'components'} should be a list`);
  }
  assertProperties(p.properties);
  // Format 11 replaced the expansion tick boxes with a choice per package: a file holding both was edited by hand, and
  // which one it means cannot be told.
  const oldBoxes = ['requiresGodsAndKings', 'requiresBraveNewWorld'].filter((k) => k in (p.properties as Record<string, unknown>));
  if (p.formatVersion >= 11 && oldBoxes.length > 0) {
    throw new DamagedProjectError(
      'it says in two ways which expansions the mod needs, an old one and a new one, so 5CAM cannot tell which you mean',
      `delete ${oldBoxes.map((k) => `properties.${k}`).join(' and ')}; the choices in properties.packages then count`
    );
  }
  p.components.forEach((c, i) => assertComponentShape(c, i, p.formatVersion as number));
  p.assets.forEach(assertAssetShape);
  // A purpose or setting only a newer 5CAM writes (formats 13 and 15 gained optional pack fields without a new number,
  // packFiles.ts PACK_FILE_KEYS): said as such, not as damage, so the file is not swapped for its backup.
  const newer = newerPackPart(p.pack);
  if (newer) throw new NewerProjectError(`This project was made by a newer 5CAM, or changed by hand. Update 5CAM to open it, or undo the hand change. (Its Maps and media use ${newer}, which this version does not know.)`);
  // What 5CAM read of another mod (a rule's `learned`, format 15): a key only a newer 5CAM writes is said as
  // such, as for Maps and media; a record of the wrong shape is damage.
  const newerRule = newerLearnedPart((p.properties as Record<string, unknown>).modRelationships);
  if (newerRule) throw new NewerProjectError(`This project was made by a newer 5CAM, or changed by hand. Update 5CAM to open it, or undo the hand change. (What it read of another mod uses ${newerRule}, which this version does not know.)`);
  for (const r of ((p.properties as Record<string, unknown>).modRelationships as unknown[] | undefined) ?? []) {
    const learned = (r as { learned?: unknown } | null)?.learned;
    if (learned !== undefined && !isOtherModSchema(learned)) {
      throw new DamagedProjectError('what 5CAM had read of another mod (Mod properties, “If this mod needs another mod”) cannot be used', 'learned in properties.modRelationships; if you delete it, the project opens and you can choose that mod again');
    }
  }
  // A map script's declaration that cannot be read is dropped, not refused: it is read again from the script itself
  // (main/projectFiles.ts fillMapInfo).
  const packFiles = (p.pack as { files?: unknown } | null | undefined)?.files;
  for (const f of Array.isArray(packFiles) ? (packFiles as Record<string, unknown>[]) : []) {
    if (f && typeof f === 'object' && f.mapInfo !== undefined && !isMapScriptInfo(f.mapInfo)) delete f.mapInfo;
  }
  // What some earlier builds kept of a script's end.
  for (const a of p.assets as Record<string, unknown>[]) delete a.script;
  if (p.pack !== undefined && !isProjectPack(p.pack)) throw new DamagedProjectError('something under Maps and media cannot be read', 'pack');
  // Components and assets are found by id; two sharing one would make every
  // edit to one silently change the other, so a file like that is refused.
  const firstById = new Map<string, Record<string, unknown>>();
  for (const c of p.components as Record<string, unknown>[]) {
    const other = firstById.get(c.id as string);
    if (other) {
      throw new DamagedProjectError(`${quotedName(String(other.name))} and ${quotedName(String(c.name))} have the same hidden number, so 5CAM cannot tell them apart`, `both parts have the id ${JSON.stringify(c.id)}; give one of them another`);
    }
    firstById.set(c.id as string, c);
  }
  const assetById = new Map<string, Record<string, unknown>>();
  for (const a of p.assets as Record<string, unknown>[]) {
    const other = assetById.get(a.id as string);
    if (other) {
      throw new DamagedProjectError(
        `the files “${String(other.originalName ?? other.fileName)}” and “${String(a.originalName ?? a.fileName)}” have the same hidden number, so 5CAM cannot tell them apart`,
        `both entries of assets have the id ${JSON.stringify(a.id)}; give one of them another`
      );
    }
    assetById.set(a.id as string, a);
  }
}

// A usable frozen fragment for a name, or undefined when there's nothing to
// freeze yet. `toTypeFragment` falls back to 'UNNAMED' for a name with no letter A to Z or digit;
// locking that in would give two such items one Type, so an old file's is left unset here and made from the item's id
// (ids.ts dbFragment) until its first export freezes it (freezeDatabaseIds).
function freezableFragment(name: string): string | undefined {
  return hasTypeFragment(name) ? toTypeFragment(name) : undefined;
}

function freezeFormat9Ids(project: ModProject): ModProject {
  let changed = false;
  const components = project.components.map((c) => {
    let next = c;
    if (!(next.dbName && next.dbName.trim())) {
      const frag = freezableFragment(next.name);
      if (frag) {
        next = { ...next, dbName: frag };
        changed = true;
      }
    }
    // A civilization's leader and trait are separate database identities; freeze
    // them too so renaming the leader/trait never moves LEADER_*/TRAIT_*.
    if (next.kind === 'civilization') {
      const civ = next;
      let leaderDbName = civ.leaderDbName;
      let trait = civ.trait;
      if (!(leaderDbName && leaderDbName.trim())) leaderDbName = freezableFragment(civ.leaderName) ?? leaderDbName;
      if (!(trait.dbName && trait.dbName.trim())) {
        const frag = freezableFragment(civ.trait.name || (hasTypeFragment(civ.name) ? `${civ.name} Trait` : ''));
        if (frag) trait = { ...trait, dbName: frag };
      }
      if (leaderDbName !== civ.leaderDbName || trait !== civ.trait) {
        next = { ...civ, trait, ...(leaderDbName !== undefined ? { leaderDbName } : {}) };
        changed = true;
      }
    }
    return next;
  });

  // Baseline the project-wide Type prefix the same way component ids are frozen.
  // The prefix namespaces every generated Type, so once the project has frozen
  // content (its identities are now committed) a later change to the prefix
  // would silently rewrite all of them — breaking saves and dependent mods.
  // Record the prefix at that point so validation can catch a later change.
  // An empty/contentless project keeps it unset, leaving the prefix freely
  // editable until there is something to protect.
  let properties = project.properties;
  if (properties.frozenTypePrefix === undefined && components.some((c) => c.dbName && c.dbName.trim())) {
    properties = { ...properties, frozenTypePrefix: normalizeTypePrefix(properties.typePrefix) };
    changed = true;
  }

  return changed ? { ...project, properties, components } : project;
}

/**
 * Deliberately re-baseline the frozen prefix to the current {@link
 * ModProperties.typePrefix}. This is the explicit "I intend this to be a new mod
 * identity" action that releases the {@link freezeDatabaseIds} lock — every
 * component's database `Type` changes, so existing saves and dependent mods that
 * referenced the old identifiers will no longer match.
 */
export function rebaselineTypePrefix(project: CurrentProject): CurrentProject {
  return {
    ...project,
    properties: { ...project.properties, frozenTypePrefix: normalizeTypePrefix(project.properties.typePrefix) },
  };
}

/** v1 → v2: give every component a stable `dbName` derived from its name. */
function migrateV1toV2(project: ModProject): ModProject {
  return { ...freezeFormat9Ids(project), formatVersion: 2 };
}

/** v2 → v3: freeze each civilization's leader and trait database identities. */
function migrateV2toV3(project: ModProject): ModProject {
  return { ...freezeFormat9Ids(project), formatVersion: 3 };
}

/**
 * v3 → v4: baseline the project-wide Type prefix. An existing project already
 * has frozen content, so {@link freezeFormat9Ids} records its current prefix as
 * the frozen baseline — locking in the identity the exported mod already has.
 */
function migrateV3toV4(project: ModProject): ModProject {
  return { ...freezeFormat9Ids(project), formatVersion: 4 };
}

/**
 * v4 → v5: drop the redundant `uniqueComponentIds` list from civilizations. The
 * authoritative link is each child's `availability.civilizationComponentId`, so
 * the reverse list is now derived (`uniquesForCivilization`) rather than stored.
 */
function migrateV4toV5(project: ModProject): ModProject {
  const components = project.components.map((c) => {
    if (c.kind !== 'civilization' || !('uniqueComponentIds' in c)) return c;
    const next: CivilizationComponent = { ...c };
    delete next.uniqueComponentIds;
    return next;
  });
  return { ...freezeFormat9Ids({ ...project, components }), formatVersion: 5 };
}

/**
 * v5 → v6:
 * values whose meaning changed keep the meaning they had.
 *
 * - An era's research cost of 100 meant "the same as the era it is based on":
 *   format 5 wrote nothing for it. Now any set value is written, so it becomes
 *   unset (null), which still writes nothing.
 * - A building's Quote extra column (a text key) is now the wonder quote
 *   field, which the app writes itself; the key moves there and is written as
 *   before (generate/building.ts writes a text-key quote as the key).
 */
function migrateV5toV6(project: ModProject): ModProject {
  // A format-5 file's fields, as they were (typed until format 8).
  const components = project.components.map((component) => {
    const c = component as unknown as Record<string, unknown> & { kind: string; quote?: string; extraColumns?: Record<string, unknown> };
    if (c.kind === 'era' && c.researchPercent === 100) return { ...c, researchPercent: null } as unknown as typeof component;
    if (c.kind === 'building' && c.extraColumns && typeof c.extraColumns.Quote === 'string') {
      const { Quote, ...rest } = c.extraColumns;
      return { ...c, quote: (c.quote ?? '').trim() ? c.quote : String(Quote), extraColumns: rest } as unknown as typeof component;
    }
    return component;
  });
  return { ...project, components, formatVersion: 6 };
}

/**
 * The add-on fields a change to the game had up to format 6, each with the list
 * it wrote (generate/tweak.ts as format 6 had it) and the area it was written for.
 */
const FORMAT_6_ADD_ONS = {
  addFreePromotions: { table: 'Unit_FreePromotions', area: 'unit' },
  addYieldFromKills: { table: 'Unit_YieldFromKills', area: 'unit' },
  yieldChanges: { table: 'Building_YieldChanges', area: 'building' },
  addSeaPlotYieldChanges: { table: 'Building_SeaPlotYieldChanges', area: 'building' },
  addResourceYieldChanges: { table: 'Building_ResourceYieldChanges', area: 'building' },
  addTerrainYieldChanges: { table: 'Building_TerrainYieldChanges', area: 'building' },
  addSpecialistYieldChanges: { table: 'Building_SpecialistYieldChanges', area: 'building' },
  addFreeUnits: { table: 'Building_FreeUnits', area: 'building' },
  addLocalResourceOrs: { table: 'Building_LocalResourceOrs', area: 'building' },
  addRequiresBuildingsInCity: { table: 'Building_ClassesNeededInCity', area: 'building' },
} as const;

type AddOn = keyof typeof FORMAT_6_ADD_ONS;

/**
 * One list's edit, built in the order the format-6 generator wrote its add-on:
 * `set` deletes the row of that key and inserts it again (the last of a key
 * wins), `remove` deletes it. A key both set and removed ends as the last
 * statement left it.
 */
class EditBuilder {
  private readonly rows = new Map<string, { row?: ChildRow; key: ChildRowKey }>();
  constructor(private readonly keyColumns: readonly string[]) {}
  private id(row: ChildRowKey): string {
    return JSON.stringify(this.keyColumns.map((k) => row[k]));
  }
  set(row: ChildRow): void {
    const key = Object.fromEntries(this.keyColumns.map((k) => [k, row[k]!])) as ChildRowKey;
    this.rows.delete(this.id(key));
    this.rows.set(this.id(key), { row, key });
  }
  remove(key: ChildRowKey): void {
    this.rows.delete(this.id(key));
    this.rows.set(this.id(key), { key });
  }
  edit(): ChildRowsEdit | undefined {
    const added = [...this.rows.values()].flatMap((r) => (r.row ? [r.row] : []));
    const removed = [...this.rows.values()].flatMap((r) => (r.row ? [] : [r.key]));
    if (added.length === 0 && removed.length === 0) return undefined;
    return { ...(added.length ? { added } : {}), ...(removed.length ? { removed } : {}) };
  }
}

/** The add-ons that were maps of yields (the rest were lists). */
const MAP_ADD_ONS: ReadonlySet<AddOn> = new Set<AddOn>(['addYieldFromKills', 'yieldChanges', 'addSeaPlotYieldChanges']);

const isNumber = (v: unknown): v is number => typeof v === 'number' && Number.isFinite(v);

/**
 * The list edit a format-6 add-on stood for, exactly as the format-6 generator
 * wrote it: a promotion, resource or required building given once; a yield
 * map's 0 removed the game's row and any other number replaced it; a keyed
 * yield's rows replaced the row of their key, then its 0s removed theirs (so a
 * key set to a number and to 0 ended removed); a free unit replaced its row; a
 * required building was written as its class, looked up when the mod loaded.
 * Undefined when it wrote nothing.
 *
 * What format 6 refused to export is never dropped: a blank name, a count
 * below 1, or a building with no class (not in the game, or this mod's deleted
 * one) is carried into the row as it is, so validation names it the same way;
 * a value that is not a number where one belongs (text, null), which only a
 * hand edit makes, refuses the file as a wrongly shaped add-on is (`bad`).
 */
function addOnEdit(field: AddOn, value: unknown, classOf: (type: string) => string | undefined, bad: (why: string) => never): ChildRowsEdit | undefined {
  const list = (v: unknown): unknown[] => (Array.isArray(v) ? v : []);
  const text = (v: unknown, what: string): string => (typeof v === 'string' ? v : bad(`${what} ${JSON.stringify(v)} is not a name`));
  const amount = (v: unknown, what: string): number => (isNumber(v) ? v : bad(`${what} ${JSON.stringify(v)} is not a number`));
  const record = (v: unknown): Record<string, unknown> => (isObject(v) ? v : bad(`${JSON.stringify(v)} is not a row`));
  switch (field) {
    case 'addFreePromotions': {
      const b = new EditBuilder(['PromotionType']);
      for (const p of list(value)) b.set({ PromotionType: text(p, 'the promotion') });
      return b.edit();
    }
    case 'addLocalResourceOrs': {
      const b = new EditBuilder(['ResourceType']);
      for (const r of list(value)) b.set({ ResourceType: text(r, 'the resource') });
      return b.edit();
    }
    case 'addRequiresBuildingsInCity': {
      const b = new EditBuilder(['BuildingClassType']);
      for (const building of list(value).map((x) => text(x, 'the building'))) b.set({ BuildingClassType: (building && classOf(building)) || building });
      return b.edit();
    }
    case 'addYieldFromKills':
    case 'yieldChanges':
    case 'addSeaPlotYieldChanges': {
      const b = new EditBuilder(['YieldType']);
      for (const [y, v] of Object.entries(isObject(value) ? value : {})) {
        const n = amount(v, `the ${y} amount`);
        if (n === 0) b.remove({ YieldType: y });
        else b.set({ YieldType: y, Yield: n });
      }
      return b.edit();
    }
    case 'addResourceYieldChanges':
    case 'addTerrainYieldChanges':
    case 'addSpecialistYieldChanges': {
      const [keyField, column] =
        field === 'addResourceYieldChanges' ? ['resourceType', 'ResourceType'] : field === 'addTerrainYieldChanges' ? ['terrainType', 'TerrainType'] : ['specialistType', 'SpecialistType'];
      const b = new EditBuilder([column, 'YieldType']);
      const rows = list(value).map((x) => {
        const r = record(x);
        return { key: text(r[keyField] ?? '', `its ${keyField}`), yieldType: text(r.yieldType ?? '', 'its yield'), n: amount(r.amount, 'its amount') };
      });
      for (const r of rows) if (r.n !== 0) b.set({ [column]: r.key, YieldType: r.yieldType, Yield: r.n });
      for (const r of rows) if (r.n === 0) b.remove({ [column]: r.key, YieldType: r.yieldType });
      return b.edit();
    }
    case 'addFreeUnits': {
      const b = new EditBuilder(['UnitType']);
      for (const x of list(value)) {
        const u = record(x);
        b.set({ UnitType: text(u.unitType ?? '', 'the unit'), NumUnits: amount(u.count, 'the count') });
      }
      return b.edit();
    }
  }
}

/**
 * v6 → v7: a change's typed add-ons become lists of its
 * `childRows`, so a change edits them like every other list (and can remove
 * the game's own rows of them). Each add-on becomes the edit of its table that
 * writes the same rows ({@link addOnEdit}); add-ons of another area than the
 * change's were never written and go. The change's own edit of an add-on's
 * table, which the format-6 generator never wrote (no editor showed it), is
 * replaced. A wrongly shaped add-on is refused, as the loader refused it
 * before (it was a field of the factory then).
 */
function migrateV6toV7(project: ModProject): ModProject {
  const context = viewContext(asCurrentProject(project), normalizeTypePrefix(project.properties.typePrefix));
  const classOf = (type: string) => buildingClassOfType(type, context);
  const components = project.components.map((c, index) => {
    if (c.kind !== 'tweak') return c;
    const old = c as unknown as Record<string, unknown>;
    const next = { ...old };
    const childRows: Record<string, ChildRowsEdit | undefined> = { ...(c.childRows ?? {}) };
    for (const [field, { table, area }] of Object.entries(FORMAT_6_ADD_ONS) as [AddOn, (typeof FORMAT_6_ADD_ONS)[AddOn]][]) {
      const value = old[field];
      delete next[field];
      if (value !== undefined && value !== null && (MAP_ADD_ONS.has(field) ? !isObject(value) : !Array.isArray(value))) {
        throw damagedField(index, c.name, c.kind, field);
      }
      // An add-on of another area was never written; the change's own edit of the table is replaced by what the add-on wrote.
      if (c.target !== area) continue;
      const edit = addOnEdit(field, value, classOf, (why) => {
        throw damagedField(index, c.name, c.kind, field, why);
      });
      if (edit) childRows[table] = edit;
      else delete childRows[table];
    }
    const kept = Object.fromEntries(Object.entries(childRows).filter(([, e]) => e !== undefined));
    if (Object.keys(kept).length > 0) next.childRows = kept;
    else delete next.childRows;
    return next as unknown as typeof c;
  });
  return { ...project, components, formatVersion: 7 };
}

/**
 * One statement a format-7 generator wrote for a typed list, in its order:
 * `set` deleted the row of its key and inserted it, `remove` deleted it.
 * `carry` is a row it did not write because validation refused it (a blank
 * name, a count below 1): kept as an added row after the list's own edit, so
 * validation refuses it again, whatever the edit does with its key.
 */
type TypedOp = { set: ChildRow } | { remove: ChildRowKey } | { carry: ChildRow };

/** What a format-7 typed list field reads from: the component, and the project for a building's class. */
interface Format7Context {
  component: Record<string, unknown>;
  classOf: (type: string) => string | undefined;
}

/**
 * A typed list field a new item had up to format 7, with the list it wrote
 * (by the format-7 generators): the statements it wrote in their
 * order, and the keys of the list's own edit it took over (the spec's
 * `editedKeys` then: the edit's removal of such a key was not written).
 */
interface Format7List {
  kind: ComponentKind;
  /** The property on the component (`trait.freePromotions` for one on its unique ability). */
  field: string;
  table: string;
  key: readonly string[];
  /** A map (yields, flavours) or a list. */
  shape: 'map' | 'list' | 'value';
  /** The value a format-7 file without the field had (the format-7 factory's). */
  missing?: unknown;
  ops: (value: unknown, ctx: Format7Context, bad: (why: string) => never) => TypedOp[];
  /**
   * For a list whose rows are not a replay of statements (names numbered by place, which keep their order): the
   * whole edit. The list's own edit was not written (`ownEditUnwritten`).
   */
  edit?: ((value: unknown, ctx: Format7Context, bad: (why: string) => never) => ChildRowsEdit | undefined) | undefined;
  /** Keys of the list's own edit the field took over; none when absent (the edit's removals were all written). */
  edited?: ((value: unknown, ctx: Format7Context) => ChildRowKey[]) | undefined;
  /**
   * The list's own edit was never written (its spec did not let the kind write it, so no editor showed it and
   * validation said it was not written): the field's rows replace it, as a change's add-ons replaced theirs in format 7.
   */
  ownEditUnwritten?: true | undefined;
  /**
   * Its rows naming this mod's items asked for those items' files first (format 7's generator: a unit's and an
   * ability's free promotions, before every other list), so they stay first (`orderFirst`). Every other typed list
   * asked for no order (`noOrder`). The order decides the IDs of this mod's rows, which a saved game holds.
   */
  asksOrder?: true | undefined;
}

const entriesOf = (v: unknown): [string, unknown][] => (isObject(v) ? Object.entries(v) : []);
const itemsOf = (v: unknown): unknown[] => (Array.isArray(v) ? v : []);
/** A yield's or flavour's amount: a number, or the file is refused (only a hand edit writes anything else). */
const amountOf = (v: unknown, what: string, bad: (why: string) => never): number => (isNumber(v) ? v : bad(`${what} ${JSON.stringify(v)} is not a number`));

/**
 * A yield map (`{ YIELD_GOLD: 2 }`) as a format-7 generator wrote it: 0 removed the kept row of that yield, any
 * other number replaced it. `removalsFirst`: the generator deleted the 0s before writing the rest (a unit's kill
 * yields); the keys never overlap, so the order is only kept for the record.
 */
const yieldMapOps =
  (removalsFirst = false) =>
  (value: unknown, _ctx: Format7Context, bad: (why: string) => never): TypedOp[] => {
    const entries = entriesOf(value).map(([y, v]) => [y, amountOf(v, `the ${y} amount`, bad)] as const);
    const sets: TypedOp[] = entries.filter(([, n]) => n !== 0).map(([y, n]) => ({ set: { YieldType: y, Yield: n } }));
    const removes: TypedOp[] = entries.filter(([, n]) => n === 0).map(([y]) => ({ remove: { YieldType: y } }));
    return removalsFirst ? [...removes, ...sets] : [...sets, ...removes];
  };
/** Every key of a map: the keys its list's own edit could not remove. */
const mapKeys = (column: string) => (value: unknown): ChildRowKey[] => entriesOf(value).map(([k]) => ({ [column]: k }));

/** A name in a list (a promotion, a resource, a terrain): words, or the file is refused. A blank one is carried, for validation to refuse. */
const nameOf = (v: unknown, what: string, bad: (why: string) => never): string => (typeof v === 'string' ? v : bad(`${what} ${JSON.stringify(v)} is not a name`));

/**
 * A list of names, each written as a row of its own, a repeated one once (format 7 deleted and inserted each, or
 * inserted identical rows, which the list writes once). `blankRefused`: format 7 left a blank name out and validation
 * refused it, so it is carried; else a blank was written like any name.
 */
const namesOps =
  (column: string, what: string, blankRefused = false) =>
  (value: unknown, _ctx: Format7Context, bad: (why: string) => never): TypedOp[] =>
    itemsOf(value).map((v) => {
      const name = nameOf(v, what, bad);
      return blankRefused && !name ? { carry: { [column]: name } } : { set: { [column]: name } };
    });
const namesKeys = (column: string) => (value: unknown): ChildRowKey[] => itemsOf(value).filter((v) => typeof v === 'string').map((v) => ({ [column]: v as string }));

/** A flavour map (`{ FLAVOR_RANGED: 9 }`): every weight set was written, 0 included; a blank (null) one was not. */
const flavourOps = (value: unknown, _ctx: Format7Context, bad: (why: string) => never): TypedOp[] =>
  entriesOf(value)
    .filter(([, v]) => v !== undefined && v !== null)
    .map(([f, v]) => ({ set: { FlavorType: f, Flavor: amountOf(v, `the ${f} weight`, bad) } }));

/**
 * Keyed yield rows (`[{ resourceType, yieldType, amount }]`, core/methods in format 7): each row with a key, a yield
 * and an amount other than 0 replaced the copied row of its key, in order; then each 0 removed its row. A row with
 * no key or yield (which format 7 refused to export) is carried for validation to refuse; an amount that is not a
 * number refuses the file.
 */
const keyedYieldOps =
  (keyField: string, column: string) =>
  (value: unknown, _ctx: Format7Context, bad: (why: string) => never): TypedOp[] => {
    const rows = itemsOf(value).map((x) => {
      const r = isObject(x) ? x : bad(`${JSON.stringify(x)} is not a row`);
      const key = r[keyField] === undefined || r[keyField] === null ? '' : nameOf(r[keyField], `its ${keyField}`, bad);
      const yieldType = r.yieldType === undefined || r.yieldType === null ? '' : nameOf(r.yieldType, 'its yield', bad);
      return { key, yieldType, n: amountOf(r.amount, 'its amount', bad) };
    });
    // A row with no key was not written, and refused: carried. (A 0 with none is a removal validation refuses.)
    return [
      ...rows.filter((r) => r.n !== 0).map((r): TypedOp => (r.key ? { set: { [column]: r.key, YieldType: r.yieldType, Yield: r.n } } : { carry: { [column]: r.key, YieldType: r.yieldType, Yield: r.n } })),
      ...rows.filter((r) => r.n === 0).map((r): TypedOp => ({ remove: { [column]: r.key, YieldType: r.yieldType } })),
    ];
  };
const keyedYieldKeys = (keyField: string, column: string) => (value: unknown): ChildRowKey[] =>
  itemsOf(value)
    .filter(isObject)
    .map((r) => ({ [column]: String(r[keyField] ?? ''), YieldType: String(r.yieldType ?? '') }));

/** A list of names format 7 wrote but for its blanks, which it refused to export: each blank is carried as a row, for validation to refuse. */
const listOps = (column: string, what: string) => namesOps(column, what, true);

/**
 * A civilization's city or spy names (generate/civilization.ts in format 7): every name but the blank ones, trimmed, in
 * order, the n-th of them under the text key numbered n. A name repeated is written once, as the list's key, with the
 * number of its first line; every name keeps its number (`keyNumbers`, stored only when a repeat leaves a gap: else
 * the names are numbered by place, as before), and a new one takes the next after all of them (`keyNext`).
 */
const namesEdit = (column: string) => (value: unknown, _ctx: Format7Context, bad: (why: string) => never): ChildRowsEdit | undefined => {
  const words = itemsOf(value)
    .map((v) => nameOf(v, 'the name', bad).trim())
    .filter(Boolean);
  // (A Map: a name is any words, "constructor" too.)
  const first = new Map<string, number>();
  words.forEach((w, i) => {
    if (!first.has(w)) first.set(w, i);
  });
  if (!first.size) return undefined;
  const added: ChildRow[] = [...first.keys()].map((w) => ({ [column]: w }));
  return first.size < words.length ? { added, keyNumbers: Object.fromEntries(first), keyNext: words.length } : { added };
};

/** A start bias format 7 wrote as one row when the field was true (any value that is not false, as its `if`). */
const presenceEdit = (column: string) => (value: unknown): ChildRowsEdit | undefined => (value ? { added: [{ [column]: 1 }] } : undefined);

/**
 * A unique ability's keyed rows (`[{ improvementType, yieldType, amount }]`): each row with a key and an amount but 0
 * was written; a 0 wrote nothing ("left out of the mod"); a row with no key was refused, so it is carried.
 */
const abilityRowsOps =
  (keyField: string, column: string, amountField = 'amount', valueColumn = 'Yield', withYield = true) =>
  (value: unknown, _ctx: Format7Context, bad: (why: string) => never): TypedOp[] =>
    itemsOf(value).flatMap((x): TypedOp[] => {
      const r = isObject(x) ? x : bad(`${JSON.stringify(x)} is not a row`);
      const key = r[keyField] === undefined || r[keyField] === null ? '' : nameOf(r[keyField], `its ${keyField}`, bad);
      const n = amountOf(r[amountField], `its ${amountField}`, bad);
      const row: ChildRow = { [column]: key, ...(withYield ? { YieldType: r.yieldType === undefined || r.yieldType === null ? '' : nameOf(r.yieldType, 'its yield', bad) } : {}), [valueColumn]: n };
      // A row with no key or no yield was refused (not a type of the game): carried, the file still refused.
      if (!key || (withYield && !row.YieldType)) return [{ carry: row }];
      return n === 0 ? [] : [{ set: row }];
    });

/** A leader's attitudes (`{ MAJOR_CIV_APPROACH_WAR: 7 }`): each set one replaces the starting 5 of its row; a blank one keeps it. */
const approachOps = (column: string) => (value: unknown, _ctx: Format7Context, bad: (why: string) => never): TypedOp[] =>
  entriesOf(value)
    .filter(([, v]) => v !== undefined && v !== null)
    .map(([a, v]) => ({ set: { [column]: a, Bias: amountOf(v, `the ${a} attitude`, bad) } }));

/** The typed list fields of new items up to format 7. */
export const FORMAT_7_TYPED_LISTS: readonly Format7List[] = [
  // generate/resource.ts: each non-zero yield replaced the copied row of its yield, then each 0 removed it.
  { kind: 'resource', field: 'yields', table: 'Resource_YieldChanges', key: ['YieldType'], shape: 'map', ops: yieldMapOps(), edited: mapKeys('YieldType') },
  // generate/unit.ts: every free promotion (none left out, a blank one too), the kill yields' 0s, then their other
  // values, then every flavour set.
  { kind: 'unit', field: 'freePromotions', table: 'Unit_FreePromotions', key: ['PromotionType'], shape: 'list', ops: namesOps('PromotionType', 'the promotion'), edited: namesKeys('PromotionType'), asksOrder: true },
  { kind: 'unit', field: 'yieldFromKills', table: 'Unit_YieldFromKills', key: ['YieldType'], shape: 'map', ops: yieldMapOps(true), edited: mapKeys('YieldType') },
  { kind: 'unit', field: 'flavors', table: 'Unit_Flavors', key: ['FlavorType'], shape: 'map', ops: flavourOps, edited: mapKeys('FlavorType') },
  // generate/building.ts: its yields (each replaced, then its 0s removed), its free units (a unit and a count
  // above 0, each replacing its row), the keyed yields, the sea-tile yields, the nearby resources, the required
  // buildings (each written as its class, looked up when the mod loaded), the tech-enhanced yields (0s removed,
  // the rest written while it names a technology of its own) and its flavours. The required buildings took over no
  // key of the list's own edit (its keys are classes); the rest took over every key they held.
  { kind: 'building', field: 'yieldChanges', table: 'Building_YieldChanges', key: ['YieldType'], shape: 'map', ops: yieldMapOps(), edited: mapKeys('YieldType') },
  {
    kind: 'building',
    field: 'freeUnits',
    table: 'Building_FreeUnits',
    key: ['UnitType'],
    shape: 'list',
    // A blank unit or a count below 1 was not written, and refused (validation): carried as the row, for validation to refuse again.
    ops: (value, _ctx, bad) =>
      itemsOf(value).map((x): TypedOp => {
        const u = isObject(x) ? x : bad(`${JSON.stringify(x)} is not a row`);
        const row = { UnitType: u.unitType === undefined || u.unitType === null ? '' : nameOf(u.unitType, 'the unit', bad), NumUnits: amountOf(u.count, 'the count', bad) };
        return row.UnitType && row.NumUnits > 0 ? { set: row } : { carry: row };
      }),
    edited: (value) =>
      itemsOf(value)
        .filter(isObject)
        .filter((u) => u.unitType && isNumber(u.count) && u.count > 0)
        .map((u) => ({ UnitType: String(u.unitType) })),
  },
  { kind: 'building', field: 'resourceYieldChanges', table: 'Building_ResourceYieldChanges', key: ['ResourceType', 'YieldType'], shape: 'list', ops: keyedYieldOps('resourceType', 'ResourceType'), edited: keyedYieldKeys('resourceType', 'ResourceType') },
  { kind: 'building', field: 'terrainYieldChanges', table: 'Building_TerrainYieldChanges', key: ['TerrainType', 'YieldType'], shape: 'list', ops: keyedYieldOps('terrainType', 'TerrainType'), edited: keyedYieldKeys('terrainType', 'TerrainType') },
  { kind: 'building', field: 'seaPlotYieldChanges', table: 'Building_SeaPlotYieldChanges', key: ['YieldType'], shape: 'map', ops: yieldMapOps(), edited: mapKeys('YieldType') },
  { kind: 'building', field: 'specialistYieldChanges', table: 'Building_SpecialistYieldChanges', key: ['SpecialistType', 'YieldType'], shape: 'list', ops: keyedYieldOps('specialistType', 'SpecialistType'), edited: keyedYieldKeys('specialistType', 'SpecialistType') },
  { kind: 'building', field: 'localResourceOrs', table: 'Building_LocalResourceOrs', key: ['ResourceType'], shape: 'list', ops: listOps('ResourceType', 'the resource'), edited: namesKeys('ResourceType') },
  {
    kind: 'building',
    field: 'requiresBuildingsInCity',
    table: 'Building_ClassesNeededInCity',
    key: ['BuildingClassType'],
    shape: 'list',
    // As a change's required building in format 7 (migrateV6toV7): by its class, or its own name when it has none.
    ops: (value, ctx, bad) =>
      itemsOf(value).map((x): TypedOp => {
        const building = nameOf(x, 'the building', bad);
        return building ? { set: { BuildingClassType: ctx.classOf(building) || building } } : { carry: { BuildingClassType: '' } };
      }),
  },
  // A tech-enhanced yield set with no technology of its own was not written (generate/building.ts); it is carried, and
  // written: with no technology anywhere, validation refuses it as format 7 did; with the base's, it now works.
  { kind: 'building', field: 'enhancedYieldChanges', table: 'Building_TechEnhancedYieldChanges', key: ['YieldType'], shape: 'map', ops: yieldMapOps(true), edited: mapKeys('YieldType') },
  { kind: 'building', field: 'flavors', table: 'Building_Flavors', key: ['FlavorType'], shape: 'map', ops: flavourOps, edited: mapKeys('FlavorType') },
  // generate/technology.ts: every technology it requires, in XML with its row (a blank or repeated one too). A new
  // technology's own edit of the list was not written (Technology_PrereqTechs was a change's list only).
  {
    kind: 'technology',
    field: 'prereqTechs',
    table: 'Technology_PrereqTechs',
    key: ['PrereqTech'],
    shape: 'list',
    // The format-7 factory's: a new Ancient technology's place, the technology to its left.
    get missing() {
      const spot = freeTechSpot('ERA_ANCIENT');
      return spot.prereq ? [spot.prereq] : [];
    },
    ops: namesOps('PrereqTech', 'the technology'),
    ownEditUnwritten: true,
  },
  // generate/improvement.ts: plain INSERTs, since an improvement copies no list: its terrains (the format-7 factory's
  // Farm terrains when the file has none), its features once each, its yields but for the 0s, its tech yields with a
  // technology and an amount but 0. Its own edits of these lists were not written (they were a change's lists only).
  // A 0 is carried as a removal (nothing to remove: the same rows); a blank, which format 7 refused, as a row.
  // "Also on hills" still writes the hills terrain (a column of its own until format 8), and the resources it works and
  // their
  // yields stay its own fields: they are rows of the resources' lists (Improvement_ResourceTypes is a resource's).
  {
    kind: 'improvement',
    field: 'validTerrains',
    table: 'Improvement_ValidTerrains',
    key: ['TerrainType'],
    shape: 'list',
    missing: ['TERRAIN_GRASS', 'TERRAIN_PLAINS', 'TERRAIN_DESERT'],
    ops: namesOps('TerrainType', 'the terrain', true),
    ownEditUnwritten: true,
  },
  { kind: 'improvement', field: 'validFeatures', table: 'Improvement_ValidFeatures', key: ['FeatureType'], shape: 'list', ops: namesOps('FeatureType', 'the feature', true), ownEditUnwritten: true },
  { kind: 'improvement', field: 'yields', table: 'Improvement_Yields', key: ['YieldType'], shape: 'map', ops: yieldMapOps(), ownEditUnwritten: true },
  // generate/civilization.ts: its names (keys by place), its start bias and religion, every goal and attitude of its
  // leader (5 where none was set: the lists' starting rows now), and its ability’s lists (a promotion of this mod in
  // the companion SQL). None of its own edits of these lists were written (they were a change's lists only).
  { kind: 'civilization', field: 'cityNames', table: 'Civilization_CityNames', key: ['CityName'], shape: 'list', ops: () => [], edit: namesEdit('CityName'), ownEditUnwritten: true },
  { kind: 'civilization', field: 'spyNames', table: 'Civilization_SpyNames', key: ['SpyName'], shape: 'list', ops: () => [], edit: namesEdit('SpyName'), ownEditUnwritten: true },
  { kind: 'civilization', field: 'startAlongOcean', table: 'Civilization_Start_Along_Ocean', key: ['StartAlongOcean'], shape: 'value', ops: () => [], edit: presenceEdit('StartAlongOcean'), ownEditUnwritten: true },
  { kind: 'civilization', field: 'startAlongRiver', table: 'Civilization_Start_Along_River', key: ['StartAlongRiver'], shape: 'value', ops: () => [], edit: presenceEdit('StartAlongRiver'), ownEditUnwritten: true },
  { kind: 'civilization', field: 'startRegionPriority', table: 'Civilization_Start_Region_Priority', key: ['RegionType'], shape: 'list', ops: namesOps('RegionType', 'the region', true), ownEditUnwritten: true },
  { kind: 'civilization', field: 'startRegionAvoid', table: 'Civilization_Start_Region_Avoid', key: ['RegionType'], shape: 'list', ops: namesOps('RegionType', 'the region', true), ownEditUnwritten: true },
  {
    kind: 'civilization',
    field: 'religionPreference',
    table: 'Civilization_Religions',
    key: ['ReligionType'],
    shape: 'value',
    ops: () => [],
    edit: (value, _ctx, bad) => (value ? { added: [{ ReligionType: nameOf(value, 'the religion', bad) }] } : undefined),
    ownEditUnwritten: true,
  },
  { kind: 'civilization', field: 'leaderFlavors', table: 'Leader_Flavors', key: ['FlavorType'], shape: 'map', ops: flavourOps, ownEditUnwritten: true },
  { kind: 'civilization', field: 'majorCivApproachBiases', table: 'Leader_MajorCivApproachBiases', key: ['MajorCivApproachType'], shape: 'map', ops: approachOps('MajorCivApproachType'), ownEditUnwritten: true },
  { kind: 'civilization', field: 'minorCivApproachBiases', table: 'Leader_MinorCivApproachBiases', key: ['MinorCivApproachType'], shape: 'map', ops: approachOps('MinorCivApproachType'), ownEditUnwritten: true },
  { kind: 'civilization', field: 'trait.improvementYieldChanges', table: 'Trait_ImprovementYieldChanges', key: ['ImprovementType', 'YieldType'], shape: 'list', ops: abilityRowsOps('improvementType', 'ImprovementType'), ownEditUnwritten: true },
  { kind: 'civilization', field: 'trait.unimprovedFeatureYieldChanges', table: 'Trait_UnimprovedFeatureYieldChanges', key: ['FeatureType', 'YieldType'], shape: 'list', ops: abilityRowsOps('featureType', 'FeatureType'), ownEditUnwritten: true },
  { kind: 'civilization', field: 'trait.freePromotions', table: 'Trait_FreePromotions', key: ['PromotionType'], shape: 'list', ops: namesOps('PromotionType', 'the promotion', true), ownEditUnwritten: true, asksOrder: true },
  { kind: 'civilization', field: 'trait.specialistYieldChanges', table: 'Trait_SpecialistYieldChanges', key: ['SpecialistType', 'YieldType'], shape: 'list', ops: abilityRowsOps('specialistType', 'SpecialistType'), ownEditUnwritten: true },
  {
    kind: 'civilization',
    field: 'trait.terrainStrategicModifiers',
    table: 'Trait_Terrains',
    key: ['TerrainType'],
    shape: 'list',
    ops: abilityRowsOps('terrainType', 'TerrainType', 'quantityModifier', 'StrategicResourceQuantityModifier', false),
    ownEditUnwritten: true,
  },
  { kind: 'improvement', field: 'techYieldChanges', table: 'Improvement_TechYieldChanges', key: ['TechType', 'YieldType'], shape: 'list', ops: keyedYieldOps('techType', 'TechType'), ownEditUnwritten: true },
];

/** The value of a field, `trait.freePromotions` included. */
function fieldValue(c: Record<string, unknown>, field: string): unknown {
  const [head, rest] = field.split('.', 2) as [string, string | undefined];
  return rest === undefined ? c[head] : isObject(c[head]) ? (c[head] as Record<string, unknown>)[rest] : undefined;
}

/** The component without a field (`trait.x` from its unique ability). */
function withoutField(c: Record<string, unknown>, field: string): Record<string, unknown> {
  const [head, rest] = field.split('.', 2) as [string, string | undefined];
  if (rest === undefined) {
    const others = { ...c };
    delete others[head];
    return others;
  }
  if (!isObject(c[head])) return c;
  const others = { ...(c[head] as Record<string, unknown>) };
  delete others[rest];
  return { ...c, [head]: others };
}

/**
 * The edit of a list that leaves the rows the format-7 generator left: the typed field's statements, then the
 * list's own edit (written after them; its removal of a key the field took over was not written), each key ending
 * as its last statement left it. The edit's order and its rows held for Undo stay. Undefined when it holds nothing.
 */
function mergedEdit(key: readonly string[], ops: readonly TypedOp[], own: ChildRowsEdit | undefined, edited: readonly ChildRowKey[]): ChildRowsEdit | undefined {
  const same = (a: ChildRowKey, b: ChildRowKey) => key.every((k) => a[k] === b[k]);
  if (ops.length === 0) {
    // Nothing written by the field: the edit stands, less a removal of a key the field took over (a flavour left blank).
    const removed = own?.removed?.filter((k) => !edited.some((e) => same(e, k)));
    if (!own || removed?.length === own.removed?.length) return own;
    const out: ChildRowsEdit = { ...own };
    delete out.removed;
    if (removed?.length) out.removed = removed;
    return Object.keys(out).length > 0 ? out : undefined;
  }
  const b = new EditBuilder(key);
  for (const op of ops) {
    if ('set' in op) b.set(op.set);
    else if ('remove' in op) b.remove(op.remove);
  }
  for (const k of own?.removed ?? []) if (!edited.some((e) => same(e, k))) b.remove(k);
  for (const r of own?.added ?? []) b.set(r);
  for (const op of ops) if ('carry' in op) b.set(op.carry);
  const edit = b.edit() ?? {};
  const replaced = (own?.replaced ?? []).filter((r) => edit.removed?.some((k) => same(k, r)));
  const out: ChildRowsEdit = { ...edit, ...(own?.order?.length ? { order: own.order } : {}), ...(replaced.length ? { replaced } : {}) };
  return Object.keys(out).length > 0 ? out : undefined;
}

/**
 * v7 → v8: a new item's typed lists (a unit's free
 * promotions, a building's yields, a resource's tile yields, …) become lists
 * of its `childRows`, as a change's did in format 7, so one list field, one
 * generator path and one set of checks serve both. Each field becomes the
 * edit of its table that leaves the same rows in the database
 * ({@link FORMAT_7_TYPED_LISTS}), merged with the item's own edit of that
 * table in the order the format-7 generator wrote the two. A wrongly shaped
 * field (a list where a map belongs), or a value that is not a number where
 * one belongs, refuses the file, as the format-7 loader refused the shape;
 * what format 7 refused to export (an unknown yield, a fraction) is carried
 * into rows validation refuses, never dropped. A list held a name or row
 * twice is written once (a civilization's repeated city or spy name keeps
 * every other name's text key: `keyNumbers`).
 */
function migrateV7toV8(project: ModProject, notes: string[] = []): ModProject {
  const prefix = normalizeTypePrefix(project.properties.typePrefix);
  const context = viewContext(asCurrentProject(project), prefix);
  const classOf = (type: string) => buildingClassOfType(type, context);
  // This mod's own Types: a typed row naming one asked format 7 for no file order (see `noOrder`).
  const ownTypes = new Set(project.components.filter((c) => c.kind !== 'tweak').map((c) => componentTypeName(c.kind, c, prefix)));
  const namesOwn = (row: ChildRow) => Object.values(row).some((v) => typeof v === 'string' && ownTypes.has(v));
  const components = project.components.map((c, index) => {
    const fields = FORMAT_7_TYPED_LISTS.filter((f) => f.kind === c.kind);
    if (fields.length === 0) return c;
    let next = c as unknown as Record<string, unknown>;
    const ctx: Format7Context = { component: next, classOf };
    const childRows: Record<string, ChildRowsEdit | undefined> = { ...(c.childRows ?? {}) };
    const merged: string[] = [];
    for (const f of fields) {
      const present = fieldValue(next, f.field);
      next = withoutField(next, f.field);
      // A field the file leaves out had the format-7 factory's value; one written as null (a hand edit) was kept as
      // null, which wrote nothing (or, for a technology's prerequisites, stopped the format-7 app): no rows.
      const value = present === undefined ? f.missing : present;
      if (value === undefined || value === null) {
        if (f.ownEditUnwritten) delete childRows[f.table];
        continue;
      }
      if (f.shape === 'map' ? !isObject(value) : f.shape === 'list' ? !Array.isArray(value) : false) throw damagedField(index, c.name, c.kind, f.field);
      const bad = (why: string): never => {
        throw damagedField(index, c.name, c.kind, f.field, why);
      };
      const spec = childTableSpec(f.table);
      const same = (a: ChildRowKey, b: ChildRowKey) => f.key.every((k) => a[k] === b[k]);
      let edit: ChildRowsEdit | undefined;
      if (f.edit) {
        edit = f.edit(value, ctx, bad);
        if (edit?.keyNumbers) merged.push(listName(c, f.table));
      } else {
        // A 0 removed the row of its key; where the item keeps no such row (an improvement keeps none) it removed
        // nothing, so it is left out rather than kept as a removal of nothing.
        const current = asCurrent(c);
        const kept = spec && c.kind !== 'improvement' ? keptBaseRowsOf(spec, componentSourceType(current), { component: current, project: asCurrentProject(project), prefix }) : [];
        const ops = f.ops(value, ctx, bad).filter((op) => !('remove' in op) || kept.some((r) => same(r, op.remove)));
        const own = f.ownEditUnwritten ? undefined : childRows[f.table];
        edit = mergedEdit(f.key, ops, own, f.edited?.(value, ctx) ?? []);
        const typed = ops.flatMap((op) => ('set' in op ? [op.set] : []));
        if (typed.some((r, i) => typed.findIndex((x) => same(x, r)) !== i)) merged.push(listName(c, f.table));
        // The file order format 7 gave the rows naming this mod's items: see `asksOrder`. A row of the list's own
        // edit asked for it (format 7 wrote the edit's rows as every list's), so it is not among them.
        const ordering = typed.filter(namesOwn).filter((r) => f.asksOrder || !(own?.added ?? []).some((a) => same(a, r)));
        const keys = [...new Map(ordering.map((r) => [JSON.stringify(f.key.map((k) => r[k])), Object.fromEntries(f.key.map((k) => [k, r[k]!]))])).values()];
        if (edit && keys.length) edit = { ...edit, ...(f.asksOrder ? { orderFirst: keys } : { noOrder: keys }) };
      }
      if (edit) childRows[f.table] = edit;
      else delete childRows[f.table];
    }
    if (merged.length) notes.push(`${quotedName(c.name)}: ${[...new Set(merged)].join(', ')}`);
    const kept = Object.fromEntries(Object.entries(childRows).filter(([, e]) => e !== undefined));
    if (Object.keys(kept).length > 0) next = { ...next, childRows: kept };
    else next = withoutField(next, 'childRows');
    return next as unknown as typeof c;
  });
  return { ...project, components, formatVersion: 8 };
}

/** How a format-8 typed field held its column's value (generate/*.ts then). */
type Format8Value = 'number' | 'name' | 'flag';

/**
 * A new item's typed fields of format 8, each with the column of its own row it wrote, as the format-8 generators
 * wrote them: a number field set (0 included) wrote its number, null kept the base's; a name field wrote a non-blank
 * name, blank or null kept the base's; "Also on hills" wrote 1 or 0, null kept the base's. A technology's four were
 * always written (its row is fresh); its file left one out only by hand, and the format-8 loader then filled it from
 * the factory (`missing`). The fields that are not one column each (a building's placement and free building, a
 * leader's personality, an ability's free unit) are migrated in {@link migrateV8toV9} itself.
 */
export const FORMAT_8_TYPED_COLUMNS: readonly { kind: ComponentKind; field: string; column: string; value: Format8Value; missing?: () => unknown }[] = [
  { kind: 'unit', field: 'combat', column: 'Combat', value: 'number' },
  { kind: 'unit', field: 'rangedCombat', column: 'RangedCombat', value: 'number' },
  { kind: 'unit', field: 'moves', column: 'Moves', value: 'number' },
  { kind: 'unit', field: 'cost', column: 'Cost', value: 'number' },
  { kind: 'unit', field: 'prereqTech', column: 'PrereqTech', value: 'name' },
  { kind: 'unit', field: 'obsoleteTech', column: 'ObsoleteTech', value: 'name' },
  { kind: 'building', field: 'cost', column: 'Cost', value: 'number' },
  { kind: 'building', field: 'goldMaintenance', column: 'GoldMaintenance', value: 'number' },
  { kind: 'building', field: 'prereqTech', column: 'PrereqTech', value: 'name' },
  { kind: 'building', field: 'specialistType', column: 'SpecialistType', value: 'name' },
  { kind: 'building', field: 'specialistCount', column: 'SpecialistCount', value: 'number' },
  { kind: 'building', field: 'greatWorkSlotType', column: 'GreatWorkSlotType', value: 'name' },
  { kind: 'building', field: 'greatWorkCount', column: 'GreatWorkCount', value: 'number' },
  { kind: 'building', field: 'enhancedYieldTech', column: 'EnhancedYieldTech', value: 'name' },
  { kind: 'resource', field: 'resourceClass', column: 'ResourceClassType', value: 'name' },
  { kind: 'resource', field: 'happiness', column: 'Happiness', value: 'number' },
  { kind: 'era', field: 'researchPercent', column: 'ResearchPercent', value: 'number' },
  { kind: 'improvement', field: 'pillageGold', column: 'PillageGold', value: 'number' },
  { kind: 'improvement', field: 'hillsMakesValid', column: 'HillsMakesValid', value: 'flag' },
  // The format-8 factory's new technology: Ancient, the era's middle cost, the free square nearest the tree's middle.
  { kind: 'technology', field: 'cost', column: 'Cost', value: 'number', missing: () => eraTechSpan('ERA_ANCIENT')?.midCost ?? ERA_TECH_SPANS.at(-1)!.maxCost },
  { kind: 'technology', field: 'era', column: 'Era', value: 'name', missing: () => 'ERA_ANCIENT' },
  { kind: 'technology', field: 'gridX', column: 'GridX', value: 'number', missing: () => freeTechSpot('ERA_ANCIENT').gridX },
  { kind: 'technology', field: 'gridY', column: 'GridY', value: 'number', missing: () => freeTechSpot('ERA_ANCIENT').gridY },
];

/** The kinds whose typed boxes became `changes` in format 9, with the table of their own row. */
const FORMAT_8_OWN_TABLE: Partial<Record<ComponentKind, string>> = {
  unit: 'Units',
  building: 'Buildings',
  resource: 'Resources',
  era: 'Eras',
  improvement: 'Improvements',
  technology: 'Technologies',
  civilization: 'Civilizations',
};

/** A building's format-8 placement keys and the Buildings column each wrote (civ5data BUILDING_PLACEMENTS then). */
const FORMAT_8_PLACEMENTS: Readonly<Record<string, string>> = { coastal: 'Water', river: 'River', freshWater: 'FreshWater', nearMountain: 'NearbyMountainRequired' };

/** A format-8 leader's personality keys, the Leaders column each wrote, and the factory's value (6 or 5). */
const FORMAT_8_PERSONALITY: Readonly<Record<string, string>> = {
  victoryCompetitiveness: 'VictoryCompetitiveness',
  wonderCompetitiveness: 'WonderCompetitiveness',
  minorCivCompetitiveness: 'MinorCivCompetitiveness',
  boldness: 'Boldness',
  diploBalance: 'DiploBalance',
  warmongerHate: 'WarmongerHate',
  denounceWillingness: 'DenounceWillingness',
  dofWillingness: 'DoFWillingness',
  loyalty: 'Loyalty',
  neediness: 'Neediness',
  forgiveness: 'Forgiveness',
  chattiness: 'Chattiness',
  meanness: 'Meanness',
};

/** A setting that writes nothing: missing, 0, No or blank (core/itemView.ts writtenTraitColumns). */
const blankValue = (v: unknown) => v === undefined || v === null || v === 0 || v === false || v === '' || v === '0';

/** A Yes/No column set to Yes, as the generators read it. */
const isOn = (v: unknown) => v === 1 || v === '1' || v === true;

/** A value in the words of the notice on opening. */
const shown = (v: unknown): string => (typeof v === 'string' ? `“${v}”` : String(v));

/** A value of a column in the notice's words: a game Type by its name ("Luxury", "Pottery"), else as {@link shown}. */
function shownName(v: unknown): string {
  return typeof v === 'string' && /^[A-Z][A-Z0-9]*_[A-Z0-9_]+$/.test(v) ? `“${gameNameOf(v)}”` : shown(v);
}

/** Words for the columns a resource's kind writes with it that have no box of their own. */
const RESOURCE_WORDS: Readonly<Record<string, string>> = { ResourceUsage: 'How the game uses it (0 bonus, 1 strategic, 2 luxury)' };

/** A value as the game reads it, for comparing two of one column: Yes/No, true/false and 1/0 alike, a number's text as the number. */
const same = (v: unknown): unknown => {
  if (v === true || v === '1') return 1;
  if (v === false || v === '0') return 0;
  if (typeof v === 'string' && v.trim() !== '' && Number.isFinite(Number(v))) return Number(v);
  return v;
};

/**
 * What a format-8 box wrote with its column (a side effect), set apart from an extra setting of a column it touched,
 * and how format 9 writes the same item (a box over the column, its side effects from the column's final value):
 *
 * - a resource's kind wrote the kind's use and (with no happiness of its own) its happiness. An extra setting of the
 *   kind wrote only the kind's name: with the box's kind beside it, what the box wrote is kept (carried into its
 *   settings, as the game got it); with no box kind, format 9 writes the kind's use and happiness too (said);
 * - a building only given free wrote no cost (-1) and, with no Great Work slots, -1 slots, before its extra settings,
 *   which won; format 9 writes those over its boxes (said);
 * - "Also on hills" wrote the hills terrain row with its column; an extra setting of the column wrote the column
 *   alone, and format 9 writes the row with it (said).
 */
function sideEffects(
  kind: ComponentKind,
  old: Record<string, unknown>,
  typed: Record<string, string | number | boolean | null>,
  extras: Record<string, string | number | boolean | null>,
  changes: Record<string, string | number | boolean | null>,
  note: (words: string) => void,
  words: (column: string) => string,
): void {
  if (kind === 'resource') {
    /** The use and happiness a kind writes with it (core/itemView.ts resourceKindColumns; format 8 the same). */
    const kindWrites = (k: unknown, happiness: unknown): Record<string, unknown> =>
      typeof k === 'string' && k ? { ResourceUsage: RESOURCE_USAGE_BY_CLASS[k], Happiness: happiness ?? (k === 'RESOURCECLASS_LUXURY' ? 4 : 0) } : {};
    const before = { ...kindWrites(typed.ResourceClassType, typed.Happiness), ...('Happiness' in typed ? { Happiness: typed.Happiness } : {}), ...extras };
    const now = { ...kindWrites(changes.ResourceClassType, undefined), ...changes };
    const carried: string[] = [];
    const added: string[] = [];
    for (const column of ['ResourceUsage', 'Happiness']) {
      const was = (before as Record<string, unknown>)[column];
      const is = (now as Record<string, unknown>)[column];
      if (same(was) === same(is)) continue;
      if (was !== undefined) {
        changes[column] = was as number;
        carried.push(`${words(column)} ${shown(was)}`);
      } else if (is !== undefined) added.push(`${words(column)} ${shown(is)}`);
    }
    if (carried.length) {
      note(
        `its kind of resource was changed by hand to ${shownName(changes.ResourceClassType ?? '')}. It keeps what it had in the game until now: ${carried.join(', ')}`
      );
    }
    if (added.length) {
      note(
        `its kind of resource was changed by hand to ${shownName(changes.ResourceClassType)}. The box now also sets what goes with that kind: ${added.join(', ')}`
      );
    }
  }
  if (kind === 'building' && isObject(old.availability) && old.availability.mode === 'freeOnly') {
    if ('Cost' in extras && same(extras.Cost) !== -1) {
      note(
        `its production cost was set by hand to ${shown(extras.Cost)} and written although nobody can build it (only given free); the game now gets no cost (-1), as for every building only given free. The box keeps ${shown(extras.Cost)} for when it can be built again`
      );
    }
    const gwc = extras.GreatWorkCount;
    if (gwc !== undefined && gwc !== null && Number(gwc) <= 0 && Number(gwc) !== -1) {
      note(
        `its Great Work slots were set by hand to ${shown(gwc)}; while it is only given free and has no slots, the game now gets -1, which keeps it out of the city screen’s list of buildings as every building only given free is kept (with ${shown(gwc)} it was listed there)`
      );
    }
  }
  if (kind === 'improvement' && typed.HillsMakesValid !== 1 && (same(changes.HillsMakesValid) === 1)) {
    const rows = (isObject(old.childRows) ? old.childRows : {}) as Record<string, ChildRowsEdit | undefined>;
    if (!(rows.Improvement_ValidTerrains?.added ?? []).some((r) => r.TerrainType === 'TERRAIN_HILL')) {
      note(
        `“Also on hills” was set by hand, which wrote that setting alone; the box now also lists hills among the terrain it can be built on, as the box always did`
      );
    }
  }
}

/**
 * v8 → v9: a new item's typed boxes become `changes` of its own row, by column, as a change's
 * are, and its `extraColumns` join them, so one column record and one path serve every kind. Each field becomes the
 * column it wrote ({@link FORMAT_8_TYPED_COLUMNS}), with the value the format-8 generator wrote: kept-blank fields
 * (null, a blank name) set nothing, a missing technology field takes the format-8 factory's value. An extra setting
 * of the same column was written after the box and won, so it stays, and the box's value goes (said in the notice).
 * The rest, field by field:
 *
 * - a building's placement list and rules: each rule its column, 1 required or 0 cleared (the rules win, as format 8
 *   wrote them after the list); its free building, a building's Type, its class (`FreeBuilding` is a class column;
 *   format 8 looked it up when the mod loaded), or the Type itself when it has none, for validation to refuse;
 * - a leader's personality: its `leaderChanges`, each value away from the new leader's starting one (a value at it,
 *   or left out, is written at it, as format 8's factory filled it); null is kept, which validation refuses as format
 *   8 did; a key no leader has was never written and goes (said in the notice);
 * - an ability's free building: `FreeBuilding` of its settings (format 8 wrote it over a setting of that column);
 *   its free unit: `FreeUnit`, the unit's class (format 8 looked it up), with the technology that gives it; the
 *   technology without a free unit is kept, and still not written;
 * - a technology's extra setting of Cost, Era, GridX or GridY: format 8 refused it (the app set those columns), so
 *   the box's value stays and the setting goes (said in the notice).
 *
 * A value of the wrong type for its box (text where a number belongs, a number where a name or Yes/No belongs), only
 * a hand edit makes: it refuses the file, as a wrongly shaped list does.
 */
function migrateV8toV9(project: ModProject, changed: string[] = []): ModProject {
  const prefix = normalizeTypePrefix(project.properties.typePrefix);
  const context = viewContext(asCurrentProject(project), prefix);
  const components = project.components.map((c, index) => {
    const table = FORMAT_8_OWN_TABLE[c.kind];
    if (!table) return c;
    const old = c as unknown as Record<string, unknown>;
    const bad = (field: string, why: string): never => {
      throw damagedField(index, c.name, c.kind, field, why);
    };
    const note = (words: string) => changed.push(`${quotedName(c.name)}: ${words}`);
    const label = (column: string, t = table) => columnWords(t, column)?.spec.label ?? column;
    /** A column in its box's words, with the modders' name in brackets where they differ. */
    const words = (column: string, t = table) => {
      const l = columnWords(t, column)?.spec.label ?? (t === 'Leaders' ? PERSONALITY_FIELDS.find((f) => f.column === column)?.label : RESOURCE_WORDS[column]);
      return l && l !== column ? `“${l}” (${column})` : `“${column}”`;
    };
    const next: Record<string, unknown> = { ...old };
    const extra = old.extraColumns;
    if (extra !== undefined && extra !== null && !isObject(extra)) bad('extraColumns', 'it is not a set of columns');
    delete next.extraColumns;
    // A `changes` record a format-8 new item held was never read (only a hand edit made one): it goes.
    if (isObject(old.changes) && Object.keys(old.changes).length > 0) {
      note(`settings typed into the file by hand (${Object.keys(old.changes).map((k) => words(k)).join(', ')}) that 5CAM never read or wrote were removed`);
    }
    /**
     * A free building or free unit (a Type until format 8, written as its class): this mod's item by the class it has
     * while everyone's (kept when it is unique: core/itemView.ts classAsWritten gives its base's kind meanwhile, as
     * format 8 wrote), else the game's class; a game civilization's unique one is its base's kind, said in the notice.
     */
    const freeClass = (kind: 'building' | 'unit', type: string): string => {
      const own = project.components.find((x) => x.kind === kind && componentTypeName(kind, x, prefix) === type);
      if (own) return componentTypeName(kind === 'building' ? 'buildingClass' : 'unitClass', own, prefix);
      const cls = (kind === 'building' ? buildingClassOfType(type, context) : unitClassOfType(type, context)) ?? type;
      const game = kind === 'building' ? BUILDING_BY_TYPE.get(type) : UNIT_BY_TYPE.get(type);
      if (game?.uniqueToCiv && game.replaces) {
        const base = (kind === 'building' ? BUILDING_BY_TYPE : UNIT_BY_TYPE).get(game.replaces)?.label ?? game.replaces;
        note(
          kind === 'building'
            ? `its free building was the ${game.label}, another civilization’s unique building. The game gives a free building by its kind, so cities were always given the ordinary ${base} (or their own civilization’s version of it); the box now names that kind`
            : `its ability’s free unit was the ${game.label}, another civilization’s unique unit. The game gives a free unit by its kind, so it was always given the ordinary ${base} (or this civilization’s own version of it); the box now names that kind`
        );
      }
      return cls;
    };
    const typed: Record<string, string | number | boolean | null> = {};
    const take = (field: string, column: string, value: Format8Value, raw: unknown) => {
      if (raw === undefined || raw === null) return;
      if (value === 'number') {
        if (!isNumber(raw)) bad(field, `${JSON.stringify(raw)} is not a number`);
        typed[column] = raw as number;
      } else if (value === 'name') {
        if (typeof raw !== 'string') bad(field, `${JSON.stringify(raw)} is not a name`);
        if (raw) typed[column] = raw as string;
      } else {
        if (typeof raw !== 'boolean') bad(field, `${JSON.stringify(raw)} is not yes or no`);
        typed[column] = raw ? 1 : 0;
      }
    };
    for (const f of FORMAT_8_TYPED_COLUMNS) {
      if (f.kind !== c.kind) continue;
      const raw = f.field in old ? old[f.field] : f.missing?.();
      delete next[f.field];
      take(f.field, f.column, f.value, raw);
    }
    if (c.kind === 'building') {
      const placement = old.placement;
      const rules = old.placementRules;
      if (placement !== undefined && placement !== null && !Array.isArray(placement)) bad('placement', 'it is not a list');
      if (rules !== undefined && rules !== null && !isObject(rules)) bad('placementRules', 'it is not a set of rules');
      for (const p of (placement as unknown[] | undefined) ?? []) {
        const column = typeof p === 'string' ? FORMAT_8_PLACEMENTS[p] : undefined;
        if (!column) bad('placement', `${JSON.stringify(p)} is not a placement rule`);
        typed[column!] = 1;
      }
      for (const [p, on] of Object.entries((rules as Record<string, unknown> | undefined) ?? {})) {
        const column = FORMAT_8_PLACEMENTS[p];
        if (!column) bad('placementRules', `${JSON.stringify(p)} is not a placement rule`);
        // Format 8 wrote only Yes/No rules and refused anything else, null too (validateGeneratorFields).
        if (typeof on === 'boolean') typed[column!] = on ? 1 : 0;
        else if (on !== undefined) bad('placementRules', `${JSON.stringify(on)} is not yes or no`);
      }
      delete next.placement;
      delete next.placementRules;
      const free = old.grantsFreeBuilding;
      delete next.grantsFreeBuilding;
      if (free !== undefined && free !== null) {
        if (typeof free !== 'string') bad('grantsFreeBuilding', `${JSON.stringify(free)} is not a name`);
        if (free) typed.FreeBuilding = freeClass('building', free as string);
      }
    }
    // The extra settings were written after the boxes and won.
    const extras = (isObject(extra) ? extra : {}) as Record<string, string | number | boolean | null>;
    const changes: Record<string, string | number | boolean | null> = { ...typed };
    for (const [column, value] of Object.entries(extras)) {
      // A technology's Cost, Era, GridX and GridY were the app's own columns: format 8 refused such a setting, and its box's value stays.
      if (c.kind === 'technology' && TECHNOLOGY_OWN_COLUMNS.has(column)) {
        note(`its setting of ${label(column)} (${shown(value)}) was removed: the older version refused it, because a box of its own sets this. The box keeps ${column in typed ? shown(typed[column]) : 'nothing'}`);
        continue;
      }
      if (column in typed && same(typed[column]) !== same(value)) note(`${words(column)} is ${shownName(value)}, the value the game got (its box also held ${shownName(typed[column])})`);
      changes[column] = value;
    }
    next.changes = changes;
    sideEffects(c.kind, old, typed, extras, changes, note, words);
    // "Also on hills" (typed true) also wrote the hills terrain row; an extra setting of the column (written after it)
    // can have turned the column off, and then the row is no longer the column's: it is kept as a row of the list.
    if (c.kind === 'improvement' && typed.HillsMakesValid === 1 && !isOn(changes.HillsMakesValid)) {
      const rows = (isObject(old.childRows) ? old.childRows : {}) as Record<string, ChildRowsEdit | undefined>;
      const terrains = rows.Improvement_ValidTerrains;
      if (!(terrains?.added ?? []).some((r) => r.TerrainType === 'TERRAIN_HILL')) {
        next.childRows = { ...rows, Improvement_ValidTerrains: { ...(terrains ?? {}), added: [...(terrains?.added ?? []), { TerrainType: 'TERRAIN_HILL' }] } };
      }
    }
    if (c.kind === 'civilization') {
      const personality = old.personality;
      delete next.personality;
      // Null (a hand edit) stopped the format-8 generator; it now means not set: the leader's starting values.
      if (personality === null) note(`its leader’s personality was empty in the file. The leader now starts at the usual values (each 5 or 6), which you can change on the “Computer player” tab`);
      else if (personality !== undefined && !isObject(personality)) bad('personality', 'it is not a set of values');
      // A `leaderChanges` record a format-8 civilization held was never read (only a hand edit made one): it goes.
      if (isObject(old.leaderChanges) && Object.keys(old.leaderChanges).length > 0) {
        note(`leader settings typed into the file by hand (${Object.keys(old.leaderChanges).map((k) => words(k, 'Leaders')).join(', ')}) that 5CAM never read or wrote were removed`);
      }
      const leader: Record<string, number | null> = {};
      const start = new Map(PERSONALITY_FIELDS.map((f) => [f.column, f.start]));
      for (const [key, value] of Object.entries((personality as Record<string, unknown> | undefined) ?? {})) {
        const column = FORMAT_8_PERSONALITY[key];
        if (!column) {
          const as = PERSONALITY_FIELDS.find((f) => f.column.toLowerCase() === key.toLowerCase());
          note(`a leader setting typed into the file by hand as “${key}” (${shown(value)}) was never written${as ? ` (5CAM kept ${words(as.column, 'Leaders')} under another name)` : ''}, and was removed`);
          continue;
        }
        if (value !== null && !isNumber(value)) bad('personality', `${key} ${JSON.stringify(value)} is not a number`);
        if (value === null || value !== start.get(column)) leader[column] = value as number | null;
      }
      if (Object.keys(leader).length > 0) next.leaderChanges = leader;
      else delete next.leaderChanges;
      const trait = isObject(old.trait) ? { ...old.trait } : undefined;
      if (trait) {
        const modifiers = isObject(trait.modifiers) ? { ...trait.modifiers } : {};
      if (trait.modifiers === null) note('its unique ability’s settings were empty in the file, so it now has none of its own');
        const name = (field: string): string | undefined => {
          const v = trait[field];
          delete trait[field];
          if (v === undefined || v === null) return undefined;
          if (typeof v !== 'string') bad(`trait.${field}`, `${JSON.stringify(v)} is not a name`);
          return (v as string) || undefined;
        };
        const freeBuilding = name('freeBuilding');
        const freeUnit = name('freeUnit');
        const tech = name('freeUnitPrereqTech');
        // generate/civilization.ts wrote the free building over the setting of that column, and the free unit (by its
        // class) and its technology in the companion SQL, after the settings' XML.
        if (freeBuilding) modifiers.FreeBuilding = freeBuilding;
        if (freeUnit) {
          modifiers.FreeUnit = freeClass('unit', freeUnit);
          if (tech) modifiers.FreeUnitPrereqTech = tech;
        } else if (tech) {
          // Not written without a free unit (and still not): kept, unless a setting names a free unit, whose own technology was written.
          const handUnit = modifiers.FreeUnit;
          if (blankValue(handUnit)) modifiers.FreeUnitPrereqTech = tech;
          else note(`its ability’s “Given when you research” (${shownName(tech)}) was not written beside the free unit set by hand (${shownName(handUnit)}), and was removed`);
        } else if (blankValue(modifiers.FreeUnit) && !blankValue(modifiers.FreeUnitPrereqTech)) {
          // Set by hand with no free unit: format 8 wrote it (it does nothing alone); format 9 writes it only with a free unit.
          note(`its ability’s “Given when you research” (${shownName(modifiers.FreeUnitPrereqTech)}) was set by hand with no free unit; it does nothing without one, and is no longer written until a free unit is chosen`);
        }
        trait.modifiers = modifiers;
        next.trait = trait;
      }
    }
    return next as unknown as typeof c;
  });
  return { ...project, components, formatVersion: 9 };
}

/** A technology's columns its typed boxes wrote until format 8 (MANAGED_COLUMNS then). */
const TECHNOLOGY_OWN_COLUMNS: ReadonlySet<string> = new Set(['Cost', 'Era', 'GridX', 'GridY']);

/** A list's name as the screen shows it, for the note on opening. */
function listName(c: ModComponent, table: string): string {
  const spec = childTableSpec(table);
  return spec ? listWords(asCurrent(c), spec).label : table;
}

// ---------------------------------------------------------------------------
// Format 10: one item edit.

/** How a refusal names an item's database name. */
const HIDDEN_NAME = 'its hidden name (the one the game tells items apart by)';

/** The refusal of a file for one of its parts: `why` in the words of its boxes, `where` the setting in that part of the file. */
function damaged(index: number, name: unknown, kind: string | undefined, why: string, where: string): DamagedProjectError {
  const part = [kind, typeof name === 'string' && name.trim() ? `named ${quotedName(name)}` : ''].filter(Boolean).join(' ');
  return new DamagedProjectError(`part ${index + 1} of your mod${part ? `, ${part},` : ''} cannot be opened, because ${why}`, `part ${index + 1}, ${where}`);
}

/** {@link damaged} for a field of an older format: in its box's words when it has some; `why` is for the one who repairs it. */
function damagedField(index: number, name: unknown, kind: string, field: string, why?: string): DamagedProjectError {
  const base = field.replace(/^(texts|trait\.modifiers|leaderChanges)\..*$/, '$1');
  const box = FORMAT_9_FIELD_WORDS[field] ?? FORMAT_9_BOX_WORDS[field] ?? FORMAT_9_BOX_WORDS[base];
  return damaged(index, name, kindWordsOf(kind), `${box ? `its ${box}` : 'one of its settings or lists'} cannot be read`, `${field}${why ? `: ${why}` : ''}`);
}

/** An item's kind in words ("a building", "a change"), for a refusal. */
function kindWordsOf(kind: string, area?: string): string {
  if (kind === 'tweak') return 'a change to the game';
  const label = (COMPONENT_DEFS as Record<string, { label: string } | undefined>)[kind]?.label.toLowerCase() ?? area ?? 'an item';
  return withArticle(label);
}

/** A format-9 field in its box's words, for a refusal. */
const FORMAT_9_BOX_WORDS: Readonly<Record<string, string>> = {
  iconAssetId: 'icon',
  alphaIconAssetId: 'symbol',
  leaderIconAssetId: 'leader portrait',
  dawnOfManImageAssetId: 'Dawn of Man picture',
  cloneFromUnit: '“Based on” choice',
  cloneFromBuilding: '“Based on” choice',
  cloneFromResource: '“Based on” choice',
  cloneFromImprovement: '“Based on” choice',
  cloneFromEra: '“Based on” choice',
  cloneFrom: '“Based on” choice',
  noCopiedEffects: '“Start with no copied effects” switch',
  target: 'choice of what kind of thing it changes',
  targetType: 'choice of game item to change',
  cityLook: 'city look',
  texts: 'words',
  changes: 'settings',
  leaderChanges: 'leader’s settings',
  leaderName: 'leader’s name',
  'trait.name': 'unique ability’s name',
  'trait.modifiers': 'unique ability’s settings',
};

/** The kinds a new item can be: every kind of the registry but a change. */
const NEW_KINDS: ReadonlySet<string> = new Set(COMPONENT_KINDS.filter((k) => k !== 'tweak'));
const FRESH_KINDS: ReadonlySet<string> = new Set(['technology', 'civilization', 'greatWork', 'religion', 'concept', 'victoryAward', 'aiLeaning', 'flavor', 'otherModList']);
const TWEAK_AREAS: ReadonlySet<string> = new Set(TWEAK_TARGETS.map((t) => t.target));
const isPrimitive = (v: unknown) => v === null || typeof v === 'string' || typeof v === 'number' || typeof v === 'boolean';

/**
 * The structural checks of one format-10 item edit: what it edits (`area` and `row`, which must agree: a new row of
 * a kind, or an existing row of a change's area), and the records every reader takes as records. A wrong shape refuses
 * the file here, with the part named, rather than crashing validation or export later.
 */
function assertItemEditShape(c: Record<string, unknown>, index: number): void {
  const kind = () => kindWordsOf(typeof c.row === 'object' && c.row && 'existing' in c.row ? 'tweak' : String(c.area), String(c.area));
  /** `what`: a part of it in its box's words; `where`: the setting in the file. */
  const corrupt = (what: string, where: string): never => {
    throw damaged(index, c.name, kind(), `its ${what} cannot be read`, where);
  };
  if (typeof c.area !== 'string' || (!NEW_KINDS.has(c.area) && !TWEAK_AREAS.has(c.area))) {
    throw damaged(index, c.name, undefined, '5CAM does not know its kind', `area is ${JSON.stringify(c.area) ?? 'missing'}`);
  }
  if (typeof c.name !== 'string') throw damaged(index, c.name, kind(), 'it has no name', 'name should be words in quotes');
  if (c.dbName !== undefined && typeof c.dbName !== 'string') throw damaged(index, c.name, kind(), `${HIDDEN_NAME} cannot be read`, 'dbName should be words in quotes');
  if (c.namePlural !== undefined && typeof c.namePlural !== 'boolean') corrupt('“This name is plural” tick box', 'namePlural should be true or false, without quotes');
  const row = c.row;
  if (!isObject(row) || ('new' in row) === ('existing' in row)) corrupt('choice of what it changes or is based on', 'row should have either “new” or “existing”');
  const r = row as Record<string, unknown>;
  if ('existing' in r) {
    if (typeof r.existing !== 'string' || !TWEAK_AREAS.has(c.area as string)) corrupt('choice of game item to change', 'row.existing');
  } else {
    if (!NEW_KINDS.has(c.area as string)) corrupt('kind', `row.new makes it a new item, but its area ${JSON.stringify(c.area)} is only for a change to the game`);
    if (FRESH_KINDS.has(c.area as string) ? r.new !== null : typeof r.new !== 'string') corrupt('“Based on” choice', 'row.new');
    if (r.noCopiedEffects !== undefined && typeof r.noCopiedEffects !== 'boolean') corrupt('“Start with no copied effects” switch', 'row.noCopiedEffects should be true or false, without quotes');
  }
  const record = (key: string, value: unknown, each: (v: unknown) => boolean, what: string) => {
    if (value === undefined) return;
    if (!isObject(value)) corrupt(what, `${key} should be in { }`);
    const wrong = Object.entries(value as object).find(([, v]) => !each(v));
    if (wrong) corrupt(what, `${key}.${wrong[0]}`);
  };
  record('columns', c.columns, isPrimitive, 'settings');
  record('texts', c.texts, (v) => typeof v === 'string', 'texts');
  record('assets', c.assets, (v) => typeof v === 'string', 'pictures or sounds');
  record('lists', c.lists, (v) => v === undefined || isObject(v), 'lists');
  // Its words in other languages (optional): a list of texts, each its role, its English and its words per
  // language. A language this version does not know is kept and warned about (validate/translations.ts), not refused.
  if (c.translations !== undefined && !(Array.isArray(c.translations) && c.translations.every(isTranslation))) corrupt('words in other languages', 'translations');
  // Each list's edit: its rows (added, removed, replaced, order, …) are lists of rows of words and numbers.
  const isRow = (v: unknown) => isObject(v) && Object.values(v).every((x) => typeof x === 'string' || typeof x === 'number');
  for (const [table, edit] of Object.entries(isObject(c.lists) ? c.lists : {})) {
    if (edit === undefined) continue;
    const e = edit as Record<string, unknown>;
    const spec = childTableSpec(table);
    const list = spec ? `list “${spec.label}”` : 'list from another mod';
    for (const key of ['added', 'removed', 'replaced', 'order', 'noOrder', 'orderFirst']) {
      if (e[key] !== undefined && !(Array.isArray(e[key]) && (e[key] as unknown[]).every(isRow))) corrupt(list, `lists.${table}.${key}`);
    }
    if (e.keyNumbers !== undefined && !(isObject(e.keyNumbers) && Object.values(e.keyNumbers).every((n) => typeof n === 'number'))) corrupt(list, `lists.${table}.keyNumbers`);
    if (e.keyNext !== undefined && typeof e.keyNext !== 'number') corrupt(list, `lists.${table}.keyNext should be a number, without quotes`);
    if (e.removedAll !== undefined && e.removedAll !== true) corrupt(list, `lists.${table}.removedAll should be true, or left out`);
  }
  // An improvement and an era copy their base whole: they have no "Start with no copied effects".
  if ((c.area === 'improvement' || c.area === 'era') && isObject(c.row) && 'new' in c.row && c.row.noCopiedEffects !== undefined) {
    throw damaged(index, c.name, kind(), 'it has a “Start with no copied effects” switch, which its kind does not have', 'delete row.noCopiedEffects');
  }
  const isNewCiv = c.area === 'civilization' && isObject(c.row) && 'new' in c.row;
  // A new civilization is three linked edits: one with no leader or unique ability is damaged, not filled in.
  if (isNewCiv && !(isObject(c.ext) && isObject(c.ext.leader) && isObject(c.ext.ability))) corrupt('leader or unique ability', 'ext.leader or ext.ability is missing');
  // Rows of another mod's list: the mod and the list it writes to, by name.
  if (c.area === 'otherModList' && !(isObject(c.ext) && typeof c.ext.mod === 'string' && typeof c.ext.table === 'string')) corrupt('choice of mod or list', 'ext.mod or ext.table is missing');
  if (c.ext === undefined) return;
  if (!isObject(c.ext)) corrupt('group of extra settings', 'ext should be in { }');
  const ext = c.ext as Record<string, unknown>;
  const words = (v: unknown) => typeof v === 'string';
  const opt = (key: string, ok: (v: unknown) => boolean, what: string) => {
    if (ext[key] !== undefined && !ok(ext[key])) corrupt(what, `ext.${key}`);
  };
  const strings = (v: unknown) => Array.isArray(v) && v.every(words);
  const numberOrNull = (v: unknown) => v === null || (typeof v === 'number' && Number.isFinite(v));
  opt('availability', (v) => isObject(v) && typeof v.mode === 'string'
    && (v.trainingLimit === undefined || (c.area === 'unit' && 'new' in r && validTrainingLimit(v.mode, v.trainingLimit)))
    && (v.civilizationComponentId === undefined || v.civilizationComponentId === null || typeof v.civilizationComponentId === 'string'), '“Who can build it?” choice');
  // Settings another mod adds to its own kind's row: a set of settings.
  opt('classColumns', (v) => isObject(v) && Object.values(v).every(isPrimitive), 'settings from another mod for its kind');
  // An empty list written as null (a hand edit) is none, as format 9 read it.
  // (The Great Person effect of formats 13 and 14 loads, to be taken out with a notice: migrateFormat13.ts.)
  const greatPerson = (v: unknown) => isObject(v) && v.kind === 'expenditure' && typeof v.id === 'string' && Array.isArray(v.amounts);
  opt('gameplayRules', (v) => c.area === 'civilization' && Array.isArray(v) && v.every((r) => isGameplayRule(r) || greatPerson(r)), 'effects during play');
  opt('builderUnits', (v) => v === null || strings(v), 'builders');
  opt('resourceTypes', (v) => v === null || strings(v), 'resources it is built on');
  opt('leadsTo', (v) => v === null || strings(v), '“Leads to” list');
  opt('uniqueComponentIds', strings, 'list of unique items');
  opt('resourceYields', (v) => v === null || Array.isArray(v) && v.every((y) => isObject(y) && words(y.resourceType) && words(y.yieldType) && typeof y.amount === 'number'), 'yields on resources');
  opt('prereqTech', (v) => v === null || words(v), 'technology for its build');
  for (const key of ['buildTime', 'buildGoldCost', 'buildGoldPerImprovement']) opt(key, numberOrNull, key === 'buildTime' ? 'build time' : 'gold cost of its build');
  opt('buildWhileEmbarked', (v) => typeof v === 'boolean', '“Can be done by a unit carried over water” switch');
  opt('buildKeys', (v) => isObject(v) && Object.values(v).every((x) => x === null || typeof x === 'boolean' || typeof x === 'string' || (typeof x === 'number' && Number.isFinite(x))), 'keyboard keys of its build');
  opt('scatterPerCivilization', (v) => typeof v === 'number' && Number.isFinite(v), '“Scatter it over the map” number');
  opt('buildStyle', (v) => v === null || v === 'worker' || v === 'instant', 'way it is built');
  opt('noPrereqOr', (v) => typeof v === 'boolean', 'emptied “Needs one of these first” list');
  opt('ruleFilter', words, '“Find a rule” words');
  opt('borrowArtFromCiv', words, '“Looks like” choice');
  opt('borrowSceneFromLeader', words, 'leader scene');
  opt('leaderMusic', words, 'leader music');
  for (const key of ['primaryColor', 'secondaryColor']) {
    opt(key, (v) => isObject(v) && ['r', 'g', 'b'].every((ch) => v[ch] === undefined || (typeof v[ch] === 'number' && Number.isFinite(v[ch]))), key === 'primaryColor' ? 'main colour' : 'second colour');
  }
  for (const key of ['leader', 'ability']) {
    const part = ext[key];
    if (part === undefined) continue;
    const who = key === 'leader' ? 'leader' : 'unique ability';
    if (!isObject(part) || typeof part.name !== 'string') corrupt(who, `ext.${key}`);
    const p = part as Record<string, unknown>;
    if (p.dbName !== undefined && typeof p.dbName !== 'string') corrupt(`${who}’s hidden name`, `ext.${key}.dbName should be words in quotes`);
    record(`ext.${key}.columns`, p.columns, isPrimitive, `${who}’s settings`);
    record(`ext.${key}.texts`, p.texts, (v) => typeof v === 'string', `${who}’s texts`);
    record(`ext.${key}.assets`, p.assets, (v) => typeof v === 'string', `${who}’s pictures or sounds`);
  }
}

/**
 * Freeze every component's database identity by back-filling a missing/blank `dbName` from its current display name
 * (format 10; {@link freezeFormat9Ids} does it for the migrations of older files). Idempotent and pure (returns a copy),
 * so it is safe to run on every load and every save: once a component has a `dbName`, later renames can no longer move
 * its `Type`. A civilization's leader and unique ability are identities of their own and are frozen too.
 */
export function freezeDatabaseIds(project: CurrentProject): CurrentProject {
  let changed = false;
  // A blank name is left to be typed: validation refuses it, and what is frozen now could not follow the name it gets.
  const fragmentOf = (item: NamedItem) => (item.name.trim() ? dbFragment({ ...item, dbName: undefined }) : undefined);
  const components = project.components.map((c) => {
    let next = c;
    if (!(next.dbName && next.dbName.trim())) {
      const frag = fragmentOf(next);
      if (frag) {
        next = { ...next, dbName: frag };
        changed = true;
      }
    }
    if (isNew(next, 'civilization')) {
      const civ = next;
      let leader = civ.ext.leader;
      let ability = civ.ext.ability;
      if (!(leader.dbName && leader.dbName.trim())) {
        const frag = fragmentOf(leaderIdentity(civ));
        if (frag) leader = { ...leader, dbName: frag };
      }
      if (!(ability.dbName && ability.dbName.trim())) {
        // An ability may stay unnamed: then it is the civilization's name that is fixed.
        const frag = civ.name.trim() || ability.name.trim() ? dbFragment({ ...abilityIdentity(civ), dbName: undefined }) : undefined;
        if (frag) ability = { ...ability, dbName: frag };
      }
      if (leader !== civ.ext.leader || ability !== civ.ext.ability) {
        next = { ...civ, ext: { ...civ.ext, leader, ability } };
        changed = true;
      }
    }
    return next;
  });
  let properties = project.properties;
  if (properties.frozenTypePrefix === undefined && components.some((c) => c.dbName && c.dbName.trim())) {
    properties = { ...properties, frozenTypePrefix: normalizeTypePrefix(properties.typePrefix) };
    changed = true;
  }
  return changed ? { ...project, properties, components } : project;
}

/** A format-9 field's words for the notice: its box's words. */
const FORMAT_9_FIELD_WORDS: Readonly<Record<string, string>> = {
  description: 'new description',
  rename: 'new name',
  helpText: 'help text',
  strategyText: 'strategy text',
  civilopediaText: 'Civilopedia text',
  quote: 'quote',
  adjective: 'adjective',
  shortDescription: 'full name',
  dawnOfManQuote: 'Dawn of Man words',
  'trait.description': 'unique ability’s description',
};

/** The texts each kind kept as fields until format 9, by the column of its row they are written to (format 10 `texts`). */
const FORMAT_9_TEXTS: Readonly<Partial<Record<ComponentKind, Readonly<Record<string, string>>>>> = {
  unit: { helpText: 'Help', strategyText: 'Strategy', civilopediaText: 'Civilopedia' },
  building: { helpText: 'Help', strategyText: 'Strategy', civilopediaText: 'Civilopedia', quote: 'Quote' },
  improvement: { helpText: 'Help', civilopediaText: 'Civilopedia' },
  resource: { helpText: 'Help', civilopediaText: 'Civilopedia' },
  technology: { helpText: 'Help', quote: 'Quote', civilopediaText: 'Civilopedia' },
  civilization: { shortDescription: 'Description', adjective: 'Adjective', civilopediaText: 'Civilopedia', dawnOfManQuote: 'DawnOfManQuote' },
  ...Object.fromEntries(CLONED_ROW_KINDS.map((k) => [k, { helpText: helpTextColumn(k), civilopediaText: 'Civilopedia', ...(k === 'cityState' ? { adjective: 'Adjective' } : {}) }])),
};

/** The images each kind kept as fields until format 9, by place (format 10 `assets`). */
const FORMAT_9_ASSETS: Readonly<Record<string, string>> = { iconAssetId: 'icon', alphaIconAssetId: 'alphaIcon', dawnOfManImageAssetId: 'dawnOfMan' };

/** An improvement's own parts until format 9 (format 10 `ext`), as they were. */
const FORMAT_9_IMPROVEMENT_EXT = ['availability', 'builderUnits', 'prereqTech', 'buildTime', 'buildGoldCost', 'buildGoldPerImprovement', 'buildWhileEmbarked', 'resourceTypes', 'buildStyle', 'resourceYields'] as const;

/** Every field a format-9 component of a kind could hold; any other was kept in the file and never read. */
function format9Fields(kind: ComponentKind): ReadonlySet<string> {
  const base = ['id', 'kind', 'name', 'dbName', 'changes', 'childRows', ...Object.keys(FORMAT_9_DEFAULTS[kind as Format9Kind] ?? {})];
  const more: Partial<Record<ComponentKind, string[]>> = {
    unit: ['noCopiedEffects'],
    building: ['noCopiedEffects', 'quote'],
    resource: ['noCopiedEffects'],
    improvement: [...FORMAT_9_IMPROVEMENT_EXT, 'noCopiedEffects'],
    era: ['noCopiedEffects'],
    technology: ['leadsTo', 'noCopiedEffects'],
    civilization: ['leaderDbName', 'leaderChanges', 'cityLook', 'uniqueComponentIds', 'noCopiedEffects'],
    tweak: ['description', 'texts', 'ruleFilter', 'noPrereqOr'],
    promotion: ['noCopiedEffects', 'noPrereqOr'],
    ...Object.fromEntries(CLONED_ROW_KINDS.filter((k) => k !== 'promotion').map((k) => [k, ['noCopiedEffects']])),
  };
  return new Set([...base, ...(more[kind] ?? [])]);
}

/**
 * One format-9 component as a format-10 item edit. `report` (the 9 → 10 migration) refuses a wrongly shaped field and
 * says in the notice what it changed or dropped; without it (an older migration asking a reader of the current shape,
 * such as the item view, about a file it is still upgrading) it reads leniently and says nothing.
 */
function itemEditOf(old9: ModComponent, report?: { index: number; changed: string[] }): CurrentComponent {
  const c = old9 as unknown as Record<string, unknown>;
  const kind = c.kind as ComponentKind;
  const name = String(c.name);
  const bad = (field: string, why: string): never => {
    throw report ? damagedField(report.index, name, kind, field, why) : new Error(why);
  };
  const note = (words: string) => report?.changed.push(`${quotedName(name)}: ${words}`);
  const text = (field: string, v: unknown): string | undefined => {
    // Empty in the file (null, a hand edit: format 9 stopped on it or refused it): no text now, said.
    if (v === null) note(`its ${FORMAT_9_FIELD_WORDS[field] ?? (field.startsWith('texts.') ? `words for “${field.slice(6)}”` : field)} was empty in the file, so it now has no words of its own`);
    if (v === undefined || v === null || v === '') return undefined;
    if (typeof v !== 'string') return report ? bad(field, `${JSON.stringify(v)} is not text`) : undefined;
    return v;
  };
  const asset = (field: string, v: unknown): string | undefined => {
    if (v === undefined || v === null || v === '') return undefined;
    if (typeof v !== 'string') return report ? bad(field, `${JSON.stringify(v)} is not an image`) : undefined;
    return v;
  };
  const texts: Record<string, string> = {};
  for (const [field, column] of Object.entries(FORMAT_9_TEXTS[kind] ?? {})) {
    const words = text(field, c[field]);
    if (words !== undefined) texts[column] = words;
  }
  const assets: Record<string, string> = {};
  // Only the images its kind had (an era's or a change's hand-typed icon was never read: it goes, said below).
  for (const [field, place] of Object.entries(FORMAT_9_ASSETS)) {
    if (!(field in (FORMAT_9_DEFAULTS[kind as Format9Kind] ?? {}))) continue;
    const id = asset(field, c[field]);
    if (id !== undefined) assets[place] = id;
  }
  const columns: Record<string, unknown> = isObject(c.changes) ? { ...c.changes } : {};
  // A setting that is not a value (a hand edit: a record or a list) is refused, as the format-10 load refuses it;
  // format 9 opened it and refused to export it.
  if (report) for (const [column, v] of Object.entries(columns)) if (!isPrimitive(v)) bad('changes', `${column} ${JSON.stringify(v)} is not a value`);
  const out: Record<string, unknown> = { id: c.id };
  const ext: Record<string, unknown> = {};

  if (kind === 'tweak') {
    const area = c.target;
    if (typeof area !== 'string' || !TWEAK_AREAS.has(area)) {
      if (report) bad('target', `${JSON.stringify(area)} is not a part of the game this version can change`);
    }
    const info = TWEAK_AREAS.has(area as string) ? tweakTargetInfo(area as TweakTarget) : undefined;
    const type = c.targetType;
    if (type !== undefined && type !== null && typeof type !== 'string') bad('targetType', `${JSON.stringify(type)} is not a game name`);
    out.area = area;
    out.row = { existing: typeof type === 'string' ? type : '' };
    // Its new name and description are its words in its area's name and help columns; its other texts, in theirs.
    const rename = text('rename', c.rename);
    const description = text('description', c.description);
    if (rename !== undefined) {
      if (info?.textColumn) texts[info.textColumn] = rename;
      else note(`its new name (${quotedName(rename)}) was never written, as ${info ? `a change cannot rename the ${info.noun}` : 'its part of the game has no name to change'}, and was removed`);
    }
    if (description !== undefined) {
      if (info?.helpColumn) texts[info.helpColumn] = description;
      else note(`its new description was never written, as ${info ? `the ${info.noun} has no description a change can give` : 'its part of the game has none'}, and was removed`);
    }
    if (c.texts !== undefined && c.texts !== null) {
      if (!isObject(c.texts)) bad('texts', 'it is not a set of texts');
      const offered = new Set((info?.textColumns ?? []).map((t) => t.column));
      for (const [column, v] of Object.entries(c.texts as Record<string, unknown>)) {
        const words = text(`texts.${column}`, v);
        if (words === undefined) continue;
        if (offered.has(column)) texts[column] = words;
        else note(`its words for “${column}” were never written, as that is not a text a change of it can give, and were removed`);
      }
    }
    if (c.noPrereqOr !== undefined) ext.noPrereqOr = c.noPrereqOr;
    if (c.ruleFilter !== undefined) ext.ruleFilter = c.ruleFilter;
  } else {
    out.area = kind;
    if (FRESH_KINDS.has(kind)) {
      out.row = { new: null };
      if (c.noCopiedEffects) note('its switch “Start with no copied effects” was never read, as there is nothing it could leave out, and was removed');
    } else {
      const field = kind === 'unit' ? 'cloneFromUnit' : kind === 'building' ? 'cloneFromBuilding' : kind === 'resource' ? 'cloneFromResource' : kind === 'improvement' ? 'cloneFromImprovement' : kind === 'era' ? 'cloneFromEra' : 'cloneFrom';
      const base = c[field];
      if (base !== undefined && base !== null && typeof base !== 'string') bad(field, `${JSON.stringify(base)} is not a game name`);
      const row: Record<string, unknown> = { new: typeof base === 'string' ? base : '' };
      if (c.noCopiedEffects !== undefined && c.noCopiedEffects !== null) {
        if (typeof c.noCopiedEffects !== 'boolean') bad('noCopiedEffects', `${JSON.stringify(c.noCopiedEffects)} is not Yes or No`);
        // An improvement and an era copy their base whole (their export never read the switch): it goes, said when on.
        if (kind === 'improvement' || kind === 'era') {
          if (c.noCopiedEffects) note('its switch “Start with no copied effects” was never read by the export (it copies its base whole) and was removed');
        } else row.noCopiedEffects = c.noCopiedEffects;
      }
      out.row = row;
    }
    if (kind === 'unit' || kind === 'building') ext.availability = c.availability;
    if (kind === 'improvement') for (const key of FORMAT_9_IMPROVEMENT_EXT) if (c[key] !== undefined) ext[key] = c[key];
    if (kind === 'technology' && c.leadsTo !== undefined) ext.leadsTo = c.leadsTo;
    if (kind === 'promotion' && c.noPrereqOr !== undefined) ext.noPrereqOr = c.noPrereqOr;
    if (kind === 'civilization') {
      const trait = isObject(c.trait) ? c.trait : {};
      const modifiers = isObject(trait.modifiers) ? { ...trait.modifiers } : {};
      if (trait.modifiers === null) note('its unique ability’s settings were empty in the file, so it now has none of its own');
      for (const [column, v] of Object.entries(modifiers)) if (!isPrimitive(v)) bad(`trait.modifiers.${column}`, `${JSON.stringify(v)} is not a value`);
      if (c.leaderChanges !== undefined && c.leaderChanges !== null && !isObject(c.leaderChanges)) bad('leaderChanges', 'it is not a set of settings');
      for (const [column, v] of Object.entries(isObject(c.leaderChanges) ? c.leaderChanges : {})) if (!isPrimitive(v)) bad(`leaderChanges.${column}`, `${JSON.stringify(v)} is not a value`);
      const leaderName = c.leaderName === undefined || c.leaderName === null ? '' : c.leaderName;
      if (typeof leaderName !== 'string') bad('leaderName', `${JSON.stringify(leaderName)} is not a name`);
      const abilityName = trait.name === undefined || trait.name === null ? '' : trait.name;
      if (typeof abilityName !== 'string') bad('trait.name', `${JSON.stringify(abilityName)} is not a name`);
      const portrait = asset('leaderIconAssetId', c.leaderIconAssetId);
      const abilityText = text('trait.description', trait.description);
      ext.leader = {
        name: leaderName,
        ...(c.leaderDbName !== undefined ? { dbName: c.leaderDbName } : {}),
        columns: isObject(c.leaderChanges) ? { ...c.leaderChanges } : {},
        texts: {},
        assets: portrait !== undefined ? { icon: portrait } : {},
      };
      ext.ability = {
        name: abilityName,
        ...(trait.dbName !== undefined ? { dbName: trait.dbName } : {}),
        columns: modifiers,
        texts: abilityText !== undefined ? { Description: abilityText } : {},
        assets: {},
      };
      ext.primaryColor = c.primaryColor;
      ext.secondaryColor = c.secondaryColor;
      ext.borrowArtFromCiv = c.borrowArtFromCiv;
      ext.borrowSceneFromLeader = c.borrowSceneFromLeader;
      if (c.uniqueComponentIds !== undefined) ext.uniqueComponentIds = c.uniqueComponentIds;
      // Its city look is its ArtStyle columns (one pick, as a change's): the look's three values. Columns set by hand
      // there were the app's own (refused, never written), and a look the app does not know was refused too.
      const handStyle = CITY_LOOK_COLUMNS.filter((col) => col in columns);
      if (handStyle.length > 0) {
        note(`its settings typed into the file by hand for the city look (${handStyle.join(', ')}) were never written (5CAM sets them from the city look) and were removed`);
        for (const col of handStyle) delete columns[col];
      }
      const look = c.cityLook;
      if (look !== undefined && look !== null && look !== '') {
        if (typeof look !== 'string') bad('cityLook', `${JSON.stringify(look)} is not a city look`);
        const known = CITY_LOOKS.find((l) => l.id === look);
        if (known) Object.assign(columns, { ArtStyleType: known.type, ArtStyleSuffix: known.suffix, ArtStylePrefix: known.prefix });
        else note(`its city look “${String(look)}” is not one 5CAM knows; it was removed, so its cities look like those of the civilization it looks like`);
      }
    }
  }
  if (report) {
    const known = format9Fields(kind);
    const stray = Object.keys(c).filter((k) => !known.has(k));
    // A civilization's ability held a name, a hidden name, a description and settings; anything else was never read.
    if (kind === 'civilization' && isObject(c.trait)) for (const k of Object.keys(c.trait)) if (!['name', 'dbName', 'description', 'modifiers'].includes(k)) stray.push(`trait.${k}`);
    if (stray.length > 0) note(`settings 5CAM never read (${stray.map((k) => FORMAT_9_FIELD_WORDS[k] ?? k).join(', ')}) were kept in the file by hand and were removed`);
  }
  return {
    ...out,
    name: c.name,
    ...(c.dbName !== undefined ? { dbName: c.dbName } : {}),
    columns,
    ...(c.childRows !== undefined ? { lists: c.childRows } : {}),
    texts,
    assets,
    ext,
  } as CurrentComponent;
}

/** A component of a file still being upgraded, as a reader of the current shape takes it (no notes, no refusals). */
function asCurrent(c: ModComponent): CurrentComponent {
  return itemEditOf(c);
}

/** A project still being upgraded, as a reader of the current shape takes it (the item view of an older migration). */
function asCurrentProject(project: ModProject): CurrentProject {
  return { ...project, properties: packagesOf(project.properties).properties, components: project.components.map(asCurrent) };
}

/** A project as format 10 held it: one item edit for everything, with the two expansion tick boxes. */
type Format10Project = Omit<CurrentProject, 'properties'> & { properties: Format10Properties };

/**
 * Format 10's properties as format 11's, with what changed in words:
 * - Brave New World ticked → Always require; not ticked → Don’t require, as the user chose (the box said "leave
 *   ticked"), so the export stays as it was.
 * - Gods and Kings ticked → Always require; not ticked (the default) → Automatic: the mod now requires it when
 *   something in it needs it, said in the notice by {@link noteNewRequirements}.
 * - A rule typed under the other mods naming one of them as needed (a dependency on a download whose id is a known
 *   package's, in any case, with braces or not) → that package's Always require, and the rule goes; one with a
 *   version range stays, as the package's Always require with its range.
 */
function packagesOf(old: Format10Properties): { properties: ModProperties; moved: string[] } {
  const { requiresGodsAndKings, requiresBraveNewWorld, ...rest } = old as Format10Properties & Record<string, unknown>;
  const packages: PackageChoices = { braveNewWorld: requiresBraveNewWorld === true ? 'require' : 'dontRequire' };
  if (requiresGodsAndKings === true) packages.godsAndKings = 'require';
  const moved: string[] = [];
  const rules = (old.modRelationships ?? []).filter((r) => {
    const known = r.relation === 'dependency' && r.target === 'dlc' ? packageByGuid(r.id ?? '') : undefined;
    // A rule with a version range stays a rule: it counts as the package's Always require, and the .modinfo keeps its
    // range on the package's line (modinfo.ts).
    if (!known || r.minVersion !== undefined || r.maxVersion !== undefined) return true;
    packages[known.id] = 'require';
    moved.push(known.name);
    return false;
  });
  const properties = { ...(rest as Omit<ModProperties, 'packages'>), packages, ...(old.modRelationships ? { modRelationships: rules } : {}) } as ModProperties;
  return { properties, moved };
}

/** Format 10 → 11: the expansion tick boxes become a choice per package ({@link packagesOf}). */
function migrateV10toV11(project: Format10Project, changed: string[] = []): CurrentProject {
  const { properties, moved } = packagesOf(project.properties);
  for (const name of [...new Set(moved)]) {
    changed.push(`Mod properties: the rule that the mod needs ${name} is now its choice “Always require” under What players need, and the rule was removed`);
  }
  return { ...project, properties, formatVersion: 11 };
}

/**
 * What the export of an upgraded file requires that the older version's did not (an expansion or pack left Automatic
 * that something needs), each said with why, so nothing changes unseen.
 */
function noteNewRequirements(old: Format10Properties, current: CurrentProject, changed: string[]): void {
  const before = new Set<string>([
    ...(old.requiresGodsAndKings ? [cleanGuid(DLC_PACKAGES[0]!.guid)] : []),
    ...(old.requiresBraveNewWorld ? [cleanGuid(DLC_PACKAGES[1]!.guid)] : []),
    ...(old.modRelationships ?? []).filter((r) => r.relation === 'dependency' && r.target === 'dlc').map((r) => cleanGuid(r.id ?? '')),
  ]);
  let needs;
  try {
    needs = validateProjectWithNeeds(current).needs;
  } catch {
    return; // A project the checks cannot read opens as it is; its problems are shown once it is open.
  }
  for (const pkg of requiredPackages(current.properties, needs)) {
    if (before.has(cleanGuid(pkg.guid))) continue;
    const reasons = needs.find((n) => n.package.id === pkg.id)?.reasons.map((r) => {
      // Its item's name in marks: the name can be any words.
      const name = current.components.find((c) => c.id === r.componentId)?.name.trim() || 'Unnamed';
      return r.words.startsWith(`${name}: `) ? messageHead(name) + r.words.slice(name.length + 2) : r.words;
    }) ?? [];
    const shown = reasons.length > 3 ? [...reasons.slice(0, 2), `${reasons.length - 2} more`] : reasons;
    changed.push(
      `Mod properties: the mod now requires ${pkg.name}, needed by ${andList(shown)}; the older version did not require it. To leave it out, choose “Don’t require” under What players need`
    );
  }
}

/**
 * v9 → v10: one item edit for everything. Each component's fields become the records of one
 * shape, with what format 9 wrote unchanged:
 *
 * - `kind` and a change's `target` → `area`; what it is based on (`cloneFrom…`, a change's `targetType`) → `row`
 *   (`new`, null for a technology or civilization, written fresh; `existing`), with "Start with no copied effects";
 * - `changes` → `columns`, `childRows` → `lists`, as they were;
 * - its texts → `texts` by the column the game reads them from (a unit's `helpText` is Help, a belief's is its
 *   Description; a change's `rename` is its area's name column, `description` its help column, `texts` as they were);
 *   blank texts are left out, as format 9 wrote nothing for them;
 * - its images → `assets` (`icon`, a civilization's `alphaIcon` and `dawnOfMan`, its leader's portrait);
 * - the rest → `ext`: who can build it, an improvement's build action, builders and resources, a technology's "Leads
 *   to", a promotion's emptied "Needs one of these first", the global rules' "Find a rule" words;
 * - a civilization → three linked item edits: its own row, its leader (`leaderName`, `leaderDbName`,
 *   `leaderChanges`, its portrait) and its ability (`trait`: name, hidden name, description, settings); its city look
 *   (`cityLook`) → its three ArtStyle columns, the same values the export wrote.
 *
 * What format 9 kept but never wrote goes, said in the notice: a change's new name or description where its part of
 * the game has none, a change's words for a column it cannot give text, settings typed by hand for a city look's
 * columns, a city look the app does not know (which stopped the export), fields this version never read. A value of
 * the wrong type (a number in a text, an image or a name) refuses the file.
 */
function migrateV9toV10(project: ModProject, changed: string[] = []): Format10Project {
  const components = project.components.map((c, index) => itemEditOf(c, { index, changed }));
  return { ...project, components, formatVersion: 10 };
}

const MIGRATIONS: Record<number, (p: ModProject, notes: string[], changed: string[]) => ModProject> = {
  1: migrateV1toV2,
  2: migrateV2toV3,
  3: migrateV3toV4,
  4: migrateV4toV5,
  5: migrateV5toV6,
  6: migrateV6toV7,
  7: migrateV7toV8,
  // (It merges no list; what it changed it says in `changed`.)
  8: (p, _notes, changed) => migrateV8toV9(p, changed),
};

/** Whether the app uses this as the address of a place in it (Mod properties, a project page), so no item can have it for an id. */
const isPlaceId = (id: string) => id === 'properties' || id.startsWith('page:');

/**
 * An item whose id is a place's (a file merged or written by hand) could not be told from that place: opening Mod
 * properties showed the item. It gets another id, the same each time, and what names items by id follows: who can build
 * an item, effects during play, and the files under Maps and media. No id is written to the mod.
 */
function withoutPlaceIds(project: CurrentProject): CurrentProject {
  const used = new Set(project.components.map((c) => c.id));
  const ids = new Map<string, string>();
  for (const { id } of project.components) {
    if (!isPlaceId(id)) continue;
    const base = `item-${id.replace(/[^a-z0-9]+/gi, '-')}`;
    let next = base;
    for (let n = 2; used.has(next); n++) next = `${base}-${n}`;
    used.add(next);
    ids.set(id, next);
  }
  if (!ids.size) return project;
  const own = 'project:';
  const follow = (v: unknown): unknown => {
    if (typeof v === 'string') return ids.get(v) ?? (v.startsWith(own) && ids.has(v.slice(own.length)) ? own + ids.get(v.slice(own.length))! : v);
    if (Array.isArray(v)) return v.map(follow);
    return isObject(v) ? Object.fromEntries(Object.entries(v).map(([k, x]) => [k, follow(x)])) : v;
  };
  const components = project.components.map((c) => {
    const ext: Record<string, unknown> = { ...c.ext };
    for (const key of ['availability', 'gameplayRules', 'uniqueComponentIds']) if (ext[key] !== undefined) ext[key] = follow(ext[key]);
    return { ...c, id: ids.get(c.id) ?? c.id, ext } as typeof c;
  });
  const pack = project.pack && { ...project.pack, files: project.pack.files.map((f) => ({ ...f, target: ids.get(f.target) ?? f.target })) };
  return { ...project, components, ...(pack ? { pack } : {}) };
}

/**
 * Run a parsed JSON document through the full load pipeline and return a
 * current-format, identity-frozen {@link CurrentProject}. Throws a user-facing
 * Error for anything that is not a loadable project.
 */
export function loadProject(raw: unknown, notes: string[] = [], changed: string[] = []): CurrentProject {
  assertProjectEnvelope(raw);
  if (raw.formatVersion === CURRENT_FORMAT_VERSION) return readUp(raw, notes, changed);
  // Up to format 15 the links, and the roles of the translations, hold the names that were made then, and the steps find
  // items by them; format 16 gives the names made now (migrateFormat16.ts).
  return toFormat16(withNamesAsBefore(() => readUp(raw, notes, changed)), changed);
}

/** {@link loadProject}, but for what format 16 changes. */
function readUp(raw: { formatVersion: number } & Record<string, unknown>, notes: string[], changed: string[]): CurrentProject {
  let current: CurrentProject;
  let ten: Format10Project | undefined;
  if (raw.formatVersion >= 11) current = raw as unknown as CurrentProject;
  else if (raw.formatVersion === 10) ten = raw as Format10Project;
  else {
    let project = raw as unknown as ModProject;
    // Fill missing fields as the format-9 loader did before any migration reads them: a sparse old file (a v1
    // civilization with no trait, say) would otherwise crash a migration with a raw TypeError.
    project = { ...project, components: project.components.map(normalizeFormat9Component) };
    // Apply each step's migration in order until the file is format 9. Each migration bumps formatVersion, so this
    // also terminates on an unknown gap.
    while (project.formatVersion < 9) {
      const step = MIGRATIONS[project.formatVersion];
      if (!step) {
        throw new DamagedProjectError('it says it is a version of the project file that never was', `formatVersion is ${project.formatVersion}`);
      }
      project = step(project, notes, changed);
    }
    // As the format-9 loader left it, then one item edit for everything (format 10).
    project = { ...project, components: project.components.map(normalizeFormat9Component) };
    ten = migrateV9toV10(project, changed);
    // What the migration made is checked as a format-10 file is, so a file the upgrade opens also opens when saved.
    ten.components.forEach((c, i) => assertItemEditShape(c as unknown as Record<string, unknown>, i));
  }
  // A choice per expansion or pack (format 11).
  if (ten) current = migrateV10toV11(ten, changed);
  // A text of the mod's own that the file leaves out is a blank one: the .modinfo writes each. A mod id left out, and a
  // rule about another mod with no id, are said by validation.
  const { guid, teaser, description, authors, modRelationships } = current!.properties;
  const rules = modRelationships?.some((r) => r.id == null) ? modRelationships.map((r) => ({ ...r, id: r.id ?? '' })) : modRelationships;
  current = { ...current!, properties: { ...current!.properties, guid: guid ?? '', teaser: teaser ?? '', description: description ?? '', authors: authors ?? '', ...(rules ? { modRelationships: rules } : {}) } };
  // Back-fill each component with its kind's factory defaults, so an older or
  // hand-edited file reaches the current component shape before anything reads
  // its nested fields.
  current = { ...current, components: current.components.map(normalizeComponent) };
  // A picture's fit it cannot use (not one of the choices, kept with no picture, or on a painting, which keeps its own
  // shape): dropped, and said. Said in the one notice: an upgraded file's (with what format 11 added, below) or, for a
  // current file, the notice of what was tidied (main/projectFiles.ts).
  current = { ...current, components: current.components.map((c) => withoutStrayFits(c, changed)) };
  // Some format 11 files keyed a victory award by its points. Reuse the same number
  // across changes and copies so a removal still matches the award it used to address.
  current = { ...current, formatVersion: CURRENT_FORMAT_VERSION, components: current.components.map((c) => numberLegacyAwards(c, changed)) };
  current = withoutPlaceIds(current);
  // A removed key stored before a list's key grew (a theming bonus's "whose works") meant every row of its
  // other columns: it becomes one key per value of the new column, which names the same rows. An added row that does
  // not name the new column replaced every such row and now replaces one: said.
  current = { ...current, components: current.components.map((c) => widenedListKeys(c, changed)) };
  // In older files a game speed's calendar steps are keyed by their months per turn; they are now told apart by
  // their place, so two steps may share a length. The calendar the mod writes is the same, so nothing is said.
  current = placedCalendars(current, changed);
  // Format 13 (formats 12 to 14 merged): effects the game's tables give become table edits, the Great Person effect
  // goes, and format 12's direct table edits become changes or are set aside (migrateFormat13.ts), each said.
  current = legacyRowsAsChanges(effectsAsTables(current, changed), changed);
  // A unique ability's "Every unit starts with a promotion" (Trait_FreePromotions, which the game never reads) becomes
  // the same promotions by unit type (migrateFormat13.ts, step 5), said.
  current = freePromotionsByUnitType(current, changed);
  if (ten) noteNewRequirements(ten.properties, current, changed);
  // Identities are frozen at export, not on load: a component that has never
  // been exported keeps following its name until it is. Only the migrations
  // above freeze, for files from before ids were stored, whose mods may already
  // have been exported under those names.
  return current;
}

/**
 * An item without the pictures' fits it cannot use (`<place>.fit` in its `assets` or its leader's, art/pictures.ts): a
 * value that is not one of the choices, or a fit kept with no picture at its place. Each one dropped is said in
 * `changed` (the opening notice), so a hand edit never leaves an error the editor cannot fix.
 */
function withoutStrayFits<C extends CurrentProject['components'][number]>(c: C, changed: string[]): C {
  const tidy = (record: Readonly<Record<string, string>> | undefined): Record<string, string> | undefined => {
    if (!record) return record;
    let out: Record<string, string> | undefined;
    for (const [key, value] of Object.entries(record)) {
      if (!isFitKey(key)) continue;
      const place = key.slice(0, -'.fit'.length);
      const kind = pictureKindOf(place);
      const bad = !kind
        ? 'belongs to no picture'
        : !record[place]
          ? 'was kept with no picture'
          : PICTURES[kind].ownShape
            ? 'is not used (it keeps its own shape)'
            : !(PICTURE_FITS as readonly string[]).includes(value)
              ? 'is not one of the choices'
              : undefined;
      if (!bad) continue;
      out ??= { ...record };
      delete out[key];
      changed.push(`${quotedName(c.name)}: how ${kind ? PICTURES[kind].what.replace(/^an? /, 'its ') : `its “${place}”`} fills its shape (“${value}”) ${bad}, so it was removed`);
    }
    return out ?? (record as Record<string, string>);
  };
  const assets = tidy(c.assets)!;
  const leader = (c.ext as { leader?: { assets?: Record<string, string> } } | undefined)?.leader;
  const leaderAssets = leader ? tidy(leader.assets) : undefined;
  if (assets === c.assets && leaderAssets === leader?.assets) return c;
  return { ...c, assets, ...(leader && leaderAssets !== leader.assets ? { ext: { ...(c.ext as object), leader: { ...leader, assets: leaderAssets } } } : {}) } as C;
}

/**
 * An item whose list keys predate a column joining its list's key (childTables `keyWidened`: a theming bonus's
 * RequiresOwner and RequiresAnyButOwner).
 *
 * - A removed key (or a key of a stored order) that does not name such a column matched every row of its other
 *   columns: it becomes one key per value the column takes, so it removes (or places) the same rows and nothing else.
 *   What the mod writes does not change, and nothing is said.
 * - An added row that does not name such a column replaced every row of its other key columns (the Museum's twin
 *   sets, both, for one Description): it now replaces only the row whose rules match, its blank read as 0, so the mod
 *   ends with the twin too (11 rows of the Museum become 12). That changes what the mod writes, so it is said in
 *   `changed`, naming the rows that now stay; the row is then stored naming the column (0), so it is said once.
 *   A row that already named every column (the editor writes a flag as 0 or 1) cannot be told from one saved now.
 */
function widenedListKeys(c: CurrentComponent, changed: string[] = []): CurrentComponent {
  let lists: CurrentComponent['lists'] | undefined;
  const unnamed = (k: ChildRowKey, columns: string[]) => columns.some((col) => k[col] === undefined || k[col] === '');
  for (const [table, edit] of Object.entries(c.lists ?? {})) {
    const spec = childTableSpec(table);
    const widened = spec?.keyWidened;
    if (!edit || !spec || !widened) continue;
    const columns = Object.keys(widened);
    const widen = (keys: ChildRowKey[] | undefined) =>
      keys?.flatMap((k) => columns.reduce<ChildRowKey[]>((out, col) => (k[col] !== undefined && k[col] !== '' ? out : out.flatMap((key) => widened[col]!.map((v) => ({ ...key, [col]: v })))), [k]));
    let next: ChildRowsEdit = edit;
    if (edit.removed?.some((k) => unnamed(k, columns))) next = { ...next, removed: widen(edit.removed)! };
    if (edit.order?.some((k) => unnamed(k, columns))) next = { ...next, order: widen(edit.order)! };
    if (edit.added?.some((r) => unnamed(r, columns))) {
      const parent = 'existing' in c.row ? c.row.existing : componentSourceType(c);
      const base = parent ? (baseChildRows(table, parent) as ChildRow[]) : [];
      next = {
        ...next,
        added: edit.added.map((row) => {
          if (!unnamed(row, columns)) return row;
          const named = { ...row, ...Object.fromEntries(columns.filter((col) => row[col] === undefined || row[col] === '').map((col) => [col, 0])) } as ChildRow;
          // The rows it replaced, as the released key (its columns without the widened ones) named them, less the
          // one it replaces now.
          const before = base.filter((b) => spec.key.filter((k) => !columns.includes(k)).every((k) => String(b[k] ?? '') === String(row[k] ?? '')));
          const stay = before.filter((b) => !sameChildKey(spec, b, named));
          if (stay.length) {
            changed.push(
              `${quotedName(c.name)}: in ${spec.label}, “${describeChildRow(spec, row)}” replaced every entry of the game with the same name; it now replaces only the one with the same ${andList(columns.map((col) => `“${spec.columns.find((x) => x.column === col)?.label ?? col}”`))}, so the mod now also keeps ${andList(stay.map((r) => `“${describeChildRow(spec, r)}”`))}. To end as before, remove ${stay.length === 1 ? 'it' : 'them'} in the list.`
            );
          }
          return named;
        }),
      };
    }
    if (next !== edit) lists = { ...(lists ?? c.lists), [table]: next };
  }
  return lists ? { ...c, lists } : c;
}

/**
 * Game speed calendar edits stored before the steps had places: keyed by months per turn, an edit ended
 * with the steps it started from that it kept, in their order, then the steps it added (the old SQL deleted each key
 * and appended). Each becomes the same calendar, whole, by place: every step it starts from removed and the steps it
 * ended with added, numbered from 1. What it starts from is what the generator keeps (gameSpeedCalendar `itemCalendar`): a game
 * speed's rows, another of this mod's speeds as it ends, or a game speed after this mod's earlier changes; those are
 * turned first. A step of no turns that is not the last adds nothing to the game (the last one's months still count
 * after the end), so it is dropped and said. Otherwise what the mod writes does not change, and nothing is said.
 */
export function placedCalendars(project: CurrentProject, changed: string[] = []): CurrentProject {
  const table = 'GameSpeed_Turns';
  const place = PLACED_LISTS[table]!;
  const legacy = (c: CurrentComponent) => {
    const edit = c.lists?.[table];
    return !!edit && [...(edit.added ?? []), ...(edit.removed ?? [])].some((r) => r[place] === undefined);
  };
  if (!project.components.some(legacy)) return project;
  let current = project;
  const prefix = normalizeTypePrefix(project.properties.typePrefix);
  const done = new Set<string>();
  const turn = (id: string, depth: number) => {
    const c = current.components.find((x) => x.id === id);
    if (!c || done.has(id) || depth > 32) return;
    done.add(id);
    // What it starts from is turned first: this mod's speed it is based on, this mod's changes to the game speed it is
    // based on (written before it, generate/order.ts), or a change's earlier changes to the same speed.
    const deps = isTweak(c)
      ? current.components.slice(0, current.components.indexOf(c)).filter((x) => isTweak(x) && x.area === 'gameSpeed' && x.row.existing === c.row.existing)
      : current.components.filter(
          (x) =>
            isNew(c, 'gameSpeed') &&
            x.id !== c.id &&
            ((isNew(x, 'gameSpeed') && componentTypeName('gameSpeed', x, prefix) === c.row.new) || (isTweak(x) && x.area === 'gameSpeed' && x.row.existing === c.row.new))
        );
    for (const d of deps) turn(d.id, depth + 1);
    if (!legacy(c)) return;
    const now = current.components.find((x) => x.id === id)!;
    const start = itemCalendar(now, current, prefix).start;
    const edit = now.lists![table]!;
    const months = (r: ChildRowKey) => String(r.MonthIncrement ?? '');
    const gone = new Set([...(edit.removed ?? []), ...(edit.added ?? [])].map(months));
    let ends = [...start.filter((r) => !gone.has(months(r))), ...(edit.added ?? [])].map((r) => ({ months: Number(r.MonthIncrement ?? 0), turns: Number(r.TurnsPerIncrement ?? 0) }));
    const empty = ends.filter((x, i) => x.turns <= 0 && i < ends.length - 1);
    if (empty.length) {
      ends = ends.filter((x, i) => !(x.turns <= 0 && i < ends.length - 1));
      changed.push(`${quotedName(now.name)}: its calendar had ${empty.length === 1 ? 'a step' : `${empty.length} steps`} of no turns before its last, which add nothing to a game, so ${empty.length === 1 ? 'it was' : 'they were'} removed`);
    }
    const added = ends.map((x, i) => ({ [place]: i + 1, MonthIncrement: x.months, TurnsPerIncrement: Math.max(0, x.turns) }));
    const next: ChildRowsEdit = { ...(start.length ? { removed: start.map((r) => ({ [place]: r[place]! })) } : {}), added };
    current = { ...current, components: current.components.map((x) => (x.id === id ? { ...x, lists: { ...x.lists, [table]: next } } : x)) as CurrentProject['components'] };
  };
  for (const c of project.components) turn(c.id, 0);
  return current;
}

/** The game sorts the points. A place only identifies the row for editing. */
function numberLegacyAwards(c: CurrentComponent, changed: string[]): CurrentComponent {
  const edit = c.lists?.VictoryPointAwards;
  if (c.area !== 'victory' || !edit) return c;
  const copy = { ...edit };
  let updated = false;
  for (const part of ['added', 'removed', 'replaced'] as const) {
    const rows = edit[part];
    if (!rows) continue;
    copy[part] = rows.map((row) => {
      if (row.Place !== undefined || row.VictoryPoints === undefined) return row;
      updated = true;
      return part === 'removed' ? { Place: row.VictoryPoints } : { ...row, Place: row.VictoryPoints };
    });
  }
  if (!updated) return c;
  changed.push(`${quotedName(c.name)} now numbers its victory awards so several teams can earn the same points.`);
  return { ...c, lists: { ...c.lists, VictoryPointAwards: copy } };
}
