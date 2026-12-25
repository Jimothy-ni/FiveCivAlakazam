/**
 * The PolicyBranchTypes table's friendly fields, for a
 * change to one of the game's twelve policy branches and ideologies. 5CAM makes
 * no new branch: the game's own policy screen has nine fixed branch buttons
 * placed by ID and draws policies only for the nine base branch names, so a new
 * branch could never be seen or opened by a player
 * (docs/reference/game-code/policy-branches.md, Part 2 of the policy screen).
 *
 * Every hint is from the game's code (policy-branches.md, B1-B19 and Part 2 of
 * PolicyBranch_Disables); every example it gives is in CITED. The columns a
 * change never offers are in `hidden` with the reason.
 */

import { britishSpelling } from '../civ5data';
import { DB_POLICIES } from '../civ5db.generated';
import { TAB_NAMES } from '../../vocabulary';
import type { CitedValue, ColumnChoices, TableFields } from './types';
import { f, n, pick } from './build';
import { ERAS } from './choices';
import { POLICY_BRANCH_HIDDEN } from '../policyBranchRules';

/** The editor's tab ids, in order. */
const POLICY_BRANCH_TABS = { basics: 'basics', closes: 'closes', ai: 'ai' } as const;

/**
 * The game's policies with no branch of their own: the opening and finishing
 * bonuses of the nine ordinary branches. This mod's own policies are offered
 * too; validation refuses one that has a branch.
 */
const BRANCHLESS_POLICIES: ColumnChoices = {
  groups: [
    {
      label: 'Opening bonuses',
      options: DB_POLICIES.filter((p) => p.branch === null && !p.type.endsWith('_FINISHER')).map((p) => ({ value: p.type, label: `${britishSpelling(p.label)} opening bonus` })),
    },
    {
      label: 'Finishing bonuses',
      options: DB_POLICIES.filter((p) => p.branch === null && p.type.endsWith('_FINISHER')).map((p) => ({
        value: p.type,
        label: `${britishSpelling(p.label).replace(/ Finisher$/, '')} finishing bonus`,
      })),
    },
  ],
  projectPolicies: true,
};

export const POLICY_BRANCHES_FIELDS: TableFields = {
  // Its leader title is a text of a change, as its name and help are.
  featured: ['ID', 'Type', 'Description', 'Help', 'Title'],
  hidden: POLICY_BRANCH_HIDDEN,
  tabs: [
    { id: POLICY_BRANCH_TABS.basics, label: TAB_NAMES.basics },
    { id: POLICY_BRANCH_TABS.closes, label: 'Closing other branches' },
    { id: POLICY_BRANCH_TABS.ai, label: 'Computer players' },
  ],
  groups: [
    {
      id: 'opening',
      label: 'Opening it',
      tab: POLICY_BRANCH_TABS.basics,
      fold: 'open',
      texts: [
        { ...pick(
          'EraPrereq',
          'Era needed',
          'A branch: the era its team must have reached before it can be opened.\nPatronage: Classical, Rationalism: Renaissance; Tradition, Liberty, Honor and Piety have none, so they can be opened from the start. The free policies below are given only when this era is no earlier than the era the game started in, so a branch with no era never gives them: choose Ancient to open it from the start and keep them. An ideology: this does not change when it can be chosen (that is on reaching the Modern era, or on building 3 Factories); it only decides whether its free tenets are given.',
          ERAS
        ), requiredWhy: 'choose Ancient for a branch open from the start: the game gives a branch’s free policies only when it needs an era' },
      ],
      numbers: [
        n(
          'FirstAdopterFreePolicies',
          'Free policies for the first to open it',
          'Given to the first major civilization to open it (counted among those that have it open now).\nAn ideology gives free tenets: Freedom, Order and Autocracy give 2. An ordinary branch gives free policies, and the first one pays for opening the branch itself: 1 opens it for free, 2 opens it and gives one more. Needs an era above. Keep it small.',
          0
        ),
        n('SecondAdopterFreePolicies', 'Free policies for the second to open it', 'The same for the second major civilization to open it. Freedom, Order and Autocracy give 1.', 0),
      ],
      flags: [
        f(
          'LockedWithoutReligion',
          'Cannot be opened in a game without religion',
          'Yes: in a game started without religion, no player can open it. Piety has it. It does nothing on an ideology.'
        ),
      ],
      flagsHeading: 'Games without religion',
    },
    {
      id: 'bonuses',
      label: 'Opening and finishing bonus',
      tab: POLICY_BRANCH_TABS.basics,
      fold: 'open',
      intro:
        'The bonus is a policy with no branch of its own: what it gives is set on that policy, so change it there (“Social policy”).\nThe policy screen never shows the bonus policy itself, only the branch’s description: after changing a bonus, write a new description so players see it.',
      texts: [
        {
          ...pick(
            'FreePolicy',
            'Opening bonus',
            'What a player gets for opening the branch. Every ordinary branch needs one.\nIt is a policy and counts as an adopted one, so the next policy costs more. Tradition: Tradition opening bonus. An ideology never gives one: it is chosen, not opened.',
            BRANCHLESS_POLICIES
          ),
          requiredWhy:
            'every ordinary branch needs an opening bonus: with none, opening it costs culture and gives nothing, and computer players choose badly',
        },
        pick(
          'FreeFinishingPolicy',
          'Finishing bonus',
          'What a player gets for adopting every policy of the branch. “None”: nothing.\nIt is a policy, but does not make the next policy cost more. Tradition: Tradition finishing bonus. With “None” the branch still counts as finished.',
          BRANCHLESS_POLICIES,
          'None: no finishing bonus'
        ),
      ],
    },
    {
      id: 'exclusive',
      label: 'Computer players and closed branches',
      tab: POLICY_BRANCH_TABS.closes,
      fold: 'open',
      intro: 'Computer players ignore “Opening it closes these branches” when they choose a branch. This setting is how they keep apart.',
      flags: [
        f(
          'AIMutuallyExclusive',
          'Computer players open only one of these',
          'Yes: a computer player opens only one of the branches with Yes here. People are not limited.\nIt is one group for the whole game, not pairs. Turn it on for every branch that closes another, and only for one group. No branch of the game has it.'
        ),
      ],
      flagsHeading: 'Computer players',
    },
    {
      id: 'ai',
      label: 'Computer players open it last when',
      tab: POLICY_BRANCH_TABS.ai,
      fold: 'open',
      intro: 'Only computer players: in a game set up like this they open it only when nothing else is left.\nPlayers are not affected, and an ideology is never chosen this way.',
      flags: [
        f('AIDelayNoReligion', 'Religion is switched off', 'Piety has it.'),
        f('AIDelayNoCulture', 'Policies are switched off', 'The game option that turns social policies off. No branch of the game has it.'),
        f('AIDelayNoCityStates', 'There are no city-states', 'When the game has never had a city-state. Patronage has it.'),
        f('AIDelayNoScience', 'Science is switched off', 'Rationalism has it, and the three ideologies.'),
      ],
      flagsHeading: 'When',
    },
  ],
};

