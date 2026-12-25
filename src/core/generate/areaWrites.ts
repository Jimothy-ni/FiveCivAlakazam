/**
 * What a change to the game's own row writes besides its boxes, by area: columns the app works out from them, and the
 * words "What this mod does" says about the result. An encyclopedia page placed before another also gets the page
 * before that one as its `InsertAfter`, or the game would not keep the place (docs/reference/game-code/encyclopedia-and-screens.md
 * K10.4), and the preview says where the page is listed. Browser-safe.
 */

import type { TweakComponent, TweakTarget } from '../types';
import type { SqlValue } from '../emit/ops';
import type { Ctx } from './shared';
import { conceptChangeWords, placedAfter } from '../schema/concepts';
import { BUILDING_ART_COLUMNS, buildingArtPlacement, RESOURCE_ART_COLUMNS, resourceArtSet } from '../schema/derivedColumns';

interface AreaWrites {
  /** Columns written with the change's own, worked out from them. */
  sets: Record<string, SqlValue>;
  /** Lines for "What this mod does". */
  words: string[];
}

const WRITES: Partial<Record<TweakTarget, (ctx: Ctx, tweak: TweakComponent) => AreaWrites>> = {
  // A game building given another game building's model takes where the city places it and its art variations
  // with it (CvDllBuildingInfo.h 31, 35-37; CvCity.cpp 1026-1033), as that building has them.
  building: (_ctx, tweak) => {
    const placement = buildingArtPlacement(tweak.columns.ArtDefineTag);
    if (!placement) return { sets: {}, words: [] };
    return { sets: Object.fromEntries(BUILDING_ART_COLUMNS.map((c) => [c, placement[c]])), words: ['the city places it where it places the game building whose model it uses'] };
  },
  // A game resource given another's map model takes its other three models with it (CvDllResourceInfo.h 35-38).
  resource: (_ctx, tweak) => {
    const art = resourceArtSet(tweak.columns.ArtDefineTag);
    if (!art) return { sets: {}, words: [] };
    return { sets: Object.fromEntries(RESOURCE_ART_COLUMNS.map((c) => [c, art[c] ?? { rawSql: 'NULL' }])), words: ['its other looks on the map also come from the game resource whose model it uses'] };
  },
  concept: (ctx, tweak) => {
    const before = tweak.columns.InsertBefore;
    const sets: Record<string, SqlValue> = {};
    // Only where this change sets a page to place it before (none keeps the game's own places).
    if (typeof before === 'string' && before) {
      const after = placedAfter(ctx.project, ctx.prefix, tweak.row.existing);
      sets.InsertAfter = after ?? { rawSql: 'NULL' };
    }
    return { sets, words: conceptChangeWords(ctx.project, ctx.prefix, tweak) };
  },
};

/** What a change of an area writes besides its boxes (nothing for most areas). */
export function areaWrites(ctx: Ctx, tweak: TweakComponent): AreaWrites {
  return WRITES[tweak.area]?.(ctx, tweak) ?? { sets: {}, words: [] };
}
