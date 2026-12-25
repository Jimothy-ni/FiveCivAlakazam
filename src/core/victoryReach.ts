/**
 * Whether victory points can decide anything in a mod: they count only when a technology that
 * ends the game is researched and a victory is "Won by victory points" (CvGame::testVictory, CvGame.cpp 8834-8880;
 * docs/reference/game-code/ruins-victories-congress.md, Part F). The game has neither, so only this mod can give both. Read
 * by the rules (validate/victoryCongressRules.ts) and the preview (generate/victoryAward.ts); it reads item views, so it lives
 * beside them rather than in schema/ (as greatWorkReach.ts).
 */

import type { ModProject } from './types';
import { isNew, isTweak } from './types';
import { itemView, viewOfType } from './itemView';
import { BASE_MAIN } from './schema/baseRows.generated';
import { DB_VICTORIES } from './schema/civ5db.generated';
import { isYes as on } from './yes';


/** Whether the game, with this mod, has a victory "Won by victory points" (the game has none; a mod's own or changed one). */
export function hasPointsVictory(project: ModProject | undefined, prefix: string): boolean {
  const ctx = { project, prefix };
  const game = DB_VICTORIES.some((v) => on(viewOfType('Victories', v.type, ctx)?.get('TargetScore')));
  return game || (project?.components ?? []).some((c) => isNew(c, 'victory') && on(itemView(c, ctx).get('TargetScore')));
}

/** Whether some technology, the game's or this mod's, ends the game (the game has none). */
export function hasEndingTech(project: ModProject | undefined): boolean {
  return (
    (project?.components ?? []).some((c) => (isNew(c, 'technology') || (isTweak(c) && c.area === 'technology')) && on(c.columns.EndsGame)) ||
    Object.values(BASE_MAIN.Technologies?.rows ?? {}).some((r) => on(r.EndsGame))
  );
}

/** Whether victory points decide anything in this mod: both of the above. */
export const pointsCount = (project: ModProject | undefined, prefix: string) => hasPointsVictory(project, prefix) && hasEndingTech(project);
