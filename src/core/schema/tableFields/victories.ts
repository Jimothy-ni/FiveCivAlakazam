/**
 * The Victories table's friendly fields: a victory is a way to win, switched on or off at game
 * setup. Every condition a row sets must be met together, and the game tests every switched-on victory for every
 * living team each turn from turn 10 (CvGame::testVictory, CvGame.cpp 8411-8730). Every hint is from the game's code
 * (docs/reference/game-code/ruins-victories-congress.md, Parts E-G, "Read again: victories and the World Congress"); every
 * example it gives is in CITED. The columns the game never reads, or never meets, are in `hidden` with the reason.
 */

import { TAB_NAMES } from '../../vocabulary';
import type { CitedValue, TableFields } from './types';
import { f, n, pick } from './build';
import { VICTORY_PICTURES, VICTORY_SOUNDS } from './choices';
import { NEW_VICTORY_ART_HIDDEN, VICTORY_HIDDEN } from '../victoryCongressWords';

/** The editor's tab ids, in order. */
export const VICTORY_TABS = { basics: 'basics', needs: 'needs', points: 'points' } as const;

/**
 * What a victory with no condition at all does, in the words every place uses (the box's group, the error, the
 * preview): the game finds every condition met (CvGame.cpp 8411-8730), so from turn 10 every team qualifies and one
 * is drawn at random (8945-8949).
 */
export const NO_CONDITION_WORDS =
  'a victory with no condition is met by every team once 10 turns have passed, and the game then names one of them the winner at random';

/** The condition columns of a victory row (one source for the "no condition" rule, the preview and the editor). */
export const VICTORY_CONDITION_COLUMNS = ['Conquest', 'DiploVote', 'Influential', 'EndScore', 'TargetScore', 'FindAllNaturalWonders', 'PopulationPercentLead', 'LandPercent'] as const;

