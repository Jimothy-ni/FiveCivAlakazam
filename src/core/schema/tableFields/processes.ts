/**
 * The Processes table's friendly fields: a city focus,
 * like Wealth or Research, is what a city works on instead of building
 * something, turning a share of its production into a yield. Its one box is the
 * technology that unlocks it; its share of production and its AI wishes are
 * lists (../childTables/processes.ts). Every hint is from the game's code
 * (docs/reference/game-code/religions-great-works-routes.md, Part 9); every example it
 * gives is in CITED.
 */

import { TAB_NAMES } from '../../vocabulary';
import type { CitedValue, TableFields } from './types';
import { pick } from './build';
import { TECHS } from './choices';

/** The editor's tab ids, in order: everything is on Basics. */
const PROCESS_TABS = { basics: 'basics' } as const;

export const PROCESSES_FIELDS: TableFields = {
  featured: ['ID', 'Type', 'Description', 'Help', 'IconAtlas', 'PortraitIndex'],
  hidden: [{ column: 'Strategy', reason: /* docs/reference/game-code/religions-great-works-routes.md, Left out */ 'Its advice text: the game stores it but no screen shows it for a city focus; 5CAM writes it from the help text.' }],
  tabs: [{ id: PROCESS_TABS.basics, label: TAB_NAMES.basics }],
  groups: [
    {
      id: 'tech',
      label: 'When it can be chosen',
      tab: PROCESS_TABS.basics,
      fold: 'open',
      texts: [
        {
          ...pick(
            'TechPrereq',
            'Technology needed',
            'A city can work on it once its team has this technology; the technology tree shows it there.\nWealth needs Guilds, Research needs Education.',
            TECHS
          ),
          requiredWhy: 'with no technology every city could work on it from the first turn, which no city focus of the game allows',
        },
      ],
    },
  ],
};

/** Base values the hints above cite (checked by tests/cited-values.test.ts). */
export const CITED: CitedValue[] = [
  { table: 'Processes', type: 'PROCESS_WEALTH', column: 'TechPrereq', value: 'TECH_GUILDS' },
  { table: 'Processes', type: 'PROCESS_RESEARCH', column: 'TechPrereq', value: 'TECH_EDUCATION' },
];
