/**
 * Lookup and presentation helpers over the generated database catalogs
 * (./civ5db.generated.ts), joining them with the curated labels in
 * ./civ5data.ts. Used by the editor dropdowns and by validation; pure data,
 * browser-safe.
 */

import { BASE_CIVILIZATIONS, ERAS, GREAT_WORK_SLOT_TYPES, MAJOR_CIV_APPROACHES, MINOR_CIV_APPROACHES, REGION_TYPES, RESOURCE_CLASSES, SPECIALIST_TYPES, TECHNOLOGIES, TERRAIN_TYPES, YIELD_TYPES } from './civ5data';
import {
  DB_BELIEFS,
  DB_BUILDING_CLASSES,
  DB_BUILDINGS,
  DB_BUILDS,
  DB_CITY_STATES,
  DB_FIXED_ROWS,
  DB_GREAT_WORKS,
  DB_LEAGUE_NAMES,
  DB_LEAGUE_PROJECTS,
  DB_LEAGUE_REWARDS,
  DB_LEAGUE_SESSIONS,
  DB_PROCESSES,
  DB_PROJECTS,
  DB_RESOLUTIONS,
  DB_ROUTES,
  DB_TYPE_PACKAGES,
  DB_UNIT_AIS,
  DB_UNIT_CLASSES,
  DB_UNIT_COMBATS,
  DB_VICTORIES,
  DB_CIVILIZATIONS,
  DB_FEATURES,
  DB_FLAVORS,
  DB_GAME_SPEEDS,
  DB_HANDICAPS,
  DB_IMPROVEMENTS,
  DB_POLICIES,
  DB_POLICY_BRANCHES,
  DB_PROMOTIONS,
  DB_RELIGIONS,
  DB_RESOURCES,
  DB_TABLE_COLUMNS,
  DB_TRAITS,
  DB_UNITS,
  type Civ5DbBuilding,
  type Civ5DbUnit,
} from './civ5db.generated';
import { humanizeColumn, possessive } from '../format';
import { TYPE_KIND_TABLE, type TypeKind } from '../ids';
import { BASE_COLUMN_KINDS, BASE_TABLE_COLUMNS, BASE_TYPES } from './baseData.generated';
import { BASE_MAIN } from './baseRows.generated';
import { packageWords } from './packages';


export const UNIT_BY_TYPE = new Map(DB_UNITS.map((u) => [u.type, u]));
export const BUILDING_BY_TYPE = new Map(DB_BUILDINGS.map((b) => [b.type, b]));
const PROMOTION_TYPES = new Set(DB_PROMOTIONS.map((p) => p.type));
export const CIV_BY_TYPE = new Map(DB_CIVILIZATIONS.map((c) => [c.type, c]));
export const BASE_TECH_TYPES = new Set(TECHNOLOGIES.map((t) => t.type));
export const BASE_ERA_TYPES = new Set(ERAS.map((e) => e.type));
export const RESOURCE_TYPES = new Set(DB_RESOURCES.map((r) => r.type));
const IMPROVEMENT_TYPE_SET = new Set(DB_IMPROVEMENTS.map((i) => i.type));
export const YIELD_KEYS = new Set(YIELD_TYPES.map((y) => y.type));
/**
 * Improvements no worker builds and no city works: the map-only City Ruins /
 * Encampment / Ancient Ruins, and the Archaeological Dig, which an
 * Archaeologist leaves for one turn before it becomes a Landmark or a Great Work.
 */
const NOT_WORKED_IMPROVEMENTS = new Set([
  'IMPROVEMENT_CITY_RUINS', 'IMPROVEMENT_BARBARIAN_CAMP', 'IMPROVEMENT_GOODY_HUT', 'IMPROVEMENT_ARCHAEOLOGICAL_DIG',
]);
/** Improvements that make sensible clone/art sources. */
const REAL_IMPROVEMENTS = DB_IMPROVEMENTS.filter((i) => !NOT_WORKED_IMPROVEMENTS.has(i.type));
export const IMPROVEMENT_CLONE_SET = new Set(REAL_IMPROVEMENTS.map((i) => i.type));

