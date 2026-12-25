// @vitest-environment jsdom
/**
 * A unit's "Names of each one" (Unit_UniqueNames) is on its Abilities tab:
 * the warning that a copy of a Great Writer can never make a Great Work
 * names that list, and its "Go to" must open Abilities, not Basics.
 */
import { afterEach, describe, expect, it } from 'vitest';
import { newProject, newUnit } from '../src/core/factory';
import { buttonByText, click, mountApp, wait } from './support/renderer';

const selectedTab = (c: HTMLElement) =>
  Array.from(c.querySelectorAll<HTMLElement>('.editor [role=tab]')).find((t) => t.getAttribute('aria-selected') === 'true')?.textContent ?? '';

afterEach(() => {
  document.body.innerHTML = '';
});

describe('Go to a unit’s names', () => {
  it('opens Abilities, where the list is', async () => {
    const project = newProject('Names', 'T');
    const unit = newUnit('Bard');
    unit.row = { ...unit.row, new: 'UNIT_WRITER' };
    project.components.push(unit);
    const c = await mountApp(project);
    await click(buttonByText(c.querySelector('.fc-side')!, /Bard/)!);
    const li = Array.from(c.querySelectorAll('.editor .fc-problems li')).find((x) => /can never make a Great Work/.test(x.textContent ?? ''));
    expect(li).toBeDefined();
    await click(li!.querySelector<HTMLButtonElement>('button:not(.rj-help)')!);
    await wait(150);
    expect(selectedTab(c)).toMatch(/^Abilities/);
    expect(document.activeElement?.closest('[data-field]')?.getAttribute('data-field')).toMatch(/^Unit_UniqueNames/);
  });
});
