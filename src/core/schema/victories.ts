/**
 * Victories and victory points in words: what the editor's intros say, what "What this mod
 * does" says a victory or an award does, and the facts the rules read. One source for the editor, the preview and the
 * checks. What the game does with each part is read in its code (docs/reference/game-code/ruins-victories-congress.md,
 * Parts E-G and "Read again: victories and the World Congress"); none of it has been tried in a game yet (game tests
 * G270-G279). Browser-safe, no React.
 */

import { plural } from '../format';
import { NO_CONDITION_WORDS, VICTORY_CONDITION_COLUMNS } from './tableFields/victories';
import { isYes as on } from '../yes';
import { num } from '../cells';

export { NO_CONDITION_WORDS };

/** The new victory editor's opening words. */
export const VICTORY_INTRO =
  'A new way to win. Players switch it on or off at game setup, with the game’s own victories. Not tried in a game yet.\nEvery condition it has must be met together, and the game checks each team every turn once 10 turns have passed. The Victory Progress screen and the computer players know only the game’s five victories, so a new one is not shown there and computer players do not aim at it; when it is won, the end screen should show the Time victory’s picture and sound. It starts as the victory you pick under Based on.';

/** The new victory-points award editor's opening words. */
export const VICTORY_AWARD_INTRO =
  'Victory points a team earns once. They count only with a victory “Won by victory points” and a technology that ends the game.\nA team earns them the first time one of its players has a number of cities, or one city of a certain size, and is told with a message. When someone researches such a technology (its “Researching it ends the game”), the team with the most points wins that victory. The game itself has no award, no game-ending technology and no such victory.';



/** The conditions a victory ends with, in words ("Taking every original capital"), from its row's values. */
export function victoryConditionWords(value: (column: string) => unknown): string[] {
  const out: string[] = [];
  if (on(value('Conquest'))) out.push('no other team left with a city (or every original capital in its hands)');
  if (on(value('DiploVote'))) out.push('one of its players elected World Leader by the United Nations');
  if (on(value('Influential'))) out.push('influential culture over every other civilization');
  if (on(value('EndScore'))) out.push('the best score on the last turn');
  if (on(value('TargetScore'))) out.push('the most victory points when a game-ending technology is researched');
  if (on(value('FindAllNaturalWonders'))) out.push('every natural wonder found');
  if (num(value('PopulationPercentLead')) > 0) out.push(`a share of the world’s population at least ${plural(num(value('PopulationPercentLead')), 'point', 'points')} above the next team’s`);
  if (num(value('LandPercent')) > 0) {
    const min = num(value('MinLandPercent'));
    out.push(`${num(value('LandPercent'))}% of the land, less 2 points for each team in the game${min > 0 ? ` (at least ${min}%)` : ''}`);
  }
  return out;
}

/** Whether a victory has at least one condition: a column above, or a count in one of its two lists. */
export function hasCondition(value: (column: string) => unknown, buildingCounts: number, projectCounts: number): boolean {
  return VICTORY_CONDITION_COLUMNS.some((c) => (c === 'PopulationPercentLead' || c === 'LandPercent' ? num(value(c)) > 0 : on(value(c)))) || buildingCounts > 0 || projectCounts > 0;
}

/** What an award does, said plainly ("A team gets 5 victory points the first time one of its players has 10 cities."). */
export function victoryAwardWords(points: number, cities: number, size: number): string[] {
  const ways = [...(cities > 0 ? [`has ${plural(cities, 'city', 'cities')}`] : []), ...(size > 0 ? [`has a city of size ${size}`] : [])];
  if (ways.length === 0) return ['It is never given: it needs a number of cities or a city size above 0.'];
  return [
    `A team gets ${plural(points, 'victory point', 'victory points')} the first time one of its players ${ways.join(' or ')}; the team is told. The game pays them for each of the team’s players and cities that qualify then${ways.length > 1 ? ', and for both ways at once' : ''}.`,
    'Victory points count only when a technology that ends the game is researched and a victory is “Won by victory points”.',
  ];
}