export const VICTORIES_FIELDS: TableFields = {
  // The app writes its identity and its name (Description); its Hall of Fame line is a text of its own.
  featured: ['ID', 'Type', 'Description', 'VictoryStatement'],
  hidden: [...VICTORY_HIDDEN, ...NEW_VICTORY_ART_HIDDEN],
  tabs: [
    { id: VICTORY_TABS.basics, label: TAB_NAMES.basics },
    { id: VICTORY_TABS.needs, label: 'What a team needs' },
    { id: VICTORY_TABS.points, label: 'Victory points' },
  ],
  groups: [
    {
      id: 'wins',
      label: 'When a team meets it',
      tab: VICTORY_TABS.basics,
      fold: 'open',
      flags: [
        f(
          'WinsGame',
          'Ends the game with a win',
          'Yes: the first team to meet every condition wins. No: it only gives victory points.\nWith No, the first teams to meet it get the victory points of its awards list (Victory points tab), which count only when a game-ending technology is researched. Every victory of the game has Yes.'
        ),
      ],
    },
    {
      id: 'conditions',
      label: 'Conditions',
      tab: VICTORY_TABS.needs,
      fold: 'open',
      intro:
        'Every condition set here, and every count in the lists below, must be met together; the game checks every team each turn once 10 turns have passed (from turn 11).\nTwo exceptions: a victory with “Taking every other team’s cities, or every original capital” is also won by holding every original capital, and one with “Best score when the last turn ends” on the last turn by the best score, each without its other conditions. The Victory Progress screen shows only the game’s own five victories, and computer players aim only at those, so an extra condition is invisible to players and ignored by computer players. ' +
        NO_CONDITION_WORDS.replace(/^a/, 'A') +
        '.',
      numbers: [
        {
          ...n(
            'PopulationPercentLead',
            'Population lead (percentage points)',
            'Ahead of the second-biggest team’s share of the world, by this many. 0: not a condition.\nIt is about the world’s population, and city-states count among the teams. No victory of the game uses it.',
            0
          ),
          max: 100,
        },
        {
          ...n(
            'LandPercent',
            'Share of the world’s land (%)',
            'Drops by 2 for every team in the game, city-states too, but not below the box below. 0: not a condition.\nIt is the share of the land tiles a team must own. Every team that has ever been in the game counts for the drop. No victory of the game uses it.',
            0
          ),
          max: 100,
        },
        {
          ...n('MinLandPercent', 'Share of the world’s land, at least (%)', 'The share of land above never drops below this. Without such a share, nothing reads it.', 0),
          max: 100,
        },
      ],
      flags: [
        f(
          'Conquest',
          'Taking every other team’s cities, or every original capital',
          'Met when no other team has a city left, city-states included.\nAlso, whenever a city changes hands, a team holding every original capital wins at once through every victory with this, ignoring every other condition, the lists and the first 10 turns; with two such victories the last one is named. That win ends the game even with “Ends the game with a win” off. The Domination victory has it.'
        ),
        f(
          'DiploVote',
          'Elected World Leader by the United Nations',
          'The vote is held only while the Diplomatic victory is switched on.\nThe World Congress elects the World Leader, and that player’s team meets this. The Diplomatic victory has it.'
        ),
        f(
          'Influential',
          'Influential culture over every other civilization',
          'Met when one of its players has influential culture over every other living civilization. Cultural victory: Yes.'
        ),
        f(
          'EndScore',
          'Best score when the last turn ends',
          'Met only on the last turn, by the team with the best score.\nWith two victories with it, both are met then, and the game names one of them at random. The Time victory has it.'
        ),
        f(
          'TargetScore',
          'Won by victory points',
          'Won only when someone researches a technology with “Researching it ends the game”.\nThe team with the most victory points then wins and the game ends, whatever its other conditions; teams tied for most are drawn at random, and if no team has a point the draw is among every team slot of the game, city-states, dead and empty slots included. The first victory with this is the one named, even when it is switched off. As a condition each turn it also asks for a target score, which no game setup offers, so it is never met that way. No victory of the game has it.'
        ),
        f(
          'FindAllNaturalWonders',
          'Has found every natural wonder',
          'Met when the team has found every natural wonder. Never on a map with none. No victory of the game uses it.'
        ),
      ],
    },
  ],
  // The end screen's picture and sound: a change to one of the game's five victories picks them (tweaks.ts,
  // tweakExtraGroups); a new victory's are never read (hidden above).
  words: {
    texts: [
      { ...pick('VictoryBackground', 'End screen picture', 'One of the pictures of the game’s victories. For your own, import it below.\nThe end screen shows it when a team wins this victory. The Science victory has its spaceship.', VICTORY_PICTURES), requiredWhy: 'its screen would have an empty place where the picture goes' },
      { ...pick('Audio', 'End screen sound', 'The speech the end screen plays when a team wins this victory: one of the game’s victory speeches.', VICTORY_SOUNDS), requiredWhy: 'the end screen plays one for every victory' },
    ],
  },
};

/** The most awards a victory may have: the game reads them into this many places, and a sixth writes past them (CvInfos.cpp 2636-2660; the check is in debug builds only). */
export const VICTORY_POINT_AWARDS_MAX = 5;

/** Base values the hints above cite (checked by tests/cited-values.test.ts). */
export const CITED: CitedValue[] = [
  { table: 'Victories', type: 'VICTORY_DOMINATION', column: 'Conquest', value: 1 },
  { table: 'Victories', type: 'VICTORY_DIPLOMATIC', column: 'DiploVote', value: 1 },
  { table: 'Victories', type: 'VICTORY_CULTURAL', column: 'Influential', value: 1 },
  { table: 'Victories', type: 'VICTORY_TIME', column: 'EndScore', value: 1 },
  { table: 'Victories', type: 'VICTORY_TIME', column: 'TargetScore', value: 0 },
  { table: 'Victories', type: 'VICTORY_SPACE_RACE', column: 'PopulationPercentLead', value: 0 },
  { table: 'Victories', type: 'VICTORY_SPACE_RACE', column: 'WinsGame', value: 1 },
  { table: 'Victories', type: 'VICTORY_SPACE_RACE', column: 'VictoryBackground', value: 'Victory_Scientific.dds' },
  { table: 'Defines', type: 'NUM_VICTORY_POINT_AWARDS', keyColumn: 'Name', column: 'Value', value: VICTORY_POINT_AWARDS_MAX },
];
