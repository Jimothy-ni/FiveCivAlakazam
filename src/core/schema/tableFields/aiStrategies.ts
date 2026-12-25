/**
 * The friendly fields of the computer players' tables: the game's economic, military and city
 * strategies (and a leaning of this mod's own, written as an economic or military strategy), the battle moves, the city
 * roles, the armies and the kinds of carried unit. Every hint is read from the game's code
 * (docs/reference/game-code/setup-lists-and-strategies.md, "How the computer plays" and "What 5CAM offers: how the computer plays"); every example is in CITED.
 *
 * How a strategy is switched (CvEconomicAI.cpp 538-815, CvMilitaryAI.cpp 2402-2640, CvCityStrategyAI.cpp 1100-1390):
 * while off it is tested every turn, unless a technology it needs is missing, it has gone out of date, or the turn is
 * too early; once on it is tested again only every "Checked again every" turns, never before "Stays on at least" turns,
 * and never at all with 0. Going out of date switches it off only when it is tested again.
 */

import type { CitedValue, ColumnTextSpec, TableFields } from './types';
import { f, n, pick } from './build';
import { DB_SPECIAL_UNITS } from '../civ5db.generated';
import { TECHS } from './choices';
import { CITY_SPECIALIZATIONS_HIDDEN, FORMATIONS_HIDDEN, SPECIAL_UNITS_HIDDEN, TACTICAL_MOVES_HIDDEN } from '../aiStrategies';

/** The tab ids of a strategy's change. */
export const STRATEGY_TABS = { basics: 'basics', when: 'when', advisor: 'advisor' } as const;

/** The four advisors a strategy's counsel may come from (CvEconomicAI.cpp 65-87; CvAdvisorCounsel.cpp). */
export const ADVISORS: { value: string; label: string }[] = [
  { value: 'MILITARY', label: 'Military advisor' },
  { value: 'ECONOMIC', label: 'Economic advisor' },
  { value: 'FOREIGN', label: 'Foreign advisor' },
  { value: 'SCIENCE', label: 'Science advisor' },
];

/** The words of the timing boxes every strategy table has (FirstTurnExecuted apart: the city table has none). */
const timing = () => [
  n(
    'WeightThreshold',
    'Trigger number',
    'What it means differs for each strategy: the note at the top of “When it is on” says it.\nThe game’s test for the strategy reads it. The note also says when a test does not read one.'
  ),
  n(
    'CheckTriggerTurnCount',
    'Once on, tested again every (turns)',
    '0: once on, it stays on for the rest of the game.\nWhile it is off, the game tests it every turn. 0 holds even after the technology it goes out of date with.',
    0
  ),
  n('MinimumNumTurnsExecuted', 'Stays on at least (turns)', 'Once on, it is not tested again until this many turns have passed.', 0),
];
const firstTurn = () => n('FirstTurnExecuted', 'Not before turn', 'It is not switched on before this turn of the game.', 0);

const techs = (): ColumnTextSpec[] => [
  pick('TechPrereq', 'Only once this technology is known', 'It is not switched on before the player’s team knows it.', TECHS, 'None'),
  pick(
    'TechObsolete',
    'Goes out of date with',
    'Once the team knows it, the strategy is not switched on any more.\nOne that is on goes off the next time it is tested (never, if it is never tested again).',
    TECHS,
    'None'
  ),
];

const ADVISOR_GROUP = {
  id: 'advisor',
  label: 'What your advisor says while it is on',
  tab: STRATEGY_TABS.advisor,
  fold: 'open' as const,
  intro:
    'The game runs these strategies for you too, to give your advisors something to say.\nWhile one is on for you, the advisor named here gives its advice (its words are under “Advice”, on this tab). Computer players never read it.',
  texts: [{ column: 'Advisor', label: 'Advisor', hint: 'Who gives the advice. None: no advice is given.', choices: { options: ADVISORS, ownRule: true }, noneLabel: 'None' } as ColumnTextSpec],
  numbers: [n('AdvisorCounselImportance', 'Order among the advisor’s advice', 'Higher comes first among that advisor’s advice. The game keeps 50 pieces of advice at most.', 0)],
};

const strategyTabs = [
  { id: STRATEGY_TABS.basics, label: 'Basics' },
  { id: STRATEGY_TABS.when, label: 'When it is on' },
  { id: STRATEGY_TABS.advisor, label: 'Advisor' },
];

const minor = f('NoMinorCivs', 'Not for city-states', 'City-states skip it: it is never switched on for them.');