/**
 * Every base-game `Type`, by table — the whole table, including barbarian,
 * minor-civ and DLC rows the pickers leave out — for detecting when a *new*
 * component's Type would collide with an existing row. Every one of these
 * tables has a unique Type column, so a collision rejects the insert and the
 * rest of the file with it. The curated catalogues are folded in too.
 */
const BASE_TYPE_SETS = new Map<string, Set<string>>(Object.entries(BASE_TYPES).map(([table, types]) => [table, new Set(types)]));
for (const [table, extra] of [
  ['Civilizations', CIV_BY_TYPE.keys()],
  ['Units', UNIT_BY_TYPE.keys()],
  ['Buildings', BUILDING_BY_TYPE.keys()],
  ['Improvements', IMPROVEMENT_TYPE_SET],
  ['Resources', RESOURCE_TYPES],
  ['Technologies', BASE_TECH_TYPES],
  ['Eras', BASE_ERA_TYPES],
  ['UnitPromotions', PROMOTION_TYPES],
  ['Policies', DB_POLICIES.map((p) => p.type)],
  ['Beliefs', DB_BELIEFS.map((b) => b.type)],
  ['GameSpeeds', DB_GAME_SPEEDS.map((g) => g.type)],
  ['HandicapInfos', DB_HANDICAPS.map((h) => h.type)],
  ['Traits', DB_TRAITS.map((t) => t.type)],
  ['Leaders', DB_CIVILIZATIONS.map((c) => c.leader)],
  ['Flavors', DB_FLAVORS.map((f) => f.type)],
] as const) {
  const set = BASE_TYPE_SETS.get(table) ?? BASE_TYPE_SETS.set(table, new Set()).get(table)!;
  for (const t of extra) set.add(t);
}

// A Great Work's Type, its class's and its slot's share the GREAT_WORK_ prefix and the game's one map of names
// (CvDllDatabaseUtility.cpp 128-160; religions-great-works-routes.md W2): a new work named like a class or a slot ("Art",
// "Slot Music") would take that name, so they count as names the game already has.
{
  const works = BASE_TYPE_SETS.get('GreatWorks') ?? BASE_TYPE_SETS.set('GreatWorks', new Set()).get('GreatWorks')!;
  for (const t of [...(BASE_TYPES.GreatWorkClasses ?? []), ...(BASE_TYPES.GreatWorkSlots ?? [])]) works.add(t);
}

/** Whether `type` is a row of the base-game `table` (e.g. 'Leaders', 'UnitClasses'). */
export function baseTypeInTable(table: string, type: string): boolean {
  return BASE_TYPE_SETS.get(table)?.has(type) ?? false;
}

/**
 * Whether `type` is an existing base-game Type for the given identity (a
 * component kind, or a sub-identity such as 'leader', 'trait', 'unitClass',
 * 'build', 'playerColor', 'color' — see TYPE_KIND_TABLE).
 */
export function baseGameTypeExists(identity: string, type: string): boolean {
  const table = TYPE_KIND_TABLE[identity as TypeKind];
  return table ? baseTypeInTable(table, type) : false;
}

/**
 * What a column of a game table holds, read from the base game's own rows:
 * 'number', 'text', `ref:<Table>` (a Type from that table), or undefined when
 * the base game never sets it (no evidence, so no check).
 */
export function columnKind(table: string, column: string): string | undefined {
  // All game city strategies leave this blank. CvCityStrategyAI.cpp 88–92, 1134
  // resolves the value as a technology just like the prerequisite alongside it.
  if (table === 'AICityStrategies' && column === 'TechObsolete') return 'ref:Technologies';
  return BASE_COLUMN_KINDS[table]?.[column];
}

/** Every column of a game table the base data knows, for tables the curated column lists lack (Civilizations). */
export function knownTableColumns(table: string): readonly string[] | undefined {
  return DB_TABLE_COLUMNS[table] ?? BASE_TABLE_COLUMNS[table];
}

const ERA_LABEL = new Map(ERAS.map((e) => [e.type, e.label]));

