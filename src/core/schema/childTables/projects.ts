/**
 * A project's lists, worded from the game's code
 * (docs/reference/game-code/projects.md, Part 2: PF, PP, PR). A new
 * project keeps its base's rows of all three (src/core/schema/cloneCoverage.ts);
 * the victory list (Project_VictoryThresholds) is never kept or offered, for the
 * reason given there.
 */

import { WORDS } from '../../vocabulary';
import type { CitedValue } from '../tableFields/types';
import { PROJECTS, RESOURCES } from '../tableFields/choices';
import type { ChildTableSpecPatch } from './types';

export const CHILD_TABLES: ChildTableSpecPatch[] = [
  {
    table: 'Project_Prereqs',
    add: 'Add a project',
    label: 'Projects needed first',
    hint: 'The team must have finished this many of each. Asking for more than a team can build makes it impossible.\nUntil then it shows but cannot be started. Two projects needing each other can never be built either. Each spaceship part needs 1 Apollo Program.',
    columns: [
      { column: 'PrereqProjectType', label: 'Project', kind: 'ref', ref: PROJECTS, refTable: 'Projects' },
      { column: 'AmountNeeded', label: 'How many', kind: 'number', min: 1, gameDefault: 1 },
    ],
    describe: (row, value) => `${value('PrereqProjectType')} ×${Number(row.AmountNeeded ?? 1)}`,
  },
  {
    table: 'Project_ResourceQuantityRequirements',
    add: 'Add a resource',
    label: 'Resources it uses up',
    hint: 'The player needs twice this many free, and every player of the team loses this many for good.\nTwice as many are needed because the project holds them while it is built, and the game still asks for as many again. They are lost when it is finished, as if a unit that never dies used them. No project of the game uses it.',
    columns: [
      { column: 'ResourceType', label: 'Resource', kind: 'ref', ref: RESOURCES, refTable: 'Resources' },
      { column: 'Quantity', label: 'How many', kind: 'number', min: 1, required: true },
    ],
    describe: (row, value) => `Uses up ${Number(row.Quantity ?? 0)} ${value('ResourceType')}`,
  },
  {
    table: 'Project_Flavors',
    add: 'Add a goal',
    label: WORDS.aiWants,
    hint: 'With none, they almost never build it; with much and no limit, again and again.\nThey weigh each of their goals. The Apollo Program: 250 for the spaceship. A new project starts at 0 there, so computer players do not rush it.',
  },
];

/** Base values the hints above cite (checked by tests/cited-values.test.ts). */
export const CITED: CitedValue[] = [
  { table: 'Project_Prereqs', type: 'PROJECT_SS_COCKPIT', column: 'PrereqProjectType', value: 'PROJECT_APOLLO_PROGRAM' },
  { table: 'Project_Prereqs', type: 'PROJECT_SS_COCKPIT', column: 'AmountNeeded', value: 1, hint: 'child:Project_Prereqs' },
  { table: 'Project_Flavors', type: 'PROJECT_APOLLO_PROGRAM', column: 'Flavor', value: 250, where: { FlavorType: 'FLAVOR_SPACESHIP' }, hint: 'child:Project_Flavors' },
];
