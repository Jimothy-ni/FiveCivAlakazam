// @vitest-environment jsdom
/**
 * The game speed and difficulty editors: Overall speed fills every pacing
 * percent; Game length shows the calendar and writes one of its own; "Copy the
 * AI bonuses of" Deity; ancient ruin rewards as tick boxes. The SQL on the real
 * tables is in tests/techs-eras-cloned-core.test.ts.
 */
import { describe, it, expect } from 'vitest';
import { act } from 'react';
import { newGameSpeed, newHandicap, newTweak } from '../src/core/factory';
import { OVERALL_SPEED_COLUMNS } from '../src/core/schema/tableFields/gameSpeeds';
import type { GameSpeedComponent, HandicapComponent, ModComponent } from '../src/core/types';
import { buttonByText, click, typeInto } from './support/renderer';
import { field, mountOn, pickOption, savedComponent, tab, tabNames } from './support/clonedEditor';

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

describe('the game speed editor', () => {
  const speed = (): GameSpeedComponent => ({ ...newGameSpeed('Long Haul'), row: { new: 'GAMESPEED_STANDARD' } });

  it('has three tabs', async () => {
    const { c } = await mountOn([speed()], 'Long Haul');
    expect(tabNames(c)).toEqual(['Basics', 'Costs', 'Timing']);
  });

  it('Overall speed fills every pacing percent', async () => {
    const { c, saveProject } = await mountOn([speed()], 'Long Haul');
    await typeInto(field(c, 'overallSpeed')!.querySelector('input')!, '200');
    await click(buttonByText(field(c, 'overallSpeed')!, /Set every pacing percent/)!);
    const s = await savedComponent<GameSpeedComponent>(saveProject, 'Long Haul');
    expect(s.columns).toEqual(Object.fromEntries(OVERALL_SPEED_COLUMNS.map((col) => [col, 200])));
  });

  it('Game length shows Standard’s calendar and stretches it to a total', async () => {
    const { c, saveProject } = await mountOn([speed()], 'Long Haul');
    const box = field(c, 'GameSpeed_Turns')!;
    expect(box.textContent).toMatch(/About 500 turns, 4000 BC to 2050 AD/);
    await typeInto(box.querySelector<HTMLInputElement>('input[aria-label="Total turns"]')!, '1000');
    await click(buttonByText(box, /keeping its months per turn/)!);
    const s = await savedComponent<GameSpeedComponent>(saveProject, 'Long Haul');
    const added = s.lists?.GameSpeed_Turns?.added ?? [];
    expect(added.reduce((n, r) => n + Number(r.TurnsPerIncrement), 0)).toBe(1000);
    expect(added.map((r) => r.MonthIncrement)).toEqual([480, 300, 240, 120, 60, 24, 12, 6]);
    expect(s.lists?.GameSpeed_Turns?.removed).toHaveLength(8);
    expect(field(c, 'GameSpeed_Turns')!.textContent).toMatch(/About 1000 turns/);
  });

  it('Game length adds, sets and removes a step, and shows each step’s years', async () => {
    const { c, saveProject } = await mountOn([speed()], 'Long Haul');
    const box = () => field(c, 'GameSpeed_Turns')!;
    expect(box().textContent).toMatch(/3960 BC to 1000 BC/); // Standard's first step: turns 1 to 75, of 40 years
    expect(box().textContent).toMatch(/turns 1 to 75/);
    expect(box().textContent).toMatch(/keeps the last step’s length: 1 turn is 6 months/);
    await click(buttonByText(box(), /^Add a step$/)!);
    let s = await savedComponent<GameSpeedComponent>(saveProject, 'Long Haul');
    expect(s.lists?.GameSpeed_Turns?.added?.at(-1)).toEqual({ Place: 9, MonthIncrement: 6, TurnsPerIncrement: 10 });
    await typeInto(box().querySelector<HTMLInputElement>('input[aria-label="Months per turn of step 9"]')!, '480');
    s = await savedComponent<GameSpeedComponent>(saveProject, 'Long Haul');
    expect(s.lists?.GameSpeed_Turns?.added?.at(-1)).toEqual({ Place: 9, MonthIncrement: 480, TurnsPerIncrement: 10 });
    await click(box().querySelector<HTMLButtonElement>('button[aria-label="Remove step 1"]')!);
    s = await savedComponent<GameSpeedComponent>(saveProject, 'Long Haul');
    expect(s.lists?.GameSpeed_Turns?.added).toHaveLength(8);
    expect(s.lists?.GameSpeed_Turns?.added?.[0]).toEqual({ Place: 1, MonthIncrement: 300, TurnsPerIncrement: 60 });
  });

  it('a change to a game speed shows its calendar on Basics, not folded away', async () => {
    const t = newTweak('Quick changes');
    t.area = 'gameSpeed';
    t.row = { existing: 'GAMESPEED_QUICK' };
    const { c, saveProject } = await mountOn([t], 'Quick changes');
    const box = () => field(c, 'GameSpeed_Turns')!;
    expect(box().textContent).toMatch(/About 330 turns, 4000 BC to 2050 AD\. This is the calendar of Quick without this change/);
    await typeInto(box().querySelector<HTMLInputElement>('input[aria-label="Turns of step 1"]')!, '60');
    const s = await savedComponent<ModComponent>(saveProject, 'Quick changes');
    expect(s.lists?.GameSpeed_Turns?.added?.[0]).toEqual({ Place: 1, MonthIncrement: 720, TurnsPerIncrement: 60 });
    expect(box().textContent).toMatch(/About 340 turns/);
  });
});

