/**
 * Facts about the game's policy branches that the game's code fixes
 * (docs/reference/game-code/policy-branches.md): which three
 * are the ideologies, the branch columns a change never offers, and what a
 * branch ends with across a mod ({@link branchEnds}). It imports only the
 * generated base rows, so the tweak areas (./tweaks.ts), the list specs, the
 * table fields and validation can all read it without a load-order cycle.
 */

import type { ModProject, TweakComponent } from '../types';
import { BASE_MAIN } from './baseRows.generated';
import { isTweak } from '../types';
import { written as set } from '../cells';

/** The game's three ideologies: the game's code names them (PostDefines), and only they are chosen on the ideology screen. */
export const IDEOLOGIES: readonly string[] = ['POLICY_BRANCH_FREEDOM', 'POLICY_BRANCH_ORDER', 'POLICY_BRANCH_AUTOCRACY'];


/** Whether a branch is one of the three ideologies. */
export const isIdeology = (type: string | undefined): boolean => !!type && IDEOLOGIES.includes(type);

/** The branch columns a change never offers, with why (B4-B7, B13; the policy screen reads Title and Help). */
export const POLICY_BRANCH_HIDDEN: { column: string; reason: string }[] = [
  {
    column: 'PurchaseByLevel',
    reason: 'It is what makes a branch an ideology (tenets in tiers, chosen on the ideology screen); changing it would turn an ordinary branch into an ideology or back, and the game’s code names the three ideologies.',
  },
  { column: 'Civilopedia', reason: 'Empty on every branch of the game; the game’s code never uses it.' },
  { column: 'Strategy', reason: 'Empty on every branch of the game; the game’s code never uses it.' },
];

/** Every branch of the game, in its order (the policy screen places a branch by its ID). */
export const GAME_BRANCHES: readonly string[] = Object.keys(BASE_MAIN.PolicyBranchTypes?.rows ?? {});


/** This mod's changes to a game branch, in the order they are written (a later one wins). */
function branchChangesOf(project: ModProject | undefined, branch: string): TweakComponent[] {
  return (project?.components ?? []).filter((c): c is TweakComponent => isTweak(c) && c.area === 'policyBranch' && c.row.existing === branch);
}

/**
 * The value a branch ends with in a column of its row: `self`'s own when it is
 * a change to that branch and sets it, else the last change of this mod that
 * sets it, else the game's. The one answer for the list's checks and validation.
 */
export function branchEnds(project: ModProject | undefined, branch: string, column: string, self?: TweakComponent): unknown {
  if (self && self.row.existing === branch && set(self.columns[column])) return self.columns[column];
  const changed = branchChangesOf(project, branch)
    .map((c) => c.columns[column])
    .filter(set);
  if (changed.length > 0) return changed[changed.length - 1];
  const base = BASE_MAIN.PolicyBranchTypes;
  return base?.rows[branch]?.[column] ?? base?.usual[column];
}
