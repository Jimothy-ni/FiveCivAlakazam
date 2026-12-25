// @vitest-environment jsdom
/**
 * The improvement editor and a change to a
 * game improvement both fold the yields by where it is under "Extra yields by
 * where it is", and "Go to" on a problem in one of those lists opens the fold.
 */
import { afterEach, describe, expect, it } from 'vitest';
import { act } from 'react';
import { newImprovement, newProject, newTweak } from '../src/core/factory';
import type { ModComponent, ModProject } from '../src/core/types';
import { buttonByText, click, mountApp, unmountAll, wait } from './support/renderer';

afterEach(() => unmountAll());

const withComponents = (...components: ModComponent[]): ModProject => {
  const p = newProject('Place', 'T');
  p.components.push(...components);
  return p;
};
const tab = (c: HTMLElement, name: string) => click(Array.from(c.querySelectorAll('.editor [role=tab]')).find((t) => t.textContent?.startsWith(name))!);
const fold = (c: HTMLElement) => Array.from(c.querySelectorAll<HTMLDetailsElement>('.editor details')).find((d) => d.querySelector('summary')?.textContent?.startsWith('Extra yields by where it is'));

async function open(d: HTMLDetailsElement) {
  await act(async () => {
    d.open = true;
    d.dispatchEvent(new Event('toggle'));
  });
}

describe('the "Extra yields by where it is" fold', () => {
  it('holds the six place lists in the improvement editor, mountains included', async () => {
    const i = newImprovement('Sawpit');
    i.row = { ...i.row, new: 'IMPROVEMENT_FARM' };
    const c = await mountApp(withComponents(i));
    await click(buttonByText(c.querySelector('.fc-side')!, /Sawpit/)!);
    await tab(c, 'What it gives');
    const d = fold(c)!;
    expect(d).toBeDefined();
    await open(d);
    for (const label of ['Next to a river', 'On hills', 'On land by the sea', 'Next to mountains', 'Next to your own city', 'With a road or railroad on the tile']) {
      expect(d.textContent, label).toContain(label);
    }
  });

  it('holds them in a change to a game improvement too, and Go to opens it', async () => {
    const t = newTweak('Richer farms');
    t.area = 'improvement';
    t.row = { existing: 'IMPROVEMENT_FARM' };
    t.lists = { Improvement_HillsYields: { added: [{ YieldType: 'YIELD_FOOD' }] } };
    const c = await mountApp(withComponents(t));
    await click(buttonByText(c.querySelector('.fc-side')!, /Richer farms/)!);
    await tab(c, 'What it gives');
    const d = fold(c)!;
    expect(d).toBeDefined();
    // A list with a row opens its fold.
    expect(d.open).toBe(true);
    await open(d);
    expect(d.textContent).toContain('Next to a river');
    // Close it, then Go to from the problem (a blank amount) opens it again.
    await act(async () => {
      d.open = false;
      d.dispatchEvent(new Event('toggle'));
    });
    await tab(c, 'Basics');
    const problems = c.querySelector('.fc-problems')!;
    expect(problems.textContent).toContain('On hills (Food): “Amount” is empty. Fill it in, or remove the entry.');
    await click(buttonByText(problems, 'Go to')!);
    await wait(150);
    expect(fold(c)!.open).toBe(true);
  });

  it('a change to the Farm opens its fresh-water fold, which holds the game\'s own rows', async () => {
    const t = newTweak('Farm change');
    t.area = 'improvement';
    t.row = { existing: 'IMPROVEMENT_FARM' };
    const c = await mountApp(withComponents(t));
    await click(buttonByText(c.querySelector('.fc-side')!, /Farm change/)!);
    await tab(c, 'What it gives');
    const fresh = Array.from(c.querySelectorAll<HTMLDetailsElement>('.editor details')).find((d) => d.querySelector('summary')?.textContent?.startsWith('Fresh-water yields from a technology'))!;
    expect(fresh.open).toBe(true);
    // The Farm keeps +1 Food next to fresh water with Civil Service and +1 away from it with Fertilizer: the fold is open
    // on them. Its count is what the change sets there (none), as every fold of lists counts.
    expect(fresh.textContent).toMatch(/Civil Service/);
    expect(fresh.querySelector('summary')!.textContent).not.toMatch(/\d/);
    // The place fold holds nothing of the Farm's, so it shows no count (whether it is open is remembered from earlier tests).
    expect(fold(c)!.querySelector('summary')!.textContent).not.toMatch(/\d/);
  });
});
