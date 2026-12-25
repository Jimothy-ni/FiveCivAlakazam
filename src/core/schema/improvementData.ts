/**
 * Improvement facts the improvement generator, validator and editor share.
 * Browser-safe, no React. Every value here is read from the all-DLC export in
 * docs/reference/civ5db and checked against it by
 * tests/improvements-resources-core.test.ts.
 *
 * - What a base improvement is built on and gives (its Improvement_ValidTerrains,
 *   _ValidFeatures, _Yields and Improvement_ResourceTypes rows), for the
 *   editor's "Use <base>'s terrains, features, resources and yields". The
 *   improvement clone copies none of these tables; the base-data generator
 *   carries them in baseRows.generated.ts all the same.
 * - How it is built: the units whose base builds are written the instant way
 *   (Builds.csv: `Time` empty, `Kill` 1) and the rule that picks a build style.
 * - "Whose land": the four ownership columns as one choice.
 */

import { componentTypeName } from '../ids';
import type { ImprovementBuildStyle, ImprovementComponent, ModProject, UnitComponent, YieldKey } from '../types';
import { baseChildRows } from './baseRows';
import { BASE_CHILD } from './baseRows.generated';
import { DB_UNITS, DB_UNIT_WORK_RATES } from './civ5db.generated';
import { WATER_TERRAINS } from './civ5data';
import { isNew, isTweak } from '../types';
import { isYes } from '../yes';

/** The hills "terrain" two base improvements list (Mine, Terrace Farm); here it is "Also on hills". */
export const HILL_TERRAIN = 'TERRAIN_HILL';

/** What "Use <base>'s terrains, features, resources and yields" fills in. */
interface ImprovementPrefill {
  terrains: string[];
  /** The base lists the hills terrain: "Also on hills" (both base rows that do also set HillsMakesValid). */
  onHills: boolean;
  features: string[];
  /** The resources the base connects (its Improvement_ResourceTypes rows, from the resources' side). */
  resources: string[];
  yields: Partial<Record<YieldKey, number>>;
}

/** The lists of a base improvement, or undefined for one that is not a base row. */
export function improvementPrefill(type: string | null | undefined): ImprovementPrefill | undefined {
  if (!type || !/^IMPROVEMENT_/.test(type)) return undefined;
  const column = (table: string, col: string) => baseChildRows(table, type).map((r) => String(r[col]));
  // Improvement_ResourceTypes is copied with a resource, so the base data holds it by resource.
  const resources = Object.keys(BASE_CHILD.Improvement_ResourceTypes?.rows ?? {}).filter((res) =>
    baseChildRows('Improvement_ResourceTypes', res).some((r) => r.ImprovementType === type)
  );
  const terrains = column('Improvement_ValidTerrains', 'TerrainType');
  const yields: Partial<Record<YieldKey, number>> = {};
  for (const r of baseChildRows('Improvement_Yields', type)) yields[r.YieldType as YieldKey] = Number(r.Yield);
  return {
    terrains: terrains.filter((t) => t !== HILL_TERRAIN),
    onHills: terrains.includes(HILL_TERRAIN),
    features: column('Improvement_ValidFeatures', 'FeatureType'),
    resources,
    yields,
  };
}

/* ------------------------------ How it is built ------------------------------ */

/**
 * Base units besides Great People whose every improvement build is written the
 * instant way (Unit_Builds + Builds.csv): the Work Boat. The Archaeologist is not
 * here: its Landmark is instant but its Archaeological Dig takes 6 turns.
 */
const OTHER_INSTANT_BUILDERS: ReadonlySet<string> = new Set(['UNIT_WORKBOAT']);
/** Base Great People (Units.Special = SPECIALUNIT_PEOPLE). */
const GREAT_PEOPLE: ReadonlySet<string> = new Set(DB_UNITS.filter((u) => u.greatPerson).map((u) => u.type));

/** This mod's units a builder is and is based on, itself first, and the game's unit they end at. (Read by hand: item views load this file.) */
function unitChain(unitType: string, project?: ModProject, prefix?: string): { own: UnitComponent[]; base: string } {
  const own: UnitComponent[] = [];
  let base = unitType;
  for (;;) {
    const next = project?.components.find((c): c is UnitComponent => isNew(c, 'unit') && componentTypeName('unit', c, prefix) === base);
    if (!next || own.includes(next)) return { own, base };
    own.push(next);
    base = next.row.new;
  }
}

/** The game's unit a builder is, or is based on. */
const baseUnitOf = (unitType: string, project?: ModProject, prefix?: string): string => unitChain(unitType, project, prefix).base;

/** A unit's work a turn as this mod leaves it: its own, else its base's, after this mod's changes to the game's unit. */
function workRate(unitType: string, project?: ModProject, prefix?: string): number | undefined {
  const { own, base } = unitChain(unitType, project, prefix);
  const changes = (project?.components ?? []).filter((c) => isTweak(c) && c.area === 'unit' && c.row.existing === base).reverse();
  const set = [...own, ...changes].map((c) => c.columns.WorkRate).find((v) => v !== undefined && v !== '');
  return set === undefined ? DB_UNIT_WORK_RATES[base] : Number(set ?? 0);
}

