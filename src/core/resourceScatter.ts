/**
 * A new resource scattered over the map as a new game starts (`ext.scatterPerCivilization`): the one way onto every map,
 * since the random map scripts place only the game's own resources, by name, and no table changes that
 * (docs/reference/game-code/resource-placement.md). Written as a small script (generate/resourceScatter.ts).
 */

import type { ModComponent, ModProject } from './types';
import { isNew } from './types';

/** The key of its box, and the path its value is stored at. */
export const SCATTER_FIELD = 'ext.scatterPerCivilization';

/**
 * Tiles for each civilization. One is about what the game gives a single luxury: AssignStartingPlots.lua
 * GetRegionLuxuryTargetNumbers (BNW 8482-8508) puts 6 of a region's luxury on a Standard map with 8 civilizations, 7 on a
 * Large one with 10, 8 on a Huge one with 12.
 */
export const SCATTER_LIMITS = { min: 1, max: 10, start: 1 } as const;

/** How many tiles for each civilization a new resource asks for; undefined when it is off or its number is not one the script takes. */
export function scatterOf(c: ModComponent | undefined): number | undefined {
  if (!c || !isNew(c, 'resource')) return undefined;
  const n: unknown = c.ext.scatterPerCivilization;
  return typeof n === 'number' && Number.isInteger(n) && n >= SCATTER_LIMITS.min && n <= SCATTER_LIMITS.max ? n : undefined;
}

export const hasScatter = (project: ModProject): boolean => project.components.some((c) => scatterOf(c) !== undefined);
