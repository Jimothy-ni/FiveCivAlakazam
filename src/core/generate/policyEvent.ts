import { socialBranches, startingPolicies, type PolicyEffect } from '../policyRules';
import type { ModProject } from '../types';

export function policyEvent(project: ModProject, r: PolicyEffect & { id: string }, quote: (s: string) => string) {
  const key = quote(r.id);
  if (r.kind === 'startPolicy') {
    const policy = startingPolicies(project).find(x => x.value === r.policyRef)!.type!;
    // SetHasPolicy processes intrinsic effects but BNW only raises PlayerAdoptPolicy
    // through doAdoptPolicy. Never touch the player's outstanding/free-ever counters. No mark in the save: having the
    // policy is the mark, and one kept there might outlive "Restart Game" (resourceScatter.ts).
    return `Events.SequenceGameInitComplete.Add(function()
  if Game.GetElapsedGameTurns() ~= 0 then return end
  local policy = GameInfoTypes[${quote(policy)}]
  if not policy then return end
  for id = 0, GameDefines.MAX_MAJOR_CIVS - 1 do
    local p = eligible(id)
    if p and not p:HasPolicy(policy) then
      p:SetHasPolicy(policy, true)
    end
  end
end)`;
  }
  const open = r.milestone === 'open';
  const selected = socialBranches.filter(b => r.branchType === 'any' || b.value === r.branchType);
  const matches = selected.map(b => 'branch == GameInfoTypes[' + quote(b.value) + ']').join(' or ');
  // Check only the branch of this adoption. Scanning every completed branch
  // would back-pay old milestones on the next unrelated adoption.
  return `GameEvents.${open ? 'PlayerAdoptPolicyBranch.Add(function(id, branch)' : 'PlayerAdoptPolicy.Add(function(id, policy)'}
  local p = eligible(id)
  if not p then return end
  ${open ? '' : `local row = GameInfo.Policies[policy]
  local branch = row and row.PolicyBranchType and GameInfoTypes[row.PolicyBranchType]
  `}if not branch or not (${matches}) then return end
  if not p:IsPolicyBranchUnlocked(branch)${open ? '' : ' or not p:IsPolicyBranchFinished(branch)'} then return end
  if not first(${key}, id, branch) then return end
  ${r.branchReward === 'culture' ? `p:ChangeJONSCulture(${r.branchCulture})` : `for city in p:Cities() do
    local turns = city:GetResistanceTurns()
    if turns > 0 then city:ChangeResistanceTurns(-turns) end
  end`}
end)`;
}