/** A Worker's work a turn (Units.WorkRate): every build time is counted in it. */
const WORKER_RATE = 100;

/**
 * The builders among `units` that work slower than a Worker (a Great Person
 * adds 1 a turn, a Worker 100), as this mod leaves them. Build times are work,
 * so a timed build takes them far longer.
 */
export function slowBuilders(units: readonly string[], project?: ModProject, prefix?: string): string[] {
  return units.filter((u) => {
    const rate = workRate(u, project, prefix);
    return rate !== undefined && rate < WORKER_RATE;
  });
}

/** Whether a builder is a Great Person (or this mod's unit based on one). */
export function isGreatPersonBuilder(unitType: string, project?: ModProject, prefix?: string): boolean {
  return GREAT_PEOPLE.has(baseUnitOf(unitType, project, prefix));
}

/** Whether a builder's own base builds are all written the instant way: a Great Person or the Work Boat. */
export function isInstantBuilder(unitType: string, project?: ModProject, prefix?: string): boolean {
  const base = baseUnitOf(unitType, project, prefix);
  return GREAT_PEOPLE.has(base) || OTHER_INSTANT_BUILDERS.has(base);
}

/**
 * The names a new improvement lists in one of its lists (its terrains, its features): the rows it adds, since an
 * improvement copies no list of its base.
 */
export function improvementList(imp: Pick<ImprovementComponent, 'lists'>, table: 'Improvement_ValidTerrains' | 'Improvement_ValidFeatures'): string[] {
  const column = table === 'Improvement_ValidTerrains' ? 'TerrainType' : 'FeatureType';
  return (imp.lists?.[table]?.added ?? []).map((r) => String(r[column] ?? '')).filter(Boolean);
}

/** Whether the improvement goes on the sea (a Coast or Ocean terrain): its build is a water build. */
export function isWaterImprovement(imp: Pick<ImprovementComponent, 'lists'>): boolean {
  return improvementList(imp, 'Improvement_ValidTerrains').some((t) => WATER_TERRAINS.has(t));
}

/**
 * The build style the generator writes: a sea improvement is always 'instant'
 * (as Fishing Boats); otherwise the chosen style, or, when none is chosen,
 * 'instant' when every builder builds that way (Great People, Work Boat) and
 * 'worker' otherwise.
 */
export function improvementBuildStyle(imp: Pick<ImprovementComponent, 'lists' | 'ext'>, project?: ModProject, prefix?: string): ImprovementBuildStyle {
  if (isWaterImprovement(imp)) return 'instant';
  if (imp.ext.buildStyle === 'worker' || imp.ext.buildStyle === 'instant') return imp.ext.buildStyle;
  return autoBuildStyle(imp.ext.builderUnits ?? [], project, prefix);
}

/** The style chosen when none is set: instant when there are builders and every one builds that way. */
export function autoBuildStyle(builders: readonly string[], project?: ModProject, prefix?: string): ImprovementBuildStyle {
  const list = builders.filter(Boolean);
  return list.length > 0 && list.every((u) => isInstantBuilder(u, project, prefix)) ? 'instant' : 'worker';
}

/* ------------------------------ Whose land ------------------------------ */

/** The four ownership columns "Whose land" sets (at most one is Yes in every base row). */
export const WHOSE_LAND_COLUMNS = ['InAdjacentFriendly', 'OutsideBorders', 'OnlyCityStateTerritory', 'IgnoreOwnership'] as const;

export type WhoseLand = 'own' | (typeof WHOSE_LAND_COLUMNS)[number];

/** The choices of "Whose land", each with the base improvement that has it (Improvements.csv). */
export const WHOSE_LAND_OPTIONS: { value: WhoseLand; label: string; hint: string }[] = [
  { value: 'own', label: 'Your land only', hint: 'Inside your borders, as most improvements.' },
  { value: 'InAdjacentFriendly', label: 'Your land or next to it', hint: 'Also on a tile next to your borders, as the Citadel.' },
  { value: 'OutsideBorders', label: 'Your land or land nobody owns', hint: 'Never in another player’s or a city-state’s land, as the Fort.' },
  { value: 'OnlyCityStateTerritory', label: 'Only city-state land', hint: 'Only inside a city-state’s borders, as the Feitoria.' },
  { value: 'IgnoreOwnership', label: "Anyone’s land, ignoring owner", hint: 'As the Landmark and the Archaeological Dig.' },
];

/**
 * The "Whose land" a set of column values gives: the one ownership column that
 * is Yes, 'own' when none is, undefined when two or more are (validation warns).
 */
export function whoseLandOf(values: (column: string) => unknown): WhoseLand | undefined {
  const on = WHOSE_LAND_COLUMNS.filter((c) => isYes(values(c)));
  if (on.length > 1) return undefined;
  return on[0] ?? 'own';
}

/** The four columns for one "Whose land" choice (the chosen one 1, the others 0). */
export function whoseLandColumns(choice: WhoseLand): Record<(typeof WHOSE_LAND_COLUMNS)[number], number> {
  return Object.fromEntries(WHOSE_LAND_COLUMNS.map((c) => [c, c === choice ? 1 : 0])) as Record<(typeof WHOSE_LAND_COLUMNS)[number], number>;
}
