/**
 * The Projects table's friendly fields: a project is
 * something a city works on until it is finished, like the Manhattan Project or the Apollo
 * Program. Three tabs: Basics (its cost and technology), Who can build it (its
 * limits and needs) and What it gives. Every hint is from the game's code
 * (docs/reference/game-code/projects.md, P8-P23); every example it gives
 * is in CITED. The columns that do nothing, or need what the app does not make,
 * are in `hidden` with the reason.
 */

import { TAB_NAMES } from '../../vocabulary';
import type { CitedValue, TableFields } from './types';
import { f, n, pick } from './build';
import { PROJECTS, TECHS, VICTORIES } from './choices';
import { SPECIAL_UNIT_KINDS } from './aiStrategies';

/** What "Allows nuclear weapons" does, in the words every place uses (the box's hint, the warnings, the preview) (P17: CvGame::makeNukesValid, CvPlayer::canTrain). */
export const NUKES_WORDS =
  'nuclear weapons are allowed for every player for the rest of the game; each nuclear unit still needs its own project for the team that builds it (the game’s need the Manhattan Project)';

/** The editor's tab ids, in order. */
export const PROJECT_TABS = { basics: 'basics', who: 'who', gives: 'gives' } as const;

export const PROJECTS_FIELDS: TableFields = {
  featured: ['ID', 'Type', 'Description', 'Civilopedia', 'Help', 'IconAtlas', 'PortraitIndex'],
  hidden: [
    // docs/reference/game-code/other-settings.md: both shown, and offered on a change to a game project.
    { column: 'Strategy', reason: /* CivilopediaScreen.lua 3566 */ 'Its advice on its Civilopedia page: a new project writes it from its help text; a change to a game project offers it as “Civilopedia advice”.' },
    {
      column: 'Requirements',
      reason: /* InfoTooltipInclude.lua 377-381 */ 'An extra line in its production tooltip: a change to a game project offers it as “Extra line in its tooltip”; a new project’s editor has no box for it, and no project of the game has one to keep.',
    },
    { column: 'Religious', reason: 'The game’s code never reads it.' },
    { column: 'NukeInterception', reason: 'The game adds it up but nothing uses the total: it does not stop nuclear attacks.' },
    { column: 'VictoryDelayPercent', reason: /* CvTeam.cpp 4722 */ 'Never used: it is left over from an older game.' },
    { column: 'MovieDefineTag', reason: 'A film the game’s code reads but never plays; no project of the game has one.' },
    { column: 'CreateSound', reason: 'A sound the game’s code reads but never plays; no project of the game has one.' },
  ],
  tabs: [
    { id: PROJECT_TABS.basics, label: TAB_NAMES.basics },
    { id: PROJECT_TABS.who, label: 'Who can build it' },
    { id: PROJECT_TABS.gives, label: TAB_NAMES.gives },
  ],
  groups: [
    {
      id: 'cost',
      label: 'Cost and technology',
      tab: PROJECT_TABS.basics,
      fold: 'open',
      numbers: [
        n(
          'Cost',
          'Production cost',
          'Production, before game speed and starting era. -1: no city can build it. The Apollo Program: 750.\nMarathon makes it 300%, and a game started in a later era makes it cheaper. Computer players pay less or more by difficulty (Deity 50%, Prince 100%), and less each era on the higher ones. Wonder bonuses do not help, a Great Engineer cannot hurry it, and it cannot be bought. The spaceship parts have -1: they are made by their units.',
          -1
        ),
      ],
      texts: [
        { ...pick('TechPrereq', 'Technology needed', 'It does not show until its team has this technology.\nWith none, every player can build it from the first turn. The Apollo Program: Rocketry.', TECHS), requiredWhy: 'with no technology every player could build it from the first turn' },
      ],
    },
    {
      id: 'limits',
      label: 'How many can be built',
      tab: PROJECT_TABS.who,
      fold: 'open',
      intro: 'The team is the smallest unit: a player with no teammates is a team of one, and one teammate finishing it counts for all.',
      numbers: [
        n(
          'MaxGlobalInstances',
          'How many in the whole world',
          '-1: no limit. 1: only the first to finish gets it. 0: no one can build it.\nAll teams count together. Every project of the game has -1. When only the first gets it, the others get 3 Gold for each production they had put in.',
          -1
        ),
        n(
          'MaxTeamInstances',
          'How many each team can finish',
          '-1: no limit. 0: no one can ever build it.\nWith both limits at -1 it can be built again and again, and each time it repeats everything it does. The Apollo Program: 1.',
          -1
        ),
      ],
    },
    {
      id: 'needs',
      label: 'What it needs first',
      tab: PROJECT_TABS.who,
      fold: 'open',
      numbers: [
        n(
          'CultureBranchesRequired',
          'Policy branches finished',
          'The player must have finished this many. 0: none. Too many, and no one can build it.\nA branch is finished when every policy of it is adopted. The project does not show before. No project of the game uses it.',
          0
        ),
      ],
      texts: [
        pick(
          'AnyonePrereqProject',
          'Someone in the world must have finished',
          'Until some team, anywhere in the world, has finished this project, it shows but cannot be started.',
          PROJECTS,
          'None: no one needs to have finished one'
        ),
        pick(
          'VictoryPrereq',
          'Only in games where this victory is on',
          'It does not show in a game where this victory is switched off.\nIt does not make the project count towards that victory. The Apollo Program: Science victory, so a project based on it keeps that; choose “None” to show it in every game.',
          VICTORIES,
          'None: shown in every game'
        ),
      ],
    },
    {
      id: 'gives',
      label: 'What finishing it does',
      tab: PROJECT_TABS.gives,
      fold: 'open',
      intro:
        'By itself a finished project only counts as built and tells every major civilization.\nIt matters through these settings, or through a unit or another project that needs it (a unit’s “Needs this project first”).',
      numbers: [
        n(
          'TechShare',
          'Technology sharing',
          'Your team gets each technology this many teams it met know. 0: none. 1 breaks the game; 3 or more is mild.\nIt lasts for the rest of the game once the project is finished, and city-states count among the teams. 1 hands out every technology anyone it has met knows; 2 catches up with the leaders almost at once. Above 64 the game ignores it. No project of the game uses it.',
          0
        ),
      ],
      flags: [
        f(
          'AllowsNukes',
          'Allows nuclear weapons',
          `Yes: allows nuclear weapons for everyone. Each such unit still needs its own project.\nThey stay allowed for the rest of the game once anyone finishes it. Each unit’s project (the Manhattan Project for the game’s) must be finished by the team that builds it. So this matters only for a nuclear unit that needs another project, or none. The Manhattan Project has it.`
        ),
        f(
          'Spaceship',
          'Counts as a spaceship part',
          'Yes: space production bonuses speed it. It does not count for the science victory.\nThe Spaceship Factory gives such a bonus. Finishing the project probably redraws the spaceship in that city. The spaceship parts have it.'
        ),
      ],
      // A kind of carried unit no one may train from the start (a change to it: “Can be built
      // from the start” off) is let in for every player by a project (CvTeam.cpp 4316-4318, CvPlayer.cpp 6904-6910).
      texts: [
        pick(
          'EveryoneSpecialUnit',
          'Lets everyone build',
          'Once anyone finishes it, every player may train units of this kind.\nIt matters only for a kind switched off at the start (a change to a kind of carried unit, “Can be built from the start”); every kind in the game is on. No project of the game uses it.',
          SPECIAL_UNIT_KINDS,
          'None'
        ),
      ],
    },
  ],
};