/**
 * The economic table is also the row of a leaning of this mod's own (aiLeanings.ts), whose editor offers its start, end
 * and advisor and writes its timing and who it is for itself: those boxes are a change's only (ECONOMIC_CHANGE_ONLY,
 * placed by tweaks.ts tweakExtraGroups), so the leaning's settings are exactly its boxes.
 */
export const AI_ECONOMIC_STRATEGIES_FIELDS: TableFields = {
  featured: ['ID', 'Type', 'AdvisorCounsel'],
  // A leaning's tabs (a change's are named by tweaks.ts tweakOwnTabLabel: "When it is on").
  tabs: strategyTabs,
  // Written by 5CAM for a leaning (MANAGED_COLUMNS, aiLeanings.ts); a change to a game strategy offers them as boxes of its
  // own (ECONOMIC_CHANGE_ONLY).
  // The precise reasons (CvEconomicAI.cpp 594-623, 712-718; the game's own tests 3161-3297).
  hidden: [
    ...['CheckTriggerTurnCount', 'MinimumNumTurnsExecuted'].map((column) => ({
      column,
      reason:
        /* CvEconomicAI.cpp 594-623 */ '5CAM sets this: a leaning is looked at again every turn, so it stops on the very turn its stop technology is researched. A change to a game economic strategy has it under “When it is on”.',
    })),
    {
      column: 'WeightThreshold',
      reason:
        /* CvEconomicAI.cpp 3161-3297; 712-718 */ 'Only the game’s own strategies use this. A leaning of yours is simply on, so it needs no test. A change to a game economic strategy has it under “When it is on”.',
    },
    {
      column: 'NoMinorCivs',
      reason: 'Set by 5CAM for a leaning from “Who leans this way”. A change to a game economic strategy offers it under “When it is on”.',
    },
  ],
  groups: [{ id: 'when', label: 'When it is on', tab: STRATEGY_TABS.when, fold: 'open', numbers: [firstTurn()], texts: techs() }, ADVISOR_GROUP],
};

/** The economic table's boxes a change to a game strategy has and a leaning of this mod's own does not (see above). */
export const ECONOMIC_CHANGE_ONLY = { numbers: timing(), flags: [minor] };

export const AI_MILITARY_STRATEGIES_FIELDS: TableFields = {
  featured: ['ID', 'Type', 'AdvisorCounsel'],
  tabs: strategyTabs,
  groups: [
    {
      id: 'when',
      label: 'When it is on',
      tab: STRATEGY_TABS.when,
      fold: 'open',
      numbers: [...timing(), firstTurn()],
      texts: techs(),
      flags: [
        minor,
        f('OnlyMinorCivs', 'Only for city-states', 'Civilizations skip it: it is only switched on for city-states.'),
        f(
          'UpdateCitySpecializations',
          'Picks city roles again when it goes on or off',
          'Yes: its cities’ roles are chosen again. City-states have no roles.'
        ),
      ],
      flagsHeading: 'Who, and what else happens',
    },
    ADVISOR_GROUP,
  ],
};

export const AI_CITY_STRATEGIES_FIELDS: TableFields = {
  featured: ['ID', 'Type', 'AdvisorCounsel'],
  tabs: strategyTabs,
  groups: [
    {
      id: 'when',
      label: 'When it is on',
      tab: STRATEGY_TABS.when,
      fold: 'open',
      numbers: timing(),
      texts: techs(),
      flags: [minor, f('Permanent', 'Stays on for good', 'Once on in a city it is never tested again, so it never goes off there.')],
      flagsHeading: 'Who, and how long',
    },
    { ...ADVISOR_GROUP, intro: ADVISOR_GROUP.intro.replace('for you too', 'in your cities too').replace('on for you', 'on in one of your cities') },
  ],
};

/** A battle move (TacticalMoves): its place in each turn's order, and whether an army may take its units. */
export const TACTICAL_MOVES_FIELDS: TableFields = {
  featured: ['ID', 'Type'],
  tabs: [{ id: 'basics', label: 'Basics' }],
  hidden: [...TACTICAL_MOVES_HIDDEN],
  groups: [
    {
      id: 'order',
      label: 'Order and units',
      tab: 'basics',
      fold: 'open',
      numbers: [
        n(
          'Priority',
          'Place in each turn’s order',
          'Higher goes first. Below 0: never made. Capturing a city has 150, healing 8.\nEach turn a computer player goes through its battle moves from the highest number down, and each takes the units that suit it first. Barbarians use an order of their own, fixed in the game’s code.',
          -1
        ),
      ],
      flags: [
        f(
          'OperationsCanRecruit',
          'Its units can be taken into an army',
          'Yes: a computer player may take such a unit for an attack. No: it finishes the move first.\nIt is an army the computer player gathers.'
        ),
      ],
      flagsHeading: 'Armies',
    },
  ],
};

