/**
 * Columns of a game row the app writes from a change's boxes rather than a box of their own (generate/areaWrites.ts
 * writes them): an encyclopedia page placed before another also gets the page before that one as its `InsertAfter`
 * (docs/reference/game-code/encyclopedia-and-screens.md K10.4). The item view reads them here, so it says what the game gets.
 * Browser-safe.
 */

import type { ModProject, TweakTarget } from '../types';
import { isTweak } from '../types';
import { placedAfter } from './concepts';
import { DB_BUILDING_ART_PLACEMENT, DB_RESOURCE_ART_SETS } from './civ5db.generated';

/**
 * The engine art a building's model comes with (docs/reference/game-code/other-settings.md): where the city
 * places it (DisplayPosition above 0: placed as a wonder's model, CvCity.cpp 1026-1033) and its three art variations
 * (CvDllBuildingInfo.h 31, 35-37), as the game building whose model it is has them. A building given a model under "Looks
 * like (3D model)" gets these with it (generate/building.ts, generate/areaWrites.ts), so a Library-based building with
 * the Colosseum's model is placed as the Colosseum is.
 */
export const BUILDING_ART_COLUMNS = ['DisplayPosition', 'ArtInfoCulturalVariation', 'ArtInfoEraVariation', 'ArtInfoRandomVariation'] as const;

/** The values of {@link BUILDING_ART_COLUMNS} that come with a game building model (`ArtDefineTag`), or undefined for a tag no game building has. */
export function buildingArtPlacement(tag: unknown): Readonly<Record<(typeof BUILDING_ART_COLUMNS)[number], number>> | undefined {
  return typeof tag === 'string' && tag ? DB_BUILDING_ART_PLACEMENT[tag] : undefined;
}

/** A resource's three other map models (CvDllResourceInfo.h 35-38), from the game resource whose `ArtDefineTag` it is. */
export const RESOURCE_ART_COLUMNS = ['AltArtDefineTag', 'ArtDefineTagHeavy', 'AltArtDefineTagHeavy'] as const;

/** The models that come with a game resource model, an empty one as null (written NULL, as the game's rows hold it); undefined for a tag no game resource has. */
export function resourceArtSet(tag: unknown): Readonly<Record<(typeof RESOURCE_ART_COLUMNS)[number], string | null>> | undefined {
  const set = typeof tag === 'string' && tag ? DB_RESOURCE_ART_SETS[tag] : undefined;
  return set ? (Object.fromEntries(RESOURCE_ART_COLUMNS.map((c) => [c, set[c] || null])) as Record<(typeof RESOURCE_ART_COLUMNS)[number], string | null>) : undefined;
}

/** The value the app writes in `column` of the game row `type` of `area`, or undefined when it writes none there. */
export function derivedColumn(area: TweakTarget | string, type: string, column: string, ctx: { project?: ModProject | undefined; prefix: string }): { value: unknown } | undefined {
  if (area === 'building' && (BUILDING_ART_COLUMNS as readonly string[]).includes(column) && ctx.project) {
    // The last change of this mod giving the game building a model of the game's: its art comes with it.
    const last = ctx.project.components.filter((c) => isTweak(c) && c.area === 'building' && c.row.existing === type && buildingArtPlacement(c.columns.ArtDefineTag)).pop();
    const placement = last ? buildingArtPlacement(last.columns.ArtDefineTag) : undefined;
    return placement ? { value: placement[column as (typeof BUILDING_ART_COLUMNS)[number]] } : undefined;
  }
  if (area === 'resource' && (RESOURCE_ART_COLUMNS as readonly string[]).includes(column) && ctx.project) {
    const last = ctx.project.components.filter((c) => isTweak(c) && c.area === 'resource' && c.row.existing === type && resourceArtSet(c.columns.ArtDefineTag)).pop();
    const art = last ? resourceArtSet(last.columns.ArtDefineTag) : undefined;
    return art ? { value: art[column as (typeof RESOURCE_ART_COLUMNS)[number]] } : undefined;
  }
  if (area !== 'concept' || column !== 'InsertAfter' || !ctx.project) return undefined;
  // Only where a change of this mod places the page before another (as areaWrites decides).
  const placed = ctx.project.components.some((c) => isTweak(c) && c.area === 'concept' && c.row.existing === type && typeof c.columns.InsertBefore === 'string' && c.columns.InsertBefore);
  return placed ? { value: placedAfter(ctx.project, ctx.prefix, type) ?? null } : undefined;
}
