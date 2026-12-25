// @vitest-environment jsdom
/**
 * The policy editor: five tabs; Branch, place and Requires on Basics; effects
 * as rows under What it gives; how much the AI wants it under More settings;
 * openers and finishers last in Based on. The SQL on the real tables is in
 * tests/techs-eras-cloned-core.test.ts.
 */
import { describe, it, expect } from 'vitest';
import { newPolicy, newProject } from '../src/core/factory';
import { validateProject } from '../src/core/validate';
import type { PolicyComponent } from '../src/core/types';
import { tweakTargetInfo } from '../src/core/schema/tweaks';
import { hooks } from '../src/renderer/src/editors/cloned/policy';
import type { HookProps } from '../src/renderer/src/editors/hooks';
import { chooseOption } from './support/renderer';
import { field, mountOn, pickOption, savedComponent, tab, tabNames } from './support/clonedEditor';

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

const policy = (name: string, base: string): PolicyComponent => ({ ...newPolicy(name), row: { new: base }, columns: {} });

describe('the policy editor', () => {
  it('a new policy opens on a free square of its branch, with no warning', () => {
    const p = newProject('P5', 'T');
    const pol = newPolicy('Fresh');
    p.components.push(pol);
    expect(pol.columns).toEqual({ GridX: 2, GridY: 1 });
    expect(validateProject(p).filter((i) => i.componentId === pol.id && !i.todo)).toEqual([]);
  });

  it('has five tabs by goal', async () => {
    const { c } = await mountOn([policy('Court Ritual', 'POLICY_ARISTOCRACY')], 'Court Ritual');
    expect(tabNames(c)).toEqual(['Basics', 'What it gives', 'City-states and spies', 'Text and art', 'More settings']);
  });

  it('Branch is on Basics, keeping the base’s; the square says who holds it', async () => {
    const { c, saveProject } = await mountOn([policy('Court Ritual', 'POLICY_ARISTOCRACY')], 'Court Ritual');
    const branch = field(c, 'PolicyBranchType')!.querySelector<HTMLInputElement>('[role="combobox"]')!;
    expect(branch.value).toBe('Keep (Tradition)');
    expect(c.querySelector('.editor')!.textContent).toMatch(/Taken by Aristocracy/);
    expect(field(c, 'GridX')!.querySelector('input')!.placeholder).toBe('Keep (1)');
    await pickOption(branch, 'Liberty');
    expect((await savedComponent<PolicyComponent>(saveProject, 'Court Ritual')).columns.PolicyBranchType).toBe('POLICY_BRANCH_LIBERTY');
    // Column 1, row 1 of the Liberty panel is Republic's.
    expect(c.querySelector('.editor')!.textContent).toMatch(/Taken by Republic/);
  });

  it('an ideology tenet asks for its tier, not a square', async () => {
    const { c } = await mountOn([policy('New Tenet', 'POLICY_OPEN_SOCIETY')], 'New Tenet');
    expect(field(c, 'Level')!.querySelector('select')!.options[0]!.textContent).toBe('Keep (Tier 1)');
    expect(field(c, 'GridX')).toBeNull();
  });

  it('Requires writes a Policy_PrereqPolicies row from its branch', async () => {
    const { c, saveProject } = await mountOn([policy('Court Ritual', 'POLICY_ARISTOCRACY')], 'Court Ritual');
    await chooseOption(field(c, 'Policy_PrereqPolicies')!.querySelector('select')!, 'POLICY_LEGALISM');
    expect((await savedComponent<PolicyComponent>(saveProject, 'Court Ritual')).lists?.Policy_PrereqPolicies).toEqual({ added: [{ PrereqPolicy: 'POLICY_LEGALISM' }] });
  });

  it('a policy based on an opener says it has no branch', async () => {
    const { c } = await mountOn([policy('Opener', 'POLICY_LIBERTY')], 'Opener');
    expect(c.querySelector('.editor')!.textContent).toMatch(/It has no branch, so no player can ever adopt it/);
  });

  it('openers and finishers come last in Based on, and say they need a Branch', () => {
    const groups = hooks['policy.choices']!.choices!(tweakTargetInfo('policy').groups, {} as HookProps);
    expect(groups.at(-1)!.label).toBe('Branch openers and finishers (choose a Branch for these)');
    expect(groups.at(-1)!.options.map((o) => o.value)).toContain('POLICY_LIBERTY');
  });

  it('What it gives lists the base’s effects in words and adds rows', async () => {
    const { c } = await mountOn([policy('Big Navy', 'POLICY_NAVAL_TRADITION')], 'Big Navy');
    await tab(c, 'What it gives');
    expect(c.querySelector('.editor')!.textContent).toMatch(/\+1 happiness from each Harbor/);
  });
});
