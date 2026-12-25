/**
 * The game's policies and branches by name, and the squares of a branch panel in
 * the unchanged game. Where a policy ends up in this mod is ../policySquares.ts.
 */

import { DB_POLICIES, DB_POLICY_BRANCHES } from './civ5db.generated';
import { baseRow } from './baseRows';

const POLICY = new Map(DB_POLICIES.map((p) => [p.type, p]));
const BRANCH_LABEL = new Map(DB_POLICY_BRANCHES.map((b) => [b.type, b.label]));

/** A game policy's name in words. */
export function policyLabel(type: string): string {
  return POLICY.get(type)?.label ?? type;
}

/** A branch's name in words ("Liberty"). */
export function branchLabel(type: string): string {
  return BRANCH_LABEL.get(type) ?? type;
}

/** Whether a branch is an ideology (Freedom, Order, Autocracy): its tenets have a tier, not a square. */
export { isIdeology } from './policyBranchRules';

/** The game policies of a branch, with their squares. */
function branchPolicies(branch: string): { type: string; label: string; gridX: number; gridY: number }[] {
  return DB_POLICIES.filter((p) => p.branch === branch).map((p) => {
    const row = baseRow('Policies', p.type);
    return { type: p.type, label: p.label, gridX: Number(row?.GridX ?? 0), gridY: Number(row?.GridY ?? 0) };
  });
}

/** The game policy on a square of a branch panel, if any. */
function policyAt(branch: string, gridX: number, gridY: number): string | undefined {
  return branchPolicies(branch).find((p) => p.gridX === gridX && p.gridY === gridY)?.type;
}

/**
 * The first free square of a branch panel (rows 1 to 3, columns 1 to 5, top left first), for a new policy. `taken`: every
 * square ("x,y") held on it as the mod leaves the branch; the game's own when not given.
 */
export function freePolicySquare(branch: string, taken?: ReadonlySet<string>): { gridX: number; gridY: number } | undefined {
  for (let y = 1; y <= 3; y++) for (let x = 1; x <= 5; x++) if (!(taken ? taken.has(`${x},${y}`) : policyAt(branch, x, y))) return { gridX: x, gridY: y };
  return undefined;
}
