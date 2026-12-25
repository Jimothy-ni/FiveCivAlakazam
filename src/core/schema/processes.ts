/**
 * A city focus (Processes) in words: what the editor's
 * intro says and what "What this mod does" says a new one does, from the rows it
 * ends with. One source for the editor and the preview. What the game does with
 * each part is read in its code (docs/reference/game-code/religions-great-works-routes.md,
 * Part 9; not tried in a game: game test G146).
 * Browser-safe, no React.
 */

import type { ChildRow } from '../types';
import { andList } from '../format';
import { YIELD_TYPES } from './civ5data';
import { PROCESS_YIELDS } from './childTables/processes';

/** The new city focus editor's opening words. */
export const PROCESS_INTRO =
  'A new city focus, like Wealth or Research: a city works on it instead of building.\nIt turns a share of the city’s production into gold, science or food every turn. A city can choose it in its production list, under “Other”, once its technology is known. It starts as the city focus you pick under Based on.';

const yieldName = (t: unknown) => YIELD_TYPES.find((y) => y.type === t)?.label ?? String(t);

/**
 * What a city focus does with a city's production, as it ends: "While a city works on it, the city builds nothing and
 * turns 30% of its production into gold and 10% into food." Only the three yields that arrive count. `said` writes the
 * yields' names: small letters on 5CAM's screens, a capital in the mod (../modTexts.ts), as the game has them.
 */
export function processSentence(yields: readonly ChildRow[], said: (name: string) => string): string {
  const production = said('Production');
  const arriving = yields.filter((r) => (PROCESS_YIELDS as readonly string[]).includes(String(r.YieldType)));
  const shares = arriving.filter((r) => Number(r.Yield ?? 0) > 0).map((r) => `${Number(r.Yield)}% into ${said(yieldName(r.YieldType))}`);
  // A negative share takes the yield away (CvCity::getYieldRateTimes100 adds production × the share, whatever its sign).
  const losses = arriving.filter((r) => Number(r.Yield ?? 0) < 0).map((r) => `${said(yieldName(r.YieldType))} equal to ${-Number(r.Yield)}%`);
  // "30% of its production into Gold and 10% into Food".
  const joined = andList(shares.map((s, i) => (i === 0 ? s.replace(' into ', ` of its ${production} into `) : s)));
  const lost = losses.length > 0 ? `${joined ? ', and loses' : ' loses'} ${andList(losses)} of its ${production}` : '';
  return joined
    ? `While a city works on it, the city builds nothing and turns ${joined}${lost}.`
    : losses.length > 0
      ? `While a city works on it, the city builds nothing and${lost}.`
      : `It turns ${production} into nothing yet: a city working on it would build nothing and gain nothing.`;
}

/** The same for 5CAM's own screens, and whether computer players choose it. */
export function processDoesWords(yields: readonly ChildRow[], flavours: readonly ChildRow[]): string[] {
  const does = processSentence(yields, (name) => name.toLowerCase());
  const wanted = flavours.some((r) => Number(r.Flavor ?? 0) > 0);
  return [does, wanted ? 'Computer players choose it for their cities as their goals lead them.' : 'Computer players never choose it: nothing above 0 is set under “How much computer players want it”.'];
}
