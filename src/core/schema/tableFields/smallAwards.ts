/**
 * The SmallAwards table's friendly fields: victory points a team gets once, the first time
 * one of its players has so many cities or a city of a size (CvTeam::DoTestSmallAwards, CvTeam.cpp 4839-4958, tested
 * at each team's turn and when a city is founded). Victory points count only when a technology that ends the game is
 * researched and a victory is "Won by victory points" (schema/victories.ts). The game has no award of its own.
 */

import { TAB_NAMES } from '../../vocabulary';
import type { TableFields } from './types';
import { n } from './build';

export const SMALL_AWARDS_FIELDS: TableFields = {
  // Its name (Description, the notification's heading) and its two messages are written by the app.
  featured: ['ID', 'Type', 'Description'],
  hidden: [
    { column: 'Civilopedia', reason: /* CivilopediaScreen.lua included */ 'A text the game keeps but never shows: awards have no Civilopedia page.' },
    {
      column: 'Notification',
      reason: /* CvTeam::DoTestSmallAwards, CvTeam.cpp 4919-4950 */ 'Written by 5CAM: the message a player alone gets, with the two numbers the game fills in, what was reached and the points.',
    },
    { column: 'TeamNotification', reason: /* CvTeam.cpp 4919-4950 */ 'Written by 5CAM: the message each player of a team of several gets, with the same two numbers.' },
  ],
  tabs: [{ id: 'basics', label: TAB_NAMES.basics }],
  groups: [
    {
      id: 'award',
      label: 'The award',
      tab: 'basics',
      fold: 'open',
      intro:
        'A team gets it the first time it meets one of the two below; the other team members are told too.\nIn that same check the game pays it once for each of the team’s players with the cities, and again for each of its cities of the size, so a team can get it more than once. To make sure a player alone is paid once, set only the number of cities: with a city size, two cities that reach it on the same turn are both paid.',
      numbers: [
        n('NumVictoryPoints', 'Victory points', 'They count only once a technology that ends the game is known and a victory is “Won by victory points”.', 1),
        n('NumCities', 'For a player with this many cities', '0: not this way.', 0),
        n(
          'CityPopulation',
          'For a city of this size',
          '0: not this way.\nIf several of the team’s cities are of the size when it is first met, the game adds the points once for each of them.',
          0
        ),
      ],
    },
  ],
};