/** "CIVILIZATION_ROME" -> "Rome", preferring the curated civ labels. */
export function civShortLabel(civType: string): string {
  const curated = BASE_CIVILIZATIONS.find((c) => c.civ === civType);
  if (curated) return curated.label.split(' (')[0]!;
  return CIV_BY_TYPE.get(civType)?.label ?? civType;
}

/** "Gods & Kings expansion" -> "Gods and Kings", as Mod properties writes it, for compact dropdown labels. */
const shortPackage = (pkg: string) => packageWords(pkg.replace(' expansion', ''));

function uniqueSuffix(item: { uniqueToCiv: string | null; replaces: string | null; requiresPackage: string | null }, replacesLabel: string | null): string {
  if (!item.uniqueToCiv) {
    // Shared expansion/DLC content (e.g. the Gatling Gun, the Wonders of the
    // Ancient World wonders) still only exists for players who own it.
    return item.requiresPackage ? ` (${shortPackage(item.requiresPackage)})` : '';
  }
  const civ = civShortLabel(item.uniqueToCiv);
  let s = ` — ${possessive(civ)} unique`;
  if (replacesLabel) s += ` ${replacesLabel}`;
  if (item.requiresPackage) s += ` (${shortPackage(item.requiresPackage)})`;
  return s;
}

export function describeUnit(u: Civ5DbUnit): string {
  return u.label + uniqueSuffix(u, u.replaces ? (UNIT_BY_TYPE.get(u.replaces)?.label ?? null) : null);
}

export function describeBuilding(b: Civ5DbBuilding): string {
  return b.label + uniqueSuffix(b, b.replaces ? (BUILDING_BY_TYPE.get(b.replaces)?.label ?? null) : null);
}

export interface OptionGroup {
  label: string;
  /** `name`: the row's own name, when `label` adds what a picker says of it (a unit's civilization and pack, a wonder's era, an ability's civilization). */
  options: { value: string; label: string; name?: string }[];
}

/**
 * Picker groups for "any column of a table" — the advanced override list used by
 * both the component editors and the Base-Game Tweak editor. Every editable
 * column (identity columns and the caller's already-managed columns removed) is
 * shown with a readable, localised label instead of the raw PascalCase name, and
 * a long list is split into alphabetical sub-groups so it is navigable rather
 * than one endless scroll.
 */
export function columnOptionGroups(table: string, exclude: Set<string> = new Set()): OptionGroup[] {
  const hidden = new Set<string>(['ID', 'Type', ...exclude]);
  const cols = (DB_TABLE_COLUMNS[table] ?? []).filter((c) => !hidden.has(c));
  const options = cols.map((c) => ({ value: c, label: humanizeColumn(c) })).sort((a, b) => a.label.localeCompare(b.label));
  if (options.length === 0) return [];
  if (options.length <= 24) return [{ label: 'Settings', options }];
  const byLetter = new Map<string, { value: string; label: string }[]>();
  for (const o of options) {
    const letter = (o.label[0] ?? '#').toUpperCase();
    (byLetter.get(letter) ?? byLetter.set(letter, []).get(letter)!).push(o);
  }
  return [...byLetter.entries()].map(([letter, opts]) => ({ label: letter, options: opts }));
}

/**
 * Clone-source picker groups for units: regular units by era (units with no
 * prerequisite tech first), then Great People and spaceship parts last.
 */
export function unitOptionGroups(): OptionGroup[] {
  const regular = DB_UNITS.filter((u) => !u.greatPerson && !u.spaceshipPart);
  const special = DB_UNITS.filter((u) => u.greatPerson || u.spaceshipPart);
  const toOption = (u: Civ5DbUnit) => ({ value: u.type, label: describeUnit(u), name: u.label });
  const groups: OptionGroup[] = [
    { label: 'Available from the start', options: regular.filter((u) => u.era === null).map(toOption) },
    ...ERAS.map((era) => ({
      label: `${era.label} era`,
      options: regular.filter((u) => u.era === era.type).map(toOption),
    })),
    { label: 'Great People and spaceship parts', options: special.map(toOption) },
  ];
  return groups.filter((g) => g.options.length > 0);
}

