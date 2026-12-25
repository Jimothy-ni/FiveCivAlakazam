/**
 * A list's yield column when only some yields do anything in it: the picker offers those, and a row of another (typed
 * into the file, or made before the list was limited) is kept and written, with a warning that says why it does nothing.
 *
 * What the game does with each yield of every list is in tests/ignored-yields.test.ts, with where its code says so.
 */

import { YIELDS } from '../tableFields/choices';

/**
 * The yields a city's yield rate holds (CvCity.cpp getYieldRateTimes100). A city's culture and faith are added up
 * apart, from their own sources (CvCity.cpp GetBaseJONSCulturePerTurn, GetFaithPerTurn), and no percentage, specialist
 * or per-citizen amount kept in the yield rate is among them.
 */
export const CITY_RATE_YIELDS: readonly string[] = ['YIELD_FOOD', 'YIELD_PRODUCTION', 'YIELD_GOLD', 'YIELD_SCIENCE'];

/** Why culture and faith do nothing in a list that only changes the yield rate; `culture` names the box that does it for culture. */
export function cityRateWhy(culture?: string): string {
  return `the game ignores culture and faith in this list; only food, production, gold and science work here.${culture ? ` For culture, use “${culture}”.` : ''}`;
}

/** The yields a kill pays: food and production belong to a city, so the game leaves them out (CvPlayer.cpp DoYieldBonusFromKill). */
export const KILL_YIELDS: readonly string[] = ['YIELD_GOLD', 'YIELD_CULTURE', 'YIELD_FAITH', 'YIELD_SCIENCE'];
export const KILL_YIELDS_WHY = 'a kill never gives food or production, as those belong to a city; only gold, culture, faith and science work here.';

export const allYieldsBut = (...types: string[]): string[] => (YIELDS.options ?? []).map((o) => o.value).filter((y) => !types.includes(y));

export function someYields(types: readonly string[], why: string) {
  return {
    column: 'YieldType',
    label: 'Yield',
    kind: 'ref' as const,
    ref: { options: (YIELDS.options ?? []).filter((o) => types.includes(o.value)) },
    limit: { of: YIELDS, why },
  };
}
