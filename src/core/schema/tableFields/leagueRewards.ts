/**
 * The LeagueProjectRewards table's friendly fields: what a World Congress project gives a
 * civilization for its share (CvLeague::DoProjectReward, CvVotingClasses.cpp 6118-6230). A reward may give several
 * things at once. Every hint is from the game's code (docs/reference/game-code/ruins-victories-congress.md, Part I); every
 * example it gives is in CITED.
 */

import { TAB_NAMES } from '../../vocabulary';
import type { CitedValue, TableFields } from './types';
import { n, pick } from './build';
import { BUILDINGS, GIVEN_UNIT_CLASSES } from './choices';

export const LEAGUE_REWARDS_FIELDS: TableFields = {
  featured: ['ID', 'Type', 'Description', 'Help'],
  tabs: [{ id: 'basics', label: TAB_NAMES.basics }],
  groups: [
    {
      id: 'gives',
      label: 'What it gives',
      tab: 'basics',
      fold: 'open',
      intro: 'Given once, to each civilization that earns it, when the project is finished.',
      numbers: [
        n('Happiness', 'Happiness, for good', 'International Games, first reward: 3.'),
        n('FreeSocialPolicies', 'Free social policies', 'World’s Fair, second reward: 1.', 0),
        n('GoldenAgePoints', 'Golden age points', 'World’s Fair, first reward: 500.', 0) /* only above 0: CvVotingClasses.cpp 6182 */,
        n('CultureBonusTurns', 'Turns of more culture', 'Culture is raised by 100% for this many turns. World’s Fair, top reward: 20.', 0),
        n('TourismBonusTurns', 'Turns of more tourism', 'Tourism is raised by 100% for this many turns. International Games, top reward: 20.', 0),
        n('CityStateInfluenceBoost', 'Influence with every city-state it has met', 'International Games, second reward: 30.', 0) /* only above 0: CvVotingClasses.cpp 6189 */,
        n('BaseBeakersTurnsToCount', 'Science of this many past turns', 'At once, as much science as it made in this many past turns. International Space Station, first reward: 4.', 0),
      ],
      texts: [
        pick('Building', 'A building in its capital', 'Built free in its capital (nothing if it has none).\nInternational Space Station, top reward: the International Space Station.', BUILDINGS, 'None'),
        pick('FreeUnitClass', 'A unit in its capital', 'Its own unique unit of the kind, if it has one.\nInternational Space Station, second reward: a Great Scientist.', GIVEN_UNIT_CLASSES, 'None'),
      ],
    },
  ],
};

export const CITED: CitedValue[] = [
  { table: 'LeagueProjectRewards', type: 'LEAGUE_PROJECT_REWARD_WORLD_GAMES_1', column: 'Happiness', value: 3 },
  { table: 'LeagueProjectRewards', type: 'LEAGUE_PROJECT_REWARD_WORLD_FAIR_2', column: 'FreeSocialPolicies', value: 1 },
  { table: 'LeagueProjectRewards', type: 'LEAGUE_PROJECT_REWARD_WORLD_FAIR_1', column: 'GoldenAgePoints', value: 500 },
  { table: 'LeagueProjectRewards', type: 'LEAGUE_PROJECT_REWARD_WORLD_FAIR_3', column: 'CultureBonusTurns', value: 20 },
  { table: 'LeagueProjectRewards', type: 'LEAGUE_PROJECT_REWARD_WORLD_GAMES_3', column: 'TourismBonusTurns', value: 20 },
  { table: 'LeagueProjectRewards', type: 'LEAGUE_PROJECT_REWARD_WORLD_GAMES_2', column: 'CityStateInfluenceBoost', value: 30 },
  { table: 'LeagueProjectRewards', type: 'LEAGUE_PROJECT_REWARD_ISS_1', column: 'BaseBeakersTurnsToCount', value: 4 },
  { table: 'LeagueProjectRewards', type: 'LEAGUE_PROJECT_REWARD_ISS_3', column: 'Building', value: 'BUILDING_INTERNATIONAL_SPACE_STATION' },
  { table: 'LeagueProjectRewards', type: 'LEAGUE_PROJECT_REWARD_ISS_2', column: 'FreeUnitClass', value: 'UNITCLASS_SCIENTIST' },
  { table: 'Defines', type: 'TEMPORARY_CULTURE_BOOST_MOD', keyColumn: 'Name', column: 'Value', value: 100 },
  { table: 'Defines', type: 'TEMPORARY_TOURISM_BOOST_MOD', keyColumn: 'Name', column: 'Value', value: 100 },
];