/**
 * Clone-source picker groups for buildings: regular buildings by era, then
 * national and world wonders.
 */
export function buildingOptionGroups(): OptionGroup[] {
  const toOption = (b: Civ5DbBuilding) => ({ value: b.type, label: describeBuilding(b), name: b.label });
  const eraLabel = (b: Civ5DbBuilding) => (b.era ? ` (${ERA_LABEL.get(b.era) ?? b.era})` : '');
  const regular = DB_BUILDINGS.filter((b) => b.kind === 'building');
  const groups: OptionGroup[] = [
    { label: 'Available from the start', options: regular.filter((b) => b.era === null).map(toOption) },
    ...ERAS.map((era) => ({
      label: `${era.label} era`,
      options: regular.filter((b) => b.era === era.type).map(toOption),
    })),
    {
      label: 'National wonders',
      options: DB_BUILDINGS.filter((b) => b.kind === 'nationalWonder').map((b) => ({ value: b.type, label: describeBuilding(b) + eraLabel(b), name: b.label })),
    },
    {
      label: 'World wonders',
      options: DB_BUILDINGS.filter((b) => b.kind === 'worldWonder').map((b) => ({ value: b.type, label: describeBuilding(b) + eraLabel(b), name: b.label })),
    },
  ];
  return groups.filter((g) => g.options.length > 0);
}

/**
 * Prerequisite-building picker groups: regular buildings only (by era), with no
 * Wonders. A building prerequisite (Building_ClassesNeededInCity) requires that
 * building's *class* in the city, and a Wonder stands in one city only (one
 * per world, or one per empire for a national wonder), so only that one city
 * could ever build it. No base building has a Wonder prerequisite.
 */
export function buildingPrereqOptionGroups(): OptionGroup[] {
  const toOption = (b: Civ5DbBuilding) => ({ value: b.type, label: describeBuilding(b), name: b.label });
  const regular = DB_BUILDINGS.filter((b) => b.kind === 'building');
  return [
    { label: 'Available from the start', options: regular.filter((b) => b.era === null).map(toOption) },
    ...ERAS.map((era) => ({
      label: `${era.label} era`,
      options: regular.filter((b) => b.era === era.type).map(toOption),
    })),
  ].filter((g) => g.options.length > 0);
}

const RESOURCE_KIND_LABELS: { kind: string; label: string }[] = [
  { kind: 'bonus', label: 'Bonus resources' },
  { kind: 'luxury', label: 'Luxury resources' },
  { kind: 'strategic', label: 'Strategic resources' },
  { kind: 'artifacts', label: 'Artifacts' },
];

/** Resource picker groups (by kind): a building's worked-resource yields, and the resource a change is to. */
export function resourceOptionGroups(): OptionGroup[] {
  return RESOURCE_KIND_LABELS.map(({ kind, label }) => ({
    label,
    options: DB_RESOURCES.filter((r) => r.kind === kind).map((r) => ({ value: r.type, label: r.label })),
  })).filter((g) => g.options.length > 0);
}

/** Terrain picker groups for the Building editor's worked-terrain yields. */
export function terrainOptionGroups(): OptionGroup[] {
  return [{ label: 'Terrain', options: TERRAIN_TYPES.map((t) => ({ value: t.type, label: t.label })) }];
}

/** Specialist picker groups for building specialist slots and per-specialist yields. */
export function specialistOptionGroups(): OptionGroup[] {
  return [{ label: 'Specialists', options: SPECIALIST_TYPES.map((s) => ({ value: s.type, label: s.label })) }];
}

/** The Archaeological Dig, for the one list that builds over it (Improvement_ValidImprovements, as the Landmark does). */
export const DIG_OPTION_GROUP: OptionGroup = {
  label: 'Left by history',
  options: DB_IMPROVEMENTS.filter((i) => i.type === 'IMPROVEMENT_ARCHAEOLOGICAL_DIG').map((i) => ({ value: i.type, label: i.label })),
};

/**
 * Improvement picker groups for the civ unique ability's per-improvement yields
 * (Trait_ImprovementYieldChanges). Improvements no city works (see
 * NOT_WORKED_IMPROVEMENTS) are dropped.
 */
