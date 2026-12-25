/**
 * The LeagueProjects table's friendly fields: a World Congress project like the World's Fair.
 * A resolution starts it; every civilization then puts production into it through its city focus, and when the total
 * reaches its cost each civilization gets the rewards its share earned (CvLeague::DoProjectRewards and
 * GetMemberContributionTier, CvVotingClasses.cpp 3751-3808, 6073-6232). Every hint is from the game's code
 * (docs/reference/game-code/ruins-victories-congress.md, Part I); every example it gives is in CITED.
 */

import { TAB_NAMES } from '../../vocabulary';
import type { CitedValue, TableFields } from './types';
import { n, pick } from './build';
import { LEAGUE_REWARDS } from './choices';

const LEAGUE_PROJECT_TABS = { basics: 'basics', rewards: 'rewards' } as const;

/** What each tier takes. */
const REWARD_TIERS_WORDS =
  'A civilization that put in at least half its share of the cost gets the first reward; its whole share, the second too; the one that put in the most, all three, if that is at least its whole share (on a tie, the first of them in the game’s order).\nIts share is the cost divided by the number of civilizations.';

export const LEAGUE_PROJECTS_FIELDS: TableFields = {
  // Its picture when finished is an imported one (its image box), else its base project's.
  featured: ['ID', 'Type', 'Description', 'Help', 'PortraitIndex', 'IconAtlas', 'ProjectSplashImage'],
  hidden: [
    {
      column: 'Process',
      reason:
        /* CvPlayer::canMaintain, CvCity::doProcess */ '5CAM writes this. A new project gets a city focus of its own, and a city works on that focus to add production to the project. On a game project it cannot be changed.',
    },
  ],
  tabs: [
    { id: LEAGUE_PROJECT_TABS.basics, label: TAB_NAMES.basics },
    { id: LEAGUE_PROJECT_TABS.rewards, label: 'Rewards' },
  ],
  groups: [
    {
      id: 'cost',
      label: 'Cost',
      tab: LEAGUE_PROJECT_TABS.basics,
      fold: 'open',
      numbers: [
        n(
          'CostPerPlayer',
          'Production for each civilization',
          'The whole cost is this for each civilization in the game. World’s Fair: 350.\nThe civilizations that started the game count. Game speed makes it larger, and a start in a later era smaller. International Space Station: 850.',
          1
        ),
      ],
    },
    {
      id: 'rewards',
      label: 'Rewards',
      tab: LEAGUE_PROJECT_TABS.rewards,
      fold: 'open',
      // The game looks up all three with no check (CvVotingClasses.cpp 4675-4703, 6118-6136): "None" is not offered, and an empty one is refused (validate/settingsRulesAbilities.ts).
      intro: `${REWARD_TIERS_WORDS} All three must have a reward.`,
      texts: [
        { ...pick('RewardTier1', 'First reward', 'For at least half its share. World’s Fair: Exhibitor (500 golden age points).', LEAGUE_REWARDS), requiredWhy: 'the game looks up each of the three rewards without asking whether there is one, and probably crashes' },
        { ...pick('RewardTier2', 'Second reward', 'For at least its whole share. World’s Fair: Groundbreaking Invention (a free social policy).', LEAGUE_REWARDS), requiredWhy: 'the game looks up each of the three rewards without asking whether there is one, and probably crashes' },
        { ...pick('RewardTier3', 'Top reward', 'For the civilization that put in the most. World’s Fair: Hosted Fair (20 turns of more culture).', LEAGUE_REWARDS), requiredWhy: 'the game looks up each of the three rewards without asking whether there is one, and probably crashes' },
      ],
    },
  ],
  words: {
    texts: [
      { ...pick('ProjectSplashImage', 'Picture when finished', 'The picture of the popup shown when it is finished: one of those of the game’s three projects.', {
        options: [
          { value: 'International_WorldsFair_939x614.dds', label: 'World’s Fair' },
          { value: 'International_Games_939x614.dds', label: 'International Games' },
          { value: 'International_SpaceStation_939x614.dds', label: 'International Space Station' },
        ],
      }), requiredWhy: 'its screen would have an empty place where the picture goes' },
    ],
  },
};

export const CITED: CitedValue[] = [
  { table: 'LeagueProjects', type: 'LEAGUE_PROJECT_WORLD_FAIR', column: 'CostPerPlayer', value: 350 },
  { table: 'LeagueProjects', type: 'LEAGUE_PROJECT_INTERNATIONAL_SPACE_STATION', column: 'CostPerPlayer', value: 850 },
  { table: 'LeagueProjects', type: 'LEAGUE_PROJECT_WORLD_FAIR', column: 'RewardTier1', value: 'LEAGUE_PROJECT_REWARD_WORLD_FAIR_1' },
  { table: 'LeagueProjectRewards', type: 'LEAGUE_PROJECT_REWARD_WORLD_FAIR_1', column: 'GoldenAgePoints', value: 500 },
  { table: 'LeagueProjectRewards', type: 'LEAGUE_PROJECT_REWARD_WORLD_FAIR_2', column: 'FreeSocialPolicies', value: 1 },
  { table: 'LeagueProjectRewards', type: 'LEAGUE_PROJECT_REWARD_WORLD_FAIR_3', column: 'CultureBonusTurns', value: 20 },
  { table: 'Defines', type: 'LEAGUE_PROJECT_REWARD_TIER_1_THRESHOLD', keyColumn: 'Name', column: 'Value', value: 0.5 },
  { table: 'Defines', type: 'LEAGUE_PROJECT_REWARD_TIER_2_THRESHOLD', keyColumn: 'Name', column: 'Value', value: 1 },
];
