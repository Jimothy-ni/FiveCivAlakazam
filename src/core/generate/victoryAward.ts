/**
 * Victory-points award generator (SmallAwards). The game has no award of its own, so a new one
 * is written fresh as XML GameData. Its name is the notification's heading; its two messages (one for a player alone,
 * one for a team) are written by the app, with the game's two numbers in them: what was reached and the points
 * (CvTeam::DoTestSmallAwards, CvTeam.cpp 4919-4950, fills {1} and {2}). Every claim:
 * docs/reference/game-code/ruins-victories-congress.md, Part F.
 */

import type { VictoryAwardComponent } from '../types';
import { componentTypeName, toFileFragment, txtKey } from '../ids';
import type { GameDataTable } from '../emit/xml';
import { renderGameDataXml } from '../emit/xml';
import { FIVE_CAM_STAMP, pushExplain, type Ctx, type GeneratedTextFile, writesToWords } from './shared';
import { victoryAwardWords } from '../schema/victories';
import { awardMessage } from '../modTexts';
import { pointsCount } from '../victoryReach';
import { num } from '../cells';

export function generateVictoryAward(ctx: Ctx, a: VictoryAwardComponent): GeneratedTextFile[] {
  const type = componentTypeName('victoryAward', a, ctx.prefix);
  const file = toFileFragment(a);
  const t = ctx.text;
  const points = num(a.columns.NumVictoryPoints);
  const cities = num(a.columns.NumCities);
  const size = num(a.columns.CityPopulation);
  const row: Record<string, string | number | boolean | null> = {
    Type: type,
    Description: t.add(txtKey(type), a.name),
    Notification: t.add(txtKey(type, 'NOTIFICATION'), awardMessage('Your empire', cities, size)),
    TeamNotification: t.add(txtKey(type, 'TEAM_NOTIFICATION'), awardMessage('Your team', cities, size)),
    NumVictoryPoints: points,
    NumCities: cities,
    CityPopulation: size,
  };
  pushExplain(ctx, {
    title: `Victory points award: ${a.name}`,
    details: [
      ...victoryAwardWords(points, cities, size),
      ...(pointsCount(ctx.project, ctx.prefix) ? [] : ['Its points do nothing yet: your mod needs both a technology that ends the game and a victory “Won by victory points”.']),
    ],
    technical: [`Name in the game: ${type}.`, `File: XML/VictoryAward_${file}.xml.`, writesToWords(['SmallAwards'])],
  });
  const tables: GameDataTable[] = [{ name: 'SmallAwards', rows: [row] }];
  return [{ path: `XML/VictoryAward_${file}.xml`, updateDatabase: true, content: renderGameDataXml(tables, `${FIVE_CAM_STAMP}\nVictory points award: ${a.name}`) }];
}
