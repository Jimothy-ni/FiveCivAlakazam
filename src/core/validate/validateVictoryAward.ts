/**
 * Victory-points award validation (SmallAwards). An award has no change area (the game has
 * none), so its rules stay here rather than in ./itemRules.ts, which holds the rules of both modes (ONE_MODE_RULES says
 * so). What earns it: CvTeam::DoTestSmallAwards (CvTeam.cpp 4839-4958).
 */

import type { VictoryAwardComponent } from '../types';
import { componentChecks, type V } from './shared';
import { victoryAwardWords } from '../schema/victories';
import { num } from '../cells';

export function validateVictoryAward(v: V, c: VictoryAwardComponent): void {
  const { err, warn, checkColumns } = componentChecks(v, c);
  checkColumns(c.columns, 'SmallAwards', true);
  if (num(c.columns.NumCities) <= 0 && num(c.columns.CityPopulation) <= 0) err(victoryAwardWords(1, 0, 0)[0]!.replace(/^It is/, 'it is'), 'NumCities');
  if (num(c.columns.NumVictoryPoints) <= 0) warn('it gives no victory points, only the message.', 'NumVictoryPoints');
  // CvTeam::DoTestSmallAwards (CvTeam.cpp 4868-4920): both ways are paid in the same check.
  if (num(c.columns.NumCities) > 0 && num(c.columns.CityPopulation) > 0)
    warn('it has both a number of cities and a city size: a team that meets both at once gets its points twice (the game pays each way in the same check). Keep one, or make two awards.', 'CityPopulation');
}
