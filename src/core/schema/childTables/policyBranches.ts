/**
 * The list of a game policy branch: the branches that
 * opening it closes (PolicyBranch_Disables). Only a change to the game edits it
 * (tweak area 'policyBranch'; 5CAM makes no new branch), so `kinds` is empty and
 * tweaks.ts adds 'tweak'. How the game applies it is in
 * docs/reference/game-code/policy-branches.md, Part 2 of PolicyBranch_Disables
 * (CvPlayerPolicies::DoSwitchToPolicyBranch, SetPolicyBranchBlocked):
 * - opening a branch switches off ("blocks") every branch it closes, open or not;
 *   the player keeps its policies, most of whose effects stop (the game's code
 *   still counts some of its finishing bonus: B10's blocking quirk);
 * - opening a closed branch is still allowed: it costs 2 turns of anarchy and
 *   switches the other off instead; the policy screen asks first;
 * - the switch back only re-closes through the switched-to branch's own rows,
 *   so a row written one way leaves both branches working: the list is
 *   `twoWay`, and the generator writes the mirrored row;
 * - computer players ignore it when choosing a branch (they keep apart only
 *   through AIMutuallyExclusive, one group for the whole game);
 * - the ideologies are kept apart by their own rules, and are never opened the
 *   way this list switches branches.
 */

import { britishSpelling } from '../civ5data';
import { DB_POLICY_BRANCHES } from '../civ5db.generated';
import { branchEnds, isIdeology } from '../policyBranchRules';
import type { ColumnChoices } from '../tableFields/types';
import type { ChildRow } from '../../types';
import type { ChildTableSpecPatch, NeededContext } from './types';
import { isTweak } from '../../types';
import { isYes } from '../../yes';

/** The nine ordinary branches: the only ones a branch may close. */
const ORDINARY_BRANCHES: ColumnChoices = {
  options: DB_POLICY_BRANCHES.filter((b) => !isIdeology(b.type)).map((b) => ({ value: b.type, label: britishSpelling(b.label) })),
};
const branchName = (type: string) => DB_POLICY_BRANCHES.find((b) => b.type === type)?.label ?? type;

/** The value a branch ends with across this mod (policyBranchRules: the one answer). */
const branchEndsFor = (item: NeededContext, branch: string, column: string) =>
  branchEnds(item.project, branch, column, isTweak(item.component) ? item.component : undefined);


/** The branches another change of this mod closes with this one: their rows are written both ways, so this branch closes them too. */
function closedFromElsewhere(item: NeededContext): string[] {
  const own = item.ownType;
  if (!own) return [];
  return (item.project?.components ?? [])
    .filter((c) => c !== item.component && isTweak(c) && c.area === 'policyBranch' && c.row.existing && c.row.existing !== own)
    .filter((c) => (c.lists?.PolicyBranch_Disables?.added ?? []).some((r: ChildRow) => r.PolicyBranchDisable === own))
    .map((c) => (isTweak(c) ? c.row.existing : ''));
}

export const CHILD_TABLES: ChildTableSpecPatch[] = [
  {
    table: 'PolicyBranch_Disables',
    add: 'Add a branch',
    parent: 'PolicyBranchType',
    kinds: [],
    key: ['PolicyBranchDisable'],
    role: 'effect',
    label: 'Opening it closes these branches',
    hint:
      'The player keeps their policies, but most of their effects stop. Computer players ignore this list.\nSome of its finishing bonus still counts. A player may still open a closed branch later; that costs 2 turns of anarchy and switches this one off instead. Each entry is written both ways (opening that branch closes this one too); written one way only, switching back would leave both working. For computer players, turn on “Computer players open only one of these” for every branch here. No branch of the game closes another.',
    columns: [{ column: 'PolicyBranchDisable', label: 'Branch', kind: 'ref', ref: ORDINARY_BRANCHES, refTable: 'PolicyBranchTypes', required: true }],
    twoWay: { column: 'PolicyBranchDisable', note: 'Written both ways: the same for the other branch, which closes or no longer closes this one.' },
    describe: (_row, value) => value('PolicyBranchDisable'),
    rowError: (row, item) => {
      if (isIdeology(item.ownType)) {
        return `${branchName(item.ownType!)} is an ideology: the ideologies already exclude each other by their own rule, and are chosen on the ideology screen, never opened the way this list switches branches. Remove the entry.`;
      }
      const other = String(row.PolicyBranchDisable ?? '');
      if (isIdeology(other)) {
        return `${branchName(other)} is an ideology: the ideologies are chosen on the ideology screen, never opened the way this list switches branches, so closing one could leave its tenets switched off with no way back. Choose an ordinary branch.`;
      }
      return undefined;
    },
    rowWarning: (row, item) => {
      const other = String(row.PolicyBranchDisable ?? '');
      if (!other || isIdeology(other) || isIdeology(item.ownType) || other === item.ownType) return undefined;
      const missing = [item.ownType!, other].filter((b) => !isYes(branchEndsFor(item, b, 'AIMutuallyExclusive')));
      if (missing.length === 0) return undefined;
      return `computer players ignore this list, so they may open ${branchName(other)} anyway, take 2 turns of anarchy and lose this branch’s effects, and they never switch back. Turn on “Computer players open only one of these” (Closing other branches) for ${missing.map(branchName).join(' and ')}.`;
    },
    neededWhen: {
      column: 'AIMutuallyExclusive',
      // A branch that another change of this mod closes is in the group through that change's rows.
      when: (item) => !isIdeology(item.ownType) && closedFromElsewhere(item).length === 0,
      why: 'it closes no branch, so “Computer players open only one of these” only stops computer players from mixing branches that players may mix. Add the branches it closes, or turn it off.',
    },
  },
];
