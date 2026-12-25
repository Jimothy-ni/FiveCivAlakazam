// @vitest-environment jsdom
// A new civilization opens with what is left to do, not with a wall of warnings; what is wrong still reads as a warning,
// and the export says every one of them.
import { act } from 'react';
import { describe, expect, it } from 'vitest';
import { newProject, newUnit, startingItem } from '../src/core/factory';
import { FIRST_CHANGE } from '../src/core/validate/validateReadiness';
import { fieldCandidates } from '../src/renderer/src/editors/shared/widgets';
import type { NewKind } from '../src/core/types';
import { civilizationStart } from '../src/core/factory';
import { validateProject } from '../src/core/validate';
import { click, mountApp } from './support/renderer';

const project = () => ({ ...newProject('M', 'me', { typePrefix: 'M' }), components: civilizationStart() });
const row = (c: HTMLElement, i: number) => c.querySelectorAll<HTMLButtonElement>('#component-rows button')[i]!;

describe('a new civilization', () => {
  it('says what is still to do, with no warning badge', async () => {
    const c = await mountApp(project());
    await click(row(c, 0));
    expect(row(c, 0).textContent).toMatch(/\d to do$/);
    expect(c.querySelector('.editor .fc-problems-fold summary')!.textContent).toMatch(/^Still to do: \d+ things\.$/);
    expect(c.querySelector('.editor .rj-badge.rj-warn')).toBeNull();
    expect(c.querySelector('.editor [role="tab"]')!.textContent).toMatch(/to do$/);
  });

  it('they stay warnings for the export, none dropped', () => {
    const issues = validateProject(project());
    const todos = issues.filter((i) => i.todo);
    expect(todos.length).toBeGreaterThanOrEqual(8);
    expect(todos.every((i) => i.severity === 'warning' && i.field)).toBe(true);
  });

  it('something wrong is still a warning, named first', async () => {
    const unit = { ...newUnit('New Unit'), columns: { RangedCombat: 10, Range: 0 } };
    const c = await mountApp({ ...newProject('M', 'me', { typePrefix: 'M' }), components: [unit] });
    await click(row(c, 0));
    expect(row(c, 0).textContent).toMatch(/\d warnings?$/);
    expect(c.querySelector('.editor .fc-problems-fold summary')!.textContent).toMatch(/worth a look\. Still to do: 1 thing\.$/);
    expect(c.querySelector('.editor .fc-problems li')!.textContent).toMatch(/Warning/);
    expect([...c.querySelectorAll('.editor .fc-problems li')].at(-1)!.textContent).toMatch(/To do/);
  });
});

describe('“Go to” from something still to do', () => {
  /** The box the focus is in: a yield's own box is in its list's. */
  const at = (field: string) => fieldCandidates(field).some((k) => document.activeElement?.closest(`[data-field="${k}"], [data-field^="${k}."]`));
  const goTo = async (c: HTMLElement, field: string) => {
    const button = [...c.querySelectorAll<HTMLButtonElement>('.fc-problems button')].filter((b) => b.textContent === 'Go to');
    expect(button.length, field).toBeGreaterThan(0);
    for (const b of button) {
      await click(b);
      for (let i = 0; i < 30 && !at(field); i++) await act(async () => { await new Promise((r) => setTimeout(r, 10)); });
      if (at(field)) return;
    }
    expect(document.activeElement?.outerHTML, field).toBe(field);
  };

  it.each([['', 'teaser'], ['A knight.', 'description']])('lands on the mod’s own words (summary “%s”: %s)', async (teaser, field) => {
    const p = project();
    Object.assign(p.properties, { teaser });
    const c = await mountApp(p);
    await click([...c.querySelectorAll<HTMLButtonElement>('#side button')].find((b) => b.textContent!.startsWith('Mod properties'))!);
    await goTo(c, field);
  });

  it.each(Object.entries(FIRST_CHANGE) as [NewKind, string][])('lands on the first box to change: %s, %s', async (kind, field) => {
    const p = { ...newProject('M', 'me', { typePrefix: 'M' }), components: [{ ...startingItem(kind), id: 'one', name: 'Named by me' }] };
    expect(validateProject(p).some((i) => i.todo && i.field === field)).toBe(true);
    const c = await mountApp(p);
    await click(row(c, 0));
    await goTo(c, field);
  });
});
