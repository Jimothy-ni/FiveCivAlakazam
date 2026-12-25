// @vitest-environment jsdom
/**
 * A new city focus (its intro, its
 * technology, its share of production with only Gold, Science and Food, its AI
 * wishes folded, its icon) and a change to the road or railroad (tiles per
 * move shown as tiles, the speed limit and Advanced Start in a fold, the three
 * lists), and a change to Wealth with the same boxes and lists.
 */
import { afterEach, describe, expect, it } from 'vitest';
import { newProcess, newTweak } from '../src/core/factory';
import type { ProcessComponent, TweakComponent } from '../src/core/types';
import { field, mountOn, savedComponent, tabNames } from './support/clonedEditor';
import { unmountAll } from './support/renderer';
import { moreOf } from './support/popover';
import { act } from 'react';

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
afterEach(() => unmountAll());

const text = (c: HTMLElement) => c.querySelector('.editor')!.textContent ?? '';
const inputIn = (el: Element) => el.querySelector<HTMLInputElement>('input')!;

/** Type a value into a number box, as a user does (and leave it, with `leave`). */
async function typeInto(input: HTMLInputElement, value: string, leave = false) {
  await act(async () => {
    input.focus();
    const set = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')!.set!;
    set.call(input, value);
    input.dispatchEvent(new Event('input', { bubbles: true }));
  });
  if (leave) await act(async () => input.blur());
}

describe('the city focus editor', () => {
  it('opens on Basics with what a city focus is, its technology, its share of production and its AI wishes', async () => {
    const { c } = await mountOn([newProcess('Harvest')], 'Harvest');
    expect(tabNames(c)).toEqual([]);
    expect(c.querySelector('h2.fc-only-section')?.textContent).toMatch(/^Basics/);
    expect(text(c)).toMatch(/a city works on it instead of building/);
    for (const key of ['row', 'TechPrereq', 'texts.Help', 'assets.icon', 'Process_ProductionYields']) expect(field(c, key), key).toBeTruthy();
    // Only the three yields that arrive have a box; the list says why the others are left out.
    const grid = field(c, 'Process_ProductionYields')!;
    const boxes = Array.from(grid.querySelectorAll('[data-field^="Process_ProductionYields."]')).map((b) => b.getAttribute('data-field'));
    expect(boxes.sort()).toEqual(['Process_ProductionYields.YIELD_FOOD', 'Process_ProductionYields.YIELD_GOLD', 'Process_ProductionYields.YIELD_SCIENCE']);
    expect(await moreOf(grid)).toMatch(/culture or faith gives nothing, and one turned into production would loop for ever/);
    // Wealth's 25 Gold is what it keeps.
    expect(inputIn(grid.querySelector('[data-field="Process_ProductionYields.YIELD_GOLD"]')!).placeholder).toMatch(/25/);
    // Its AI wishes are folded, under the words every editor uses.
    expect(text(c)).toMatch(/How much computer players want it/);
    expect(text(c)).not.toMatch(/PROCESS_|YIELD_|FLAVOR_/);
  });

  it('a share typed for Food is saved as a row of its own', async () => {
    const { c, saveProject } = await mountOn([newProcess('Harvest')], 'Harvest');
    const food = inputIn(field(c, 'Process_ProductionYields')!.querySelector('[data-field="Process_ProductionYields.YIELD_FOOD"]')!);
    await typeInto(food, '20');
    const saved = await savedComponent<ProcessComponent>(saveProject, 'Harvest');
    expect(saved.lists?.Process_ProductionYields?.added).toEqual([{ YieldType: 'YIELD_FOOD', Yield: 20 }]);
  });

  it('a hand-made Production row is listed in words with Remove, never as a box', async () => {
    const p: ProcessComponent = { ...newProcess('Loop'), lists: { Process_ProductionYields: { added: [{ YieldType: 'YIELD_PRODUCTION', Yield: 10 }] } } };
    const { c } = await mountOn([p], 'Loop');
    const grid = field(c, 'Process_ProductionYields')!;
    // "Go to" on its problem lands on the line, which has no box to type in, only Remove.
    const line = grid.querySelector('[data-field="Process_ProductionYields.YIELD_PRODUCTION"]')!;
    expect(line.querySelector('input')).toBeNull();
    expect(line.textContent).toMatch(/Production \(not offered here\)/);
    expect(line.querySelector('button')!.textContent).toBe('Remove');
  });
});

// A removed Production key is said in its own words, with Remove, and Go to lands on it, not on Food.
describe('a city focus that takes away a yield it has no box for', () => {
  it('says it, with Remove, where "Go to" lands', async () => {
    const p: ProcessComponent = { ...newProcess('Zeta Focus'), lists: { Process_ProductionYields: { removed: [{ YieldType: 'YIELD_PRODUCTION' }] } } };
    const { c, saveProject } = await mountOn([p], 'Zeta Focus');
    const note = field(c, 'Process_ProductionYields')!.querySelector<HTMLElement>('[data-field="Process_ProductionYields.YIELD_PRODUCTION"]')!;
    expect(note.textContent).toMatch(/Takes Production away, which Wealth does not have, so this changes nothing/);
    expect(text(c)).not.toMatch(/only gold, science and food arrive/);
    const remove = note.querySelector('button')!;
    expect(remove.getAttribute('aria-label')).toBe('Remove taking Production away, in Turns this share of production (%) into');
    await act(async () => remove.click());
    const saved = await savedComponent<ProcessComponent>(saveProject, 'Zeta Focus');
    expect(saved.lists?.Process_ProductionYields?.removed ?? []).toEqual([]);
    expect(document.activeElement?.tagName).toBe('INPUT');
  });
});