/** Base values the hints above cite (checked by tests/cited-values.test.ts). */
export const CITED: CitedValue[] = [
  { table: 'PolicyBranchTypes', type: 'POLICY_BRANCH_PATRONAGE', column: 'EraPrereq', value: 'ERA_CLASSICAL' },
  { table: 'PolicyBranchTypes', type: 'POLICY_BRANCH_RATIONALISM', column: 'EraPrereq', value: 'ERA_RENAISSANCE' },
  { table: 'PolicyBranchTypes', type: 'POLICY_BRANCH_TRADITION', column: 'EraPrereq', value: '' },
  { table: 'PolicyBranchTypes', type: 'POLICY_BRANCH_PIETY', column: 'EraPrereq', value: '' },
  { table: 'PolicyBranchTypes', type: 'POLICY_BRANCH_FREEDOM', column: 'FirstAdopterFreePolicies', value: 2, hint: 'column:PolicyBranchTypes.FirstAdopterFreePolicies', shown: 'give 2' },
  { table: 'PolicyBranchTypes', type: 'POLICY_BRANCH_ORDER', column: 'FirstAdopterFreePolicies', value: 2 },
  { table: 'PolicyBranchTypes', type: 'POLICY_BRANCH_AUTOCRACY', column: 'SecondAdopterFreePolicies', value: 1, hint: 'column:PolicyBranchTypes.SecondAdopterFreePolicies', shown: 'give 1' },
  { table: 'PolicyBranchTypes', type: 'POLICY_BRANCH_TRADITION', column: 'FirstAdopterFreePolicies', value: 0 },
  { table: 'PolicyBranchTypes', type: 'POLICY_BRANCH_PIETY', column: 'LockedWithoutReligion', value: 1 },
  { table: 'PolicyBranchTypes', type: 'POLICY_BRANCH_TRADITION', column: 'FreePolicy', value: 'POLICY_TRADITION' },
  { table: 'PolicyBranchTypes', type: 'POLICY_BRANCH_TRADITION', column: 'FreeFinishingPolicy', value: 'POLICY_TRADITION_FINISHER' },
  { table: 'PolicyBranchTypes', type: 'POLICY_BRANCH_FREEDOM', column: 'FreePolicy', value: '' },
  { table: 'PolicyBranchTypes', type: 'POLICY_BRANCH_TRADITION', column: 'AIMutuallyExclusive', value: 0 },
  { table: 'PolicyBranchTypes', type: 'POLICY_BRANCH_PIETY', column: 'AIDelayNoReligion', value: 1 },
  { table: 'PolicyBranchTypes', type: 'POLICY_BRANCH_PATRONAGE', column: 'AIDelayNoCityStates', value: 1 },
  { table: 'PolicyBranchTypes', type: 'POLICY_BRANCH_RATIONALISM', column: 'AIDelayNoScience', value: 1 },
  { table: 'PolicyBranchTypes', type: 'POLICY_BRANCH_FREEDOM', column: 'AIDelayNoScience', value: 1 },
  { table: 'Defines', type: 'SWITCH_POLICY_BRANCHES_ANARCHY_TURNS', column: 'Value', value: 2 },
  { table: 'Buildings', type: 'BUILDING_FACTORY', column: 'XBuiltTriggersIdeologyChoice', value: 3, hint: 'column:PolicyBranchTypes.EraPrereq', shown: '3 Factories' },
];
