/**
 * A city focus's lists: the share of a city's
 * production it turns into a yield (Process_ProductionYields) and how much the
 * computer players want it (Process_Flavors). A new city focus keeps its
 * base's rows of both (src/core/schema/cloneCoverage.ts); a change to Wealth
 * or Research edits the game's. Worded from the game's code
 * (docs/reference/game-code/religions-great-works-routes.md, Part 9: CvCity::processProcess,
 * CvCity::getYieldRateTimes100, CvProcessProductionAI).
 */

import { WORDS } from '../../vocabulary';
import type { CitedValue } from '../tableFields/types';
import { YIELDS } from '../tableFields/choices';
import type { ChildRow } from '../../types';
import { DB_PROCESSES } from '../civ5db.generated';
import type { ChildTableSpecPatch } from './types';

/** The yields a city focus can turn production into: the only three that arrive. */
export const PROCESS_YIELDS = ['YIELD_GOLD', 'YIELD_SCIENCE', 'YIELD_FOOD'] as const;

/**
 * Why the other three are left out, in plain words (read in the game's code, not tried in a game: game test G147).
 * Culture and faith: a city's are added up from its buildings, policies, specialists, Great Works, land, ability and
 * religion (CvCity::GetBaseJONSCulturePerTurn, CvCity::GetFaithPerTurn), never from the share a focus adds.
 */
const LEFT_OUT_YIELDS =
  'only gold, science and food arrive: a city’s culture and faith are added up from its buildings, policies, specialists, Great Works, land, ability and religion, so a share turned into culture or faith gives nothing.';

/** Why Production is refused (CvCity::getYieldRateTimes100: the share of production as production asks for itself again). */
const PRODUCTION_LOOP =
  'turning production into production would make the game work out the city’s production from itself, again and again without end, which probably freezes or crashes it. Remove the entry.';

/** Whether a game city focus is a World Congress project's (LeagueProjects.Process), which builds its project. */
export const isLeagueProcess = (type: string | undefined) => DB_PROCESSES.some((p) => p.type === type && p.league);

/** The rows of a city focus's yield list that give something: one of the three yields, above 0. */
const gives = (row: ChildRow) => (PROCESS_YIELDS as readonly string[]).includes(String(row.YieldType)) && Number(row.Yield ?? 0) > 0;

export const CHILD_TABLES: ChildTableSpecPatch[] = [
  {
    table: 'Process_ProductionYields',
    present: 'yieldGrid',
    add: 'Add a yield',
    label: 'Turns this share of production (%) into',
    hint: 'The city builds nothing and gains this share of its production instead. Wealth: 25 Gold.\nResearch: 25 Science. Only gold, science and food are offered: a share turned into culture or faith gives nothing, and one turned into production would loop for ever.',
    columns: [
      { column: 'YieldType', label: 'Yield', kind: 'ref', ref: { options: (YIELDS.options ?? []).filter((o) => (PROCESS_YIELDS as readonly string[]).includes(o.value)) }, limit: { of: YIELDS, why: LEFT_OUT_YIELDS, harmful: { YIELD_PRODUCTION: PRODUCTION_LOOP } } },
      { column: 'Yield', label: 'Share (%)', kind: 'number' },
    ],
    describe: (row, value) => {
      const n = Number(row.Yield ?? 0);
      return n < 0 ? `Loses ${value('YieldType')} equal to ${-n}% of production` : `${n}% of production as ${value('YieldType')}`;
    },
    rowWarning: (row) =>
      Number(row.Yield ?? 0) < 0 ? `a negative share takes ${String(row.YieldType).replace('YIELD_', '').toLowerCase()} away from a city while it works on it, rather than giving any.` : undefined,
    neededWhen: {
      // A World Congress project's city focus turns production into its project, not a yield (CvCity::doProcess).
      when: (item) => !isLeagueProcess(item.ownType),
      counts: gives,
      why: 'it turns production into nothing: a city working on it would build nothing and gain nothing. Give it a share of gold, science or food above 0.',
    },
  },
  {
    table: 'Process_Flavors',
    present: 'flavours',
    add: 'Add a goal',
    label: WORDS.aiWants,
    hint: 'How much the computer players want their cities to work on it. With no goal above 0 they never choose it.\nA computer player’s city considers city focuses whenever it makes any production, unless it is a puppet (Venice’s puppets still do) or a city-state’s. A new one keeps the goals of the focus it is based on: give a focus on food a Growth goal, and one on science a Science goal. Wealth: 5 for gold and 5 for diplomacy.',
    neededWhen: {
      when: () => true,
      counts: (row: ChildRow) => Number(row.Flavor ?? 0) > 0,
      why: 'with no goal above 0, the computer players never choose it: a city picks what it wants most, and it would not want this at all. Add a goal such as gold or science.',
    },
  },
];

/** Base values the hints above cite (checked by tests/cited-values.test.ts). */
export const CITED: CitedValue[] = [
  { table: 'Process_ProductionYields', type: 'PROCESS_WEALTH', column: 'Yield', value: 25, where: { YieldType: 'YIELD_GOLD' }, hint: 'child:Process_ProductionYields', shown: 'Wealth: 25 Gold' },
  { table: 'Process_ProductionYields', type: 'PROCESS_RESEARCH', column: 'Yield', value: 25, where: { YieldType: 'YIELD_SCIENCE' }, hint: 'child:Process_ProductionYields', shown: 'Research: 25 Science' },
  { table: 'Process_Flavors', type: 'PROCESS_WEALTH', column: 'Flavor', value: 5, where: { FlavorType: 'FLAVOR_GOLD' }, hint: 'child:Process_Flavors', shown: '5 for gold' },
  { table: 'Process_Flavors', type: 'PROCESS_WEALTH', column: 'Flavor', value: 5, where: { FlavorType: 'FLAVOR_DIPLOMACY' }, hint: 'child:Process_Flavors', shown: '5 for diplomacy' },
];