describe('a list alone in a fold of its own name', () => {
  it('says the name once for the eye, and still names the group', async () => {
    const { c } = await mountOn([newProcess('Zeta Focus')], 'Zeta Focus');
    const list = field(c, 'Process_Flavors')!.closest('[role=group]')!;
    const name = document.getElementById(list.getAttribute('aria-labelledby')!)!;
    expect(name.textContent).toBe('How much computer players want it');
    expect(name.className).toBe('rj-visually-hidden');
    expect(name.querySelector('button')).toBeNull();
    // One in a fold of another name shows its own.
    expect(c.querySelectorAll('.rj-disclosure [role=group] > .rj-name').length + c.querySelectorAll('.editor [role=group] > .rj-name').length).toBeGreaterThan(0);
  });
});

describe('a change to the road or railroad', () => {
  const road = (columns: TweakComponent['columns'] = {}): TweakComponent => ({ ...newTweak('Road changes'), name: 'Road changes', area: 'route', row: { existing: 'ROUTE_ROAD' }, columns });

  it('shows tiles per move and upkeep as stats, the speed limit and Advanced Start in a fold, and the three lists', async () => {
    const { c } = await mountOn([road()], 'Road changes');
    for (const key of ['Movement', 'GoldMaintenance', 'Route_TechMovementChanges', 'Route_Yields', 'Route_ResourceQuantityRequirements']) expect(field(c, key), key).toBeTruthy();
    // The road's 30 is shown as 2 tiles per move.
    expect(inputIn(field(c, 'Movement')!).placeholder).toMatch(/\b2\b/);
    expect(text(c)).toMatch(/Speed limit and Advanced Start/);
    expect(text(c)).not.toMatch(/ROUTE_|Value|Industrial/);
    // Machinery's speed-up is the game's own row, in words.
    expect(field(c, 'Route_TechMovementChanges')!.textContent).toMatch(/Machinery/);
  });

  it('3 tiles per move is saved as the game’s cost of a tile, 20', async () => {
    const { c, saveProject } = await mountOn([road()], 'Road changes');
    await typeInto(inputIn(field(c, 'Movement')!), '3', true);
    const saved = await savedComponent<TweakComponent>(saveProject, 'Road changes');
    expect(saved.columns.Movement).toBe(20);
  });

  // What is typed stays as typed: 7 must not turn into 6.67, 25 into 30 or 45 into 60.
  it('keeps what is typed until the box is left, then saves the nearest speed the game can keep and says so', async () => {
    const { c, saveProject } = await mountOn([road()], 'Road changes');
    const box = () => inputIn(field(c, 'Movement')!);
    await typeInto(box(), '7');
    expect(box().value).toBe('7');
    await act(async () => box().blur());
    expect(box().value).toBe('6.67');
    expect(field(c, 'Movement')!.textContent).toMatch(/Saved as 6.67 rather than 7: the game keeps a whole cost per tile \(60 ÷ 9\)/);
    await typeInto(box(), '25', true);
    expect(box().value).toBe('30');
    expect(field(c, 'Movement')!.textContent).toMatch(/Saved as 30 rather than 25/);
    expect((await savedComponent<TweakComponent>(saveProject, 'Road changes')).columns.Movement).toBe(2);
    // 7.5 can be typed (a cost of 8) and is kept as it is: no note.
    await typeInto(box(), '7.5', true);
    expect(box().value).toBe('7.5');
    expect(field(c, 'Movement')!.textContent).not.toMatch(/Saved as/);
    // Above 30 is not saved while typed, and the hint says which speeds exist.
    await typeInto(box(), '45');
    expect(box().getAttribute('aria-invalid')).toBe('true');
    expect(field(c, 'Movement')!.textContent).toMatch(/Only 60 divided by a whole number exists/);
  });

  it('a cost the box cannot show as tiles (0) is said under it with Remove', async () => {
    const { c } = await mountOn([road({ Movement: 0 })], 'Road changes');
    expect(field(c, 'Movement')!.textContent).toMatch(/Holds “0”, which this box cannot show/);
  });

  it('a change to Wealth offers its technology, its share of production and its AI wishes', async () => {
    const t: TweakComponent = { ...newTweak('Wealth changes'), name: 'Wealth changes', area: 'process', row: { existing: 'PROCESS_WEALTH' } };
    const { c } = await mountOn([t], 'Wealth changes');
    for (const key of ['TechPrereq', 'texts.Description', 'texts.Help', 'Process_ProductionYields', 'Process_Flavors']) expect(field(c, key), key).toBeTruthy();
    expect(field(c, 'Process_ProductionYields')!.querySelectorAll('[data-field^="Process_ProductionYields."]')).toHaveLength(3);
  });
});
