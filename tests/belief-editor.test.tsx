// @vitest-environment jsdom
/**
 * The belief editor: five tabs; one "Kind of belief" choice that writes one
 * flag and narrows Based on; the effect text players read; faith purchases as
 * rows. The SQL on the real tables is in tests/techs-eras-cloned-core.test.ts.
 */
import { describe, it, expect } from 'vitest';
import { act } from 'react';
import { newBelief } from '../src/core/factory';
import type { BeliefComponent } from '../src/core/types';
import { chooseOption, click } from './support/renderer';
import { field, mountOn, savedComponent, tab, tabNames } from './support/clonedEditor';

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

const belief = (name: string, base: string): BeliefComponent => ({ ...newBelief(name), row: { new: base } });

describe('the belief editor', () => {
  it('has five tabs by goal', async () => {
    const { c } = await mountOn([belief('Hearth Faith', 'BELIEF_GODDESS_HUNT')], 'Hearth Faith');
    expect(tabNames(c)).toEqual(['Basics', 'What it gives', 'Faith purchases', 'Spreading the religion', 'War']);
  });

  it('"Kind of belief" starts as the base’s, writes one flag, and back again writes none', async () => {
    const { c, saveProject } = await mountOn([belief('Hearth Faith', 'BELIEF_GODDESS_HUNT')], 'Hearth Faith');
    const kind = field(c, 'beliefType')!.querySelector('select')!;
    expect(kind.value).toBe('Pantheon');
    await chooseOption(kind, 'Follower');
    expect((await savedComponent<BeliefComponent>(saveProject, 'Hearth Faith')).columns).toEqual({ Pantheon: 0, Founder: 0, Follower: 1, Enhancer: 0, Reformation: 0 });
    await chooseOption(field(c, 'beliefType')!.querySelector('select')!, 'Pantheon');
    expect((await savedComponent<BeliefComponent>(saveProject, 'Hearth Faith')).columns).toEqual({});
  });

  it('Based on offers beliefs of its kind', async () => {
    const { c } = await mountOn([belief('Hearth Faith', 'BELIEF_GODDESS_HUNT')], 'Hearth Faith');
    const input = field(c, 'row')!.querySelector<HTMLInputElement>('.fc-combobox input');
    const labels = input
      ? await (async () => {
          await act(async () => { input.focus(); input.click(); });
          return Array.from(input.closest('.fc-combobox')!.querySelectorAll('[role=option]')).map((o) => o.textContent);
        })()
      : Array.from(field(c, 'row')!.querySelectorAll('option')).map((o) => o.textContent);
    expect(labels).toContain('God of the Sea');
    expect(labels).not.toContain('Tithe');
  });

  it('the effect text is "What it does", and faith purchases are rows', async () => {
    const { c, saveProject } = await mountOn([belief('Hearth Faith', 'BELIEF_CATHEDRALS')], 'Hearth Faith');
    expect(c.querySelector('.editor')!.textContent).toMatch(/What it does \(shown to players\)/);
    await tab(c, 'Faith purchases');
    const box = field(c, 'Belief_BuildingClassFaithPurchase')!;
    // The row it keeps from Cathedrals is in place, with Remove (the one list field).
    const kept = Array.from(box.closest('.rj-field')!.querySelectorAll('li')).find((li) => /Cathedral can be bought with faith/.test(li.textContent ?? ''));
    expect(kept?.querySelector('button[aria-label^="Remove"]')).toBeTruthy();
    await click(Array.from(box.querySelectorAll('button')).find((b) => /^Add/.test(b.textContent ?? ''))!);
    const saved = await savedComponent<BeliefComponent>(saveProject, 'Hearth Faith');
    expect(saved.lists?.Belief_BuildingClassFaithPurchase?.added).toHaveLength(1);
  });
});