/** A city role (CitySpecializations): its two flags a mod can change; the rest are found by the game's code. */
export const CITY_SPECIALIZATIONS_FIELDS: TableFields = {
  featured: ['ID', 'Type'],
  tabs: [{ id: 'basics', label: 'Basics' }],
  hidden: [...CITY_SPECIALIZATIONS_HIDDEN],
  groups: [
    {
      id: 'role',
      label: 'Which cities, and armies',
      tab: 'basics',
      fold: 'open',
      flags: [
        f('MustBeCoastal', 'Only a coastal city', 'Only a city beside water of at least 100 tiles is given this role. The navy role has it.'),
        f(
          'IsOperationUnitProvider',
          'Builds the units its armies wait for first',
          'Yes: such a city wants units for a waiting army five times as much as others.\nThe army training and emergency roles have it.'
        ),
      ],
      flagsHeading: 'Rules',
    },
  ],
};

/** An army (MultiUnitFormations): its one rule a mod can change; its places are its list. */
export const MULTI_UNIT_FORMATIONS_FIELDS: TableFields = {
  featured: ['ID', 'Type'],
  tabs: [{ id: 'basics', label: 'Basics' }],
  hidden: [...FORMATIONS_HIDDEN],
  groups: [
    {
      id: 'ships',
      label: 'Ships',
      tab: 'basics',
      fold: 'open',
      flags: [
        f(
          'RequiresNavalUnitConsistency',
          'Only ships that can cross ocean',
          'Yes: once the player can cross ocean, only ships that can too join this army.\nThat takes the technology that lets units embark on the ocean. The two invasions by sea have it.'
        ),
      ],
      flagsHeading: 'Rules',
    },
  ],
};

/** A kind of carried unit (SpecialUnits): aircraft, missiles, stealth aircraft and Great People. */
export const SPECIAL_UNITS_FIELDS: TableFields = {
  featured: ['ID', 'Type'],
  tabs: [{ id: 'basics', label: 'Basics' }],
  hidden: [...SPECIAL_UNITS_HIDDEN],
  groups: [
    {
      id: 'rules',
      label: 'Rules',
      tab: 'basics',
      fold: 'open',
      flags: [
        f(
          'CityLoad',
          'Can be based in cities',
          'Yes: they can move into a city, as aircraft do. No: only onto a unit that carries them.\nAircraft, missiles and stealth aircraft have it; Great People do not.'
        ),
        f(
          'Valid',
          'Can be built from the start',
          'No: only after a project that “Lets everyone build” them. Every kind in the game has Yes.'
        ),
      ],
      flagsHeading: 'Rules',
    },
  ],
};

/** The special unit kinds in words, for a project's "Lets everyone build". */
export const SPECIAL_UNIT_KINDS = { options: DB_SPECIAL_UNITS.map((s) => ({ value: s.type, label: s.label })) };

/** Base values the hints above cite (checked by tests/cited-values.test.ts). */
export const CITED: CitedValue[] = [
  { table: 'TacticalMoves', type: 'TACTICAL_CAPTURE_CITY', column: 'Priority', value: 150 },
  { table: 'TacticalMoves', type: 'TACTICAL_HEAL', column: 'Priority', value: 8 },
  { table: 'CitySpecializations', type: 'CITYSPECIALIZATION_MILITARY_NAVAL', column: 'MustBeCoastal', value: 1 },
  { table: 'CitySpecializations', type: 'CITYSPECIALIZATION_MILITARY_TRAINING', column: 'IsOperationUnitProvider', value: 1 },
  { table: 'CitySpecializations', type: 'CITYSPECIALIZATION_EMERGENCY_UNITS', column: 'IsOperationUnitProvider', value: 1 },
  { table: 'MultiUnitFormations', type: 'MUFORMATION_NAVAL_INVASION', column: 'RequiresNavalUnitConsistency', value: 1 },
  { table: 'MultiUnitFormations', type: 'MUFORMATION_CITY_STATE_INVASION', column: 'RequiresNavalUnitConsistency', value: 1 },
  { table: 'SpecialUnits', type: 'SPECIALUNIT_FIGHTER', column: 'CityLoad', value: 1 },
  { table: 'SpecialUnits', type: 'SPECIALUNIT_PEOPLE', column: 'CityLoad', value: 0 },
];
