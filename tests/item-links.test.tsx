// @vitest-environment jsdom
import { act } from 'react';
import { expect, it } from 'vitest';
import { newBuilding, newUnit } from '../src/core/factory';
import { mountOn, tab } from './support/clonedEditor';
import { buttonByText, click, openAdd, waitForFrame } from './support/renderer';

async function chooseFromUnit() {
  const { c } = await mountOn([newUnit('Navigator'), newUnit('Explorer'), newBuilding('Granary')], 'Navigator');
  const main = c.querySelector<HTMLElement>('#main')!;
  const side = c.querySelector<HTMLElement>('#side')!;
  await tab(c, 'Abilities');
  expect(main.querySelector('.fc-item-links')).toBeNull();
  expect(buttonByText(main, /Related global rules|Look up the game|Maps and media/)).toBeUndefined();
  // The side list's places are always there.
  for (const place of ['Game rules', 'Maps and media', 'Look up the game']) expect(buttonByText(side, place), place).toBeDefined();
  await openAdd(c);
  return { main, c };
}

/** Back to the unit by the side list (the chooser and the side list's places set no back link): its tab is kept. */
async function backToUnit(c: HTMLElement, main: HTMLElement) {
  expect(Array.from(main.querySelectorAll('button:not(.rj-split-back, .rj-browse-back)')).find(b => /^(Back|Return) to/.test(b.textContent!))).toBeUndefined();
  await click(buttonByText(c.querySelector('#component-rows')!, /^Navigator/)!);
  await waitForFrame();
  const selected = main.querySelector('[role="tab"][aria-selected="true"]');
  expect(selected?.textContent).toBe('Abilities');
  expect(main.querySelector('[data-field="Unit_FreePromotions"]')).toBeTruthy();
}

it('keeps the unit’s tab after the chooser and Add files', async () => {
  const { main, c } = await chooseFromUnit();
  for (const task of ['Change a game item', 'Change a game rule', 'Add files']) {
    expect(buttonByText(main, task)).toBeTruthy();
  }
  await backToUnit(c, main);
  await openAdd(c, 'Add files');
  expect(main.querySelector('h1')?.textContent).toBe('Maps and media');
  await backToUnit(c, main);
});

it('opens Look up the game from the side list and keeps the unit’s tab', async () => {
  const { main, c } = await chooseFromUnit();
  await act(async () => {
    buttonByText(c.querySelector('#side')!, 'Look up the game')!.click();
    await import('../src/renderer/src/GameTables');
  });
  expect(main.querySelector('.gt-browser')).toBeTruthy();
  await backToUnit(c, main);
});

it('links a rule goal to relevant project items without a back link or a generic tool', async () => {
  const { main } = await chooseFromUnit();
  await click(buttonByText(main, 'Change a game rule')!);
  await click(buttonByText(main, /^Gain experience/)!);
  const rules = main.querySelector('.fc-rule-browser')!;
  expect(buttonByText(rules, 'Navigator')).toBeUndefined();
  expect(buttonByText(rules, 'Granary')).toBeUndefined();
  expect(rules.textContent).not.toContain('Look up the game');
  await click(buttonByText(rules, 'Explorer')!);
  expect(main.querySelector('.fc-rule-browser')).toBeNull();
  expect(main.querySelector<HTMLInputElement>('input[value="Explorer"]')).toBeTruthy();
});
