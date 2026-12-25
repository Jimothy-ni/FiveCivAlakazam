/**
 * The LeagueSpecialSessions table's friendly fields: a special session of the World Congress,
 * held when the world reaches its era. The session last held governs the Congress until the next: its delegates and
 * how often the Congress meets (CvLeague::CalculateStartingVotesForMember 3223-3360; GetTurnsUntilSession 1976-2008).
 * Every hint is from the game's code (docs/reference/game-code/ruins-victories-congress.md, Part I); every example it gives is in CITED.
 */

import { TAB_NAMES } from '../../vocabulary';
import type { CitedValue, TableFields } from './types';
import { f, n, pick } from './build';
import { ERAS, SESSION_RESOLUTIONS } from './choices';

const LEAGUE_SESSION_TABS = { basics: 'basics', delegates: 'delegates' } as const;

export const LEAGUE_SESSIONS_FIELDS: TableFields = {
  // Its announcement picture is an imported one (its image box), else its base session's.
  featured: ['ID', 'Type', 'Description', 'Help', 'SessionSplashImage'],
  tabs: [
    { id: LEAGUE_SESSION_TABS.basics, label: TAB_NAMES.basics },
    { id: LEAGUE_SESSION_TABS.delegates, label: 'Delegates and meetings' },
  ],
  groups: [
    {
      id: 'when',
      label: 'When it is held and what it votes on',
      tab: LEAGUE_SESSION_TABS.basics,
      fold: 'open',
      texts: [
        {
          ...pick(
            'EraTrigger',
            'Held when the world reaches',
            'Give each session an era of its own, with none left out between the first and the last.\nThe world’s era is the most advanced civilization’s era less one, or that era once half the civilizations are in it. When the World Congress is founded, the session of its era governs (before the earliest session’s era, the earliest; after the latest, the latest). After that, each time the world passes an era the game holds the highest session in its list whose era has been reached, skipping any other passed at the same time. The game’s: Renaissance, Industrial, Modern, Atomic.',

            ERAS
          ),
          requiredWhy: 'a session with no era is held at once and never in order',
        },
        pick(
          'ImmediateProposal',
          'Vote held at once',
          'Voted on as the session opens. “Choose Host” is the usual one; its proposer must pick nothing.\nIt is proposed by no one. With another than Choose Host the host stays, and if that one is still in force from an earlier vote, this vote is skipped.',
          SESSION_RESOLUTIONS,
          'None: no vote at once'
        ),
        pick(
          'RecurringProposal',
          'Vote held again and again',
          'Pick one with no lasting effect, or the Congress stops voting once it passes.\nWhile this session governs, the resolution is proposed by no one after every meeting in which it was not voted on, instead of the members’ own proposals. One that passes and stays in force can never be proposed again or repealed by the session, and members propose nothing while it stands. Becomes United Nations: World Leader.',
          SESSION_RESOLUTIONS,
          'None'
        ),
      ],
      flags: [
        f(
          'UnitedNations',
          'The Congress becomes the United Nations',
          'Yes: from this session on it has that name, for good.\nThe votes a World Leader needs are counted from the delegates of the last session with this. Becomes United Nations has it.'
        ),
      ],
    },
    {
      id: 'delegates',
      label: 'Delegates and meetings',
      tab: LEAGUE_SESSION_TABS.delegates,
      fold: 'open',
      intro: 'While this session governs the Congress, until the next one is held.',
      numbers: [
        n('TurnsBetweenSessions', 'Turns between meetings', 'At standard speed; game speed changes it (Marathon takes longer).\nWorld Congress Founded: 30, Becomes United Nations: 10.', 1),
        n('CivDelegates', 'Delegates for each civilization', 'World Congress Founded: 1, Becomes United Nations: 4.', 0),
        n('HostDelegates', 'Extra delegates for the host', 'World Congress Founded: 1, Becomes United Nations: 2.', 0),
        n('CityStateDelegates', 'Delegates for each city-state ally', 'World Congress Founded: 0, Welcomes City-States: 1.', 0),
      ],
    },
  ],
  // The announcement's picture: a change to one of the game's sessions picks one of the two (tweaks.ts).
  words: {
    texts: [
      { ...pick('SessionSplashImage', 'Announcement picture', 'The picture shown when the session opens: that of the World Congress or that of the United Nations.', {
        options: [
          { value: 'WorldCongress.dds', label: 'The World Congress' },
          { value: 'WonderConceptUN.dds', label: 'The United Nations' },
        ],
      }), requiredWhy: 'its screen would have an empty place where the picture goes' },
    ],
  },
};

export const CITED: CitedValue[] = [
  { table: 'LeagueSpecialSessions', type: 'LEAGUE_SPECIAL_SESSION_START_WORLD_CONGRESS', column: 'EraTrigger', value: 'ERA_RENAISSANCE' },
  { table: 'LeagueSpecialSessions', type: 'LEAGUE_SPECIAL_SESSION_START_UNITED_NATIONS', column: 'EraTrigger', value: 'ERA_POSTMODERN' },
  { table: 'LeagueSpecialSessions', type: 'LEAGUE_SPECIAL_SESSION_START_WORLD_CONGRESS', column: 'ImmediateProposal', value: 'RESOLUTION_CHANGE_LEAGUE_HOST' },
  { table: 'LeagueSpecialSessions', type: 'LEAGUE_SPECIAL_SESSION_START_UNITED_NATIONS', column: 'RecurringProposal', value: 'RESOLUTION_DIPLOMATIC_VICTORY' },
  { table: 'LeagueSpecialSessions', type: 'LEAGUE_SPECIAL_SESSION_START_UNITED_NATIONS', column: 'UnitedNations', value: 1 },
  { table: 'LeagueSpecialSessions', type: 'LEAGUE_SPECIAL_SESSION_START_WORLD_CONGRESS', column: 'TurnsBetweenSessions', value: 30 },
  { table: 'LeagueSpecialSessions', type: 'LEAGUE_SPECIAL_SESSION_START_UNITED_NATIONS', column: 'TurnsBetweenSessions', value: 10 },
  { table: 'LeagueSpecialSessions', type: 'LEAGUE_SPECIAL_SESSION_START_WORLD_CONGRESS', column: 'CivDelegates', value: 1 },
  { table: 'LeagueSpecialSessions', type: 'LEAGUE_SPECIAL_SESSION_START_UNITED_NATIONS', column: 'CivDelegates', value: 4 },
  { table: 'LeagueSpecialSessions', type: 'LEAGUE_SPECIAL_SESSION_START_WORLD_CONGRESS', column: 'HostDelegates', value: 1 },
  { table: 'LeagueSpecialSessions', type: 'LEAGUE_SPECIAL_SESSION_START_UNITED_NATIONS', column: 'HostDelegates', value: 2 },
  { table: 'LeagueSpecialSessions', type: 'LEAGUE_SPECIAL_SESSION_START_WORLD_CONGRESS', column: 'CityStateDelegates', value: 0 },
  { table: 'LeagueSpecialSessions', type: 'LEAGUE_SPECIAL_SESSION_WELCOME_CITY_STATES', column: 'CityStateDelegates', value: 1 },
];