export function improvementOptionGroups(): OptionGroup[] {
  return [
    {
      label: 'Improvements',
      options: REAL_IMPROVEMENTS.map((i) => ({ value: i.type, label: i.label })),
    },
  ];
}

/**
 * Feature picker groups for the civ unique ability's per-unimproved-feature
 * yields (Trait_UnimprovedFeatureYieldChanges): the everyday terrain features
 * first (Forest/Jungle/Oasis/Atoll/…, e.g. an ability granting faith from
 * unimproved Forest), the one-of-a-kind Natural Wonders grouped separately.
 */
export function featureOptionGroups(): OptionGroup[] {
  return [
    { label: 'Terrain features', options: DB_FEATURES.filter((f) => !f.naturalWonder).map((f) => ({ value: f.type, label: f.label })) },
    { label: 'Natural wonders', options: DB_FEATURES.filter((f) => f.naturalWonder).map((f) => ({ value: f.type, label: f.label })) },
  ].filter((g) => g.options.length > 0);
}

/** Start-bias region picker groups (Civilization_Start_Region_Priority / _Avoid). */
export function regionOptionGroups(): OptionGroup[] {
  return [{ label: 'Regions', options: REGION_TYPES.map((r) => ({ value: r.type, label: r.label })) }];
}

/** Foundable-religion options for the civ's AI religion preference (Civilization_Religions). */
export const RELIGION_OPTIONS: { value: string; label: string }[] = DB_RELIGIONS.map((r) => ({ value: r.type, label: r.label }));

/** Clone-source picker for a custom improvement (it borrows the chosen one's art and column defaults). */
export function improvementCloneOptionGroups(): OptionGroup[] {
  return [{ label: 'Improvements', options: REAL_IMPROVEMENTS.map((i) => ({ value: i.type, label: i.label })) }];
}

/** Resource-class options for a custom resource (Resources.ResourceClassType): "Bonus: extra yields only (Wheat)". */
export const RESOURCE_CLASS_OPTIONS: { value: string; label: string }[] = RESOURCE_CLASSES.map((r) => ({ value: r.type, label: `${r.label}: ${r.hint}` }));

/**
 * The game's policies by branch, then the branch openers and finishers: the policy picker's groups and a policy
 * change's row picker (tweaks.ts). Here, not in tweaks.ts, so the table fields' choices.ts imports nothing that imports the table
 * fields: tweaks.ts reads the one word source, and a cycle through it would leave a picker of a
 * table file without its choices when that file loads first.
 */
export function policyOptionGroups(): OptionGroup[] {
  const groups: OptionGroup[] = DB_POLICY_BRANCHES.map((b) => ({
    label: `${b.label} branch`,
    options: DB_POLICIES.filter((p) => p.branch === b.type).map((p) => ({ value: p.type, label: p.label })),
  }));
  groups.push({
    label: 'Branch openers and finishers',
    options: DB_POLICIES.filter((p) => p.branch === null).map((p) => ({ value: p.type, label: p.label })),
  });
  return groups.filter((g) => g.options.length > 0);
}

/** A class's game items that are not one civilization's own (its default ones), by the class column of their table. */
function defaultsOfClass<T extends { type: string; uniqueToCiv: string | null }>(items: readonly T[], table: string, column: string, cls: string): T[] {
  const rows = BASE_MAIN[table];
  return items.filter((i) => !i.uniqueToCiv && (rows?.rows[i.type]?.[column] ?? rows?.usual[column]) === cls);
}

/**
 * The DLC or expansion a game Type a list names ships with: a unit or building by its own, a unit or building
 * class by its default items (each of them needs it). Undefined for one the base game has, or this mod's own.
 * Validation warns about it as about a base to copy (validate/childRows.ts).
 */