/** Base values the hints above cite (checked by tests/cited-values.test.ts). */
export const CITED: CitedValue[] = [
  { table: 'Projects', type: 'PROJECT_APOLLO_PROGRAM', column: 'Cost', value: 750, hint: 'column:Projects.Cost' },
  { table: 'Projects', type: 'PROJECT_SS_COCKPIT', column: 'Cost', value: -1 },
  { table: 'GameSpeeds', type: 'GAMESPEED_MARATHON', column: 'CreatePercent', value: 300, hint: 'column:Projects.Cost', shown: '300%' },
  { table: 'Projects', type: 'PROJECT_APOLLO_PROGRAM', column: 'TechPrereq', value: 'TECH_ROCKETRY' },
  { table: 'Projects', type: 'PROJECT_APOLLO_PROGRAM', column: 'MaxGlobalInstances', value: -1, hint: 'column:Projects.MaxGlobalInstances', shown: '-1' },
  { table: 'Projects', type: 'PROJECT_MANHATTAN_PROJECT', column: 'MaxGlobalInstances', value: -1 },
  { table: 'Projects', type: 'PROJECT_APOLLO_PROGRAM', column: 'MaxTeamInstances', value: 1, hint: 'column:Projects.MaxTeamInstances' },
  { table: 'Projects', type: 'PROJECT_APOLLO_PROGRAM', column: 'VictoryPrereq', value: 'VICTORY_SPACE_RACE' },
  { table: 'Projects', type: 'PROJECT_MANHATTAN_PROJECT', column: 'AllowsNukes', value: 1 },
  { table: 'Units', type: 'UNIT_ATOMIC_BOMB', column: 'ProjectPrereq', value: 'PROJECT_MANHATTAN_PROJECT' },
  { table: 'Units', type: 'UNIT_NUCLEAR_MISSILE', column: 'ProjectPrereq', value: 'PROJECT_MANHATTAN_PROJECT' },
  { table: 'HandicapInfos', type: 'HANDICAP_DEITY', column: 'AICreatePercent', value: 50, hint: 'column:Projects.Cost', shown: 'Deity 50%' },
  { table: 'HandicapInfos', type: 'HANDICAP_PRINCE', column: 'AICreatePercent', value: 100 },
  { table: 'Projects', type: 'PROJECT_SS_COCKPIT', column: 'Spaceship', value: 1 },
];
