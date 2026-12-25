import { normalizeTypePrefix } from './ids';
import { gameRowView, itemView, viewContext } from './itemView';
import { DB_POLICIES, DB_POLICY_BRANCHES } from './schema/civ5db.generated';
import { branchEnds, isIdeology } from './schema/policyBranchRules';
import { isNew, type ModProject } from './types';

export type PolicyEffect =
  | { kind: 'branch'; milestone: 'open' | 'complete'; branchType: string; branchReward: 'culture' | 'resistance'; branchCulture: number }
  | { kind: 'startPolicy'; policyRef: string };

export const socialBranches = DB_POLICY_BRANCHES.filter(b => !isIdeology(b.type))
  .map(b => ({ value: b.type, label: b.label }));

export function startingPolicies(project: ModProject) {
  const views = viewContext(project, normalizeTypePrefix(project.properties.typePrefix));
  const ends = new Set(DB_POLICY_BRANCHES.flatMap(b =>
    ['FreePolicy', 'FreeFinishingPolicy'].map(col => branchEnds(project, b.type, col))));
  const choices = [
    ...DB_POLICIES.map(p => ({ value: p.type, label: p.label, view: gameRowView('policy', p.type, views) })),
    ...project.components.filter(c => isNew(c, 'policy')).map(c =>
      ({ value: 'project:' + c.id, label: c.name + ' (this mod)', view: itemView(c, views) })),
  ];
  return choices.filter(({ view }) => !ends.has(view.ownType) &&
    !isIdeology(String(view.get('PolicyBranchType'))) && !Number(view.get('NumFreePolicies')) &&
    // BNW marks these spent even if no capital exists yet.
    !Number(view.get('IncludesOneShotFreeUnits')))
    .map(({ value, label, view }) => ({ value, label, type: view.ownType }));
}

export function describePolicyEffect(project: ModProject, r: PolicyEffect) {
  if (r.kind === 'startPolicy') {
    const policy = startingPolicies(project).find(p => p.value === r.policyRef);
    return `Start with ${policy?.label ?? 'a selected policy'}. It does not matter which policies it normally needs, and it can make later policies cost more. It does not open its branch, and it does not give what adopting it would give once. Having every policy of the branch still gives the branch’s finishing bonus.`;
  }
  const branch = socialBranches.find(b => b.value === r.branchType)?.label ?? 'each social policy branch';
  const reward = r.branchReward === 'culture' ? `gain ${r.branchCulture} Culture` : 'end resistance in all owned cities';
  return `When you ${r.milestone} ${branch}, ${reward} once per branch.`;
}
