// @vitest-environment jsdom
import { act } from "react";
import { buttonByText, click, mountApp, typeInto } from "./support/renderer";
import { expect, it } from 'vitest';
import { newCivilization, newPolicy, newProject, newTweak } from '../src/core/factory';
import { isGameplayRule, type GameplayRule } from '../src/core/gameplay';
import { gameplayIssues, openEffects } from './support/gameplayIssues';
import { gameplayOutput } from '../src/core/generate/gameplay';
import { loadProject } from '../src/core/migrate';
import { startingPolicies } from '../src/core/policyRules';
import { referencesTo } from '../src/core/referenceList';

function setup() {
  const project = newProject('Policy test', 'Author');
  const civ = newCivilization('Test');
  const rules: GameplayRule[] = [
    { id: 'start', kind: 'startPolicy', policyRef: 'POLICY_ARISTOCRACY' },
    { id: 'open', kind: 'branch', milestone: 'open', branchType: 'any', branchReward: 'culture', branchCulture: 12 },
    { id: 'finish', kind: 'branch', milestone: 'complete', branchType: 'POLICY_BRANCH_TRADITION', branchReward: 'resistance', branchCulture: 1 },
    { id: 'adopt', kind: 'policy', source: 'fixed', amount: 7, scope: 'all' },
  ];
  civ.ext.gameplayRules = rules;
  project.components.push(civ);
  return { project, rules };
}

it('separates opening, completing the adopted policy’s own branch, and ordinary adoption', () => {
  const { project } = setup();
  const script = String(gameplayOutput(loadProject(JSON.parse(JSON.stringify(project)))).files[0]!.content);
  expect(script).toContain('PlayerAdoptPolicyBranch.Add(function(id, branch)');
  expect(script).toContain('row.PolicyBranchType');
  expect(script).toContain('p:IsPolicyBranchFinished(branch)');
  expect(script).toContain('first("open", id, branch)');
  expect(script).toContain('first("finish", id, branch)');
  expect(script).toContain('city:ChangeResistanceTurns(-turns)');
  expect(script).toContain('c:ChangeProduction(amount)');
  expect(script).toContain('Game.GetElapsedGameTurns() ~= 0');
  expect(script).toContain('if p and not p:HasPolicy(policy) then');
  expect(script).toContain('p:SetHasPolicy(policy, true)');
  expect(script).not.toMatch(/FreePolicies|POLICY_BRANCH_FREEDOM/);
});

it('resolves project policies after rename and blocks deleted targets and inherited free choices', () => {
  const { project, rules } = setup();
  const policy = newPolicy('Local');
  project.components.push(policy);
  const ref = 'project:' + policy.id;
  rules.splice(0, rules.length, { id: 'gift', kind: 'startPolicy', policyRef: ref });
  expect(referencesTo(project, policy).some(r => r.where === 'Effects during play')).toBe(true);
  policy.name = 'Renamed';
  const script = String(gameplayOutput(project).files[0]!.content);
  expect(script).toContain('RENAMED');
  expect(script).not.toContain('Modding.OpenSaveData()'); // having the policy is the mark
  project.components.push({ ...newTweak(), area: 'policy', row: { existing: policy.row.new }, columns: { NumFreePolicies: 1 } });
  expect(startingPolicies(project).some(p => p.value === ref)).toBe(false);
  expect(gameplayOutput(project).files).toHaveLength(0);
  project.components.splice(1);
  expect(gameplayIssues(project)[0]?.field).toBe('ext.gameplayRules.startPolicy.policyRef');
});

it('rejects unsafe values, duplicates, openers and ideology branches', () => {
  const { project, rules } = setup();
  expect(isGameplayRule({ ...rules[0], policyRef: null })).toBe(false);
  Object.assign(rules[1]!, { milestone: 'other' });
  expect(gameplayIssues(project).map(i => i.field)).toEqual(['ext.gameplayRules.branch.milestone']);
  Object.assign(rules[1]!, { milestone: 'open' });
  rules.push({ id: 'second', kind: 'startPolicy', policyRef: 'POLICY_ARISTOCRACY' });
  expect(gameplayIssues(project)[0]?.message).toMatch(/already given at the start/);
  rules.pop();
  for (const policyRef of ['POLICY_TRADITION', 'POLICY_LIBERTY_FINISHER', 'POLICY_CITIZENSHIP', 'bad"']) {
    rules[0] = { id: 'start', kind: 'startPolicy', policyRef };
    expect(gameplayOutput(project).files).toHaveLength(0);
  }
  rules.shift();
  Object.assign(rules[0]!, { branchCulture: -1, branchType: 'POLICY_BRANCH_ORDER' });
  expect(gameplayIssues(project)).toHaveLength(2);
});

it('edits the branch reward and selects a project policy in the civilization editor', async () => {
  const { project } = setup();
  project.components.push(newPolicy('Local customs'));
  const root = await mountApp(project);
  await click(buttonByText(root.querySelector('.fc-side')!, /Test/)!);
  await click(buttonByText(root, /^Unique ability/)!);
  const controls = await openEffects(root);
  const [gift, branch] = controls.querySelectorAll('fieldset.fc-fold');
  await typeInto(gift!.querySelector('input')!, 'Local customs');
  await act(async () => {
    gift!.querySelector('[role="option"]')!.dispatchEvent(new MouseEvent('click', { bubbles: true }));
  });
  expect(gift!.querySelector('[aria-live]')?.textContent).toContain('Local customs');
  for (const value of ['complete', 'resistance']) {
    const select = branch!.querySelector<HTMLOptionElement>(`option[value="${value}"]`)!.closest('select')!;
    await act(async () => {
      select.value = value;
      select.dispatchEvent(new Event('change', { bubbles: true }));
    });
  }
  expect(branch!.textContent).toContain('complete each social policy branch, end resistance');
  await click(controls.querySelector('[aria-label^="Remove the effect"]')!);
  expect(controls.textContent).not.toContain('Local customs');
});