export function typePackage(refTable: string | undefined, type: string): { label: string; pkg: string } | undefined {
  const of = (item: { label: string; requiresPackage: string | null } | undefined) => (item?.requiresPackage ? { label: item.label, pkg: item.requiresPackage } : undefined);
  const ofClass = (items: { label: string; requiresPackage: string | null }[]) => {
    const pkg = items[0]?.requiresPackage;
    return pkg && items.every((i) => i.requiresPackage === pkg) ? { label: items[0]!.label, pkg } : undefined;
  };
  switch (refTable) {
    case 'Units':
      return of(UNIT_BY_TYPE.get(type));
    case 'Buildings':
      return of(BUILDING_BY_TYPE.get(type));
    case 'UnitClasses':
      return ofClass(defaultsOfClass(DB_UNITS, 'Units', 'Class', type));
    case 'BuildingClasses':
      return ofClass(defaultsOfClass(DB_BUILDINGS, 'Buildings', 'BuildingClass', type));
    default: {
      // Any other game Type (an improvement, a build, a promotion, a religion, a Great Work, a technology, …): the
      // packages that define it, read from the game's own files (DB_TYPE_PACKAGES); a build too by what it makes.
      const build = DB_BUILDS.find((b) => b.type === type);
      const pkg = DB_TYPE_PACKAGES[type] ?? (build?.improvement ? DB_TYPE_PACKAGES[build.improvement] : undefined);
      return pkg ? { label: gameTypeLabel(type), pkg } : undefined;
    }
  }
}

/**
 * Where a game Type's name comes from when the catalogues have none (a city-state's kind, a ruin's reward): the words
 * its picker shows. The pickers' files add theirs as they load (this file cannot import them: they import it).
 */
const PICKER_LABELS: (() => Iterable<{ value: string; label: string }>)[] = [];
export function addPickerLabels(labels: () => Iterable<{ value: string; label: string }>): void {
  PICKER_LABELS.push(labels);
  TYPE_LABELS = undefined;
}
let TYPE_LABELS: Map<string, string> | undefined;
function typeLabels(): Map<string, string> {
  if (TYPE_LABELS) return TYPE_LABELS;
  const out = new Map(
    [
      ...Object.values(DB_FIXED_ROWS), DB_UNITS, DB_BUILDINGS, DB_IMPROVEMENTS, DB_PROMOTIONS, DB_RELIGIONS, DB_BELIEFS, DB_POLICIES, DB_POLICY_BRANCHES, DB_RESOURCES,
      DB_CIVILIZATIONS, DB_GREAT_WORKS, DB_BUILDS, TECHNOLOGIES, ERAS, DB_FEATURES, DB_FLAVORS, DB_TRAITS, DB_HANDICAPS, DB_GAME_SPEEDS, DB_UNIT_CLASSES, DB_BUILDING_CLASSES,
      DB_UNIT_COMBATS, DB_UNIT_AIS, DB_PROJECTS, DB_VICTORIES, DB_RESOLUTIONS, DB_LEAGUE_SESSIONS, DB_LEAGUE_NAMES, DB_LEAGUE_PROJECTS, DB_LEAGUE_REWARDS, DB_CITY_STATES,
      DB_PROCESSES, DB_ROUTES, SPECIALIST_TYPES, YIELD_TYPES, TERRAIN_TYPES, REGION_TYPES, GREAT_WORK_SLOT_TYPES, MAJOR_CIV_APPROACHES, MINOR_CIV_APPROACHES,
    ].flatMap((rows) => (rows as readonly { type: string; label: string }[]).map((r) => [r.type, r.label] as [string, string]))
  );
  for (const labels of PICKER_LABELS) for (const { value, label } of labels()) if (!out.has(value)) out.set(value, label);
  return (TYPE_LABELS = out);
}
/** Whether the app has a name for a game Type; without one {@link gameTypeLabel} can only give its code's words. */
export const hasTypeLabel = (type: string): boolean => typeLabels().has(type);
/** A game Type's name for a sentence about it ("Haka War Dance"), from the catalogues, else its picker; else its words. */
export function gameTypeLabel(type: string): string {
  const words = type.replace(/^[A-Z]+_/, '').toLowerCase().replace(/_/g, ' ');
  return typeLabels().get(type) ?? words.charAt(0).toUpperCase() + words.slice(1);
}