describe('the difficulty editor', () => {
  const level = (): HandicapComponent => ({ ...newHandicap('Prince Plus'), row: { new: 'HANDICAP_PRINCE' } });

  it('has four tabs, the AI one leading with its costs', async () => {
    const { c } = await mountOn([level()], 'Prince Plus');
    expect(tabNames(c)).toEqual(['Basics', 'You', 'Computer players', 'Barbarians']);
    await tab(c, 'Computer players');
    const summaries = Array.from(c.querySelectorAll('.editor [role=tabpanel] summary')).map((s) => s.textContent);
    expect(summaries[0]).toMatch(/^Computer players’ bonuses/);
    expect(c.querySelector<HTMLInputElement>('.editor [data-field="AIGrowthPercent"] input')!.placeholder).toBe('Keep (100)');
  });

  it('"Copy the computer players’ bonuses of" Deity writes its AI values and technologies', async () => {
    const { c, saveProject } = await mountOn([level()], 'Prince Plus');
    await pickOption(field(c, 'copyAi')!.querySelector<HTMLInputElement>('[role="combobox"]')!, 'Deity');
    await click(buttonByText(field(c, 'copyAi')!, /Copy its computer players’ bonuses/)!);
    const h = await savedComponent<HandicapComponent>(saveProject, 'Prince Plus');
    expect(h.columns).toMatchObject({ AIGrowthPercent: 55, AITrainPercent: 50, AIStartingUnitMultiplier: 1 });
    expect(h.lists?.HandicapInfo_AIFreeTechs?.added?.map((r) => r.TechType).sort()).toEqual(['TECH_ANIMAL_HUSBANDRY', 'TECH_ARCHERY', 'TECH_MINING', 'TECH_POTTERY', 'TECH_THE_WHEEL']);
  });

  it('ancient ruin rewards are tick boxes starting from the base', async () => {
    const { c, saveProject } = await mountOn([level()], 'Prince Plus');
    await tab(c, 'You');
    const box = field(c, 'HandicapInfo_Goodies')!;
    const tick = (label: string) => Array.from(box.querySelectorAll('label.rj-check')).find((l) => l.textContent?.trim() === label)!.querySelector('input')!;
    expect(tick('Part of the map').checked).toBe(true);
    expect(tick('A Settler').checked).toBe(false);
    await act(async () => undefined);
    await click(tick('A Settler'));
    await click(tick('Part of the map'));
    const h = await savedComponent<HandicapComponent>(saveProject, 'Prince Plus');
    expect(h.lists?.HandicapInfo_Goodies).toEqual({ added: [{ GoodyType: 'GOODY_SETTLER' }], removed: [{ GoodyType: 'GOODY_MAP' }] });
  });
});
