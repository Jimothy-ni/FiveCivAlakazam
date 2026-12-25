// @vitest-environment jsdom
/**
 * Game length in the editor: what Stretch said goes once the calendar or the total
 * changes; another mod's settings on a step stay on it as steps are edited, added, removed and stretched.
 */
import { afterEach, describe, expect, it } from 'vitest';
import { newGameSpeed } from '../src/core/factory';
import type { GameSpeedComponent } from '../src/core/types';
import { buttonByText, click, typeInto, unmountAll } from './support/renderer';
import { field, mountOn, savedComponent } from './support/clonedEditor';

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
afterEach(() => unmountAll());

const speed = (): GameSpeedComponent => ({ ...newGameSpeed('Long Haul'), row: { new: 'GAMESPEED_STANDARD' } });
const box = (c: HTMLElement) => field(c, 'GameSpeed_Turns')!;
const input = (c: HTMLElement, label: string) => box(c).querySelector<HTMLInputElement>(`input[aria-label="${label}"]`)!;

describe('what Stretch said', () => {
  it('a refusal goes when a step is removed, and a result when a step or the total changes', async () => {
    const { c } = await mountOn([speed()], 'Long Haul');
    await typeInto(input(c, 'Total turns'), '3');
    await click(buttonByText(box(c), /keeping its months per turn/)!);
    expect(box(c).textContent).toMatch(/A total of 3 turns is too few: each of the 8 steps with turns keeps at least one\. Type a total of 8 or more, or remove a step\./);
    await click(box(c).querySelector<HTMLButtonElement>('button[aria-label="Remove step 1"]')!);
    expect(box(c).textContent).not.toMatch(/too few/);

    await typeInto(input(c, 'Total turns'), '700');
    await click(buttonByText(box(c), /keeping its months per turn/)!);
    expect(box(c).textContent).toMatch(/Now 700 turns; the end year moved/);
    await typeInto(input(c, 'Turns of step 1'), '1');
    expect(box(c).textContent).not.toMatch(/Now 700 turns/);

    await click(buttonByText(box(c), /keeping its months per turn/)!);
    expect(box(c).textContent).toMatch(/Now 700 turns/);
    await typeInto(input(c, 'Total turns'), '800');
    expect(box(c).textContent).not.toMatch(/Now 700 turns/);

    await click(buttonByText(box(c), /keeping its months per turn/)!);
    expect(box(c).textContent).toMatch(/Now 800 turns/);
    await click(buttonByText(box(c), /Use the calendar of/)!);
    expect(box(c).textContent).not.toMatch(/Now 800 turns/);
  });
});

describe('another mod’s settings on a step', () => {
  const withBonus = () => {
    const s = speed();
    s.lists = {
      GameSpeed_Turns: {
        removed: Array.from({ length: 8 }, (_, i) => ({ Place: i + 1 })),
        added: [
          { Place: 1, MonthIncrement: 480, TurnsPerIncrement: 75, Bonus: 5 },
          { Place: 2, MonthIncrement: 300, TurnsPerIncrement: 60 },
          { Place: 3, MonthIncrement: 12, TurnsPerIncrement: 100, Bonus: 7 },
        ],
      },
    };
    return s;
  };
  const added = async (saveProject: Parameters<typeof savedComponent>[0]) => (await savedComponent<GameSpeedComponent>(saveProject, 'Long Haul')).lists?.GameSpeed_Turns?.added ?? [];

  it('stay on their steps when a step is edited, added, removed and the calendar stretched', async () => {
    const { c, saveProject } = await mountOn([withBonus()], 'Long Haul');
    await typeInto(input(c, 'Turns of step 1'), '80');
    expect((await added(saveProject))[0]).toEqual({ Place: 1, MonthIncrement: 480, TurnsPerIncrement: 80, Bonus: 5 });
    await click(buttonByText(box(c), /^Add a step$/)!);
    expect((await added(saveProject)).map((r) => r.Bonus)).toEqual([5, undefined, 7, undefined]);
    await click(box(c).querySelector<HTMLButtonElement>('button[aria-label="Remove step 2"]')!);
    expect((await added(saveProject)).map((r) => [r.Place, r.Bonus])).toEqual([
      [1, 5],
      [2, 7],
      [3, undefined],
    ]);
    await typeInto(input(c, 'Total turns'), '400');
    await click(buttonByText(box(c), /keeping its years/)!);
    const rows = await added(saveProject);
    expect(rows.map((r) => r.Bonus).slice(0, 2)).toEqual([5, 7]);
    expect(rows.slice(2).every((r) => r.Bonus === undefined)).toBe(true);
    // Back to Standard's own calendar: its steps have no such setting.
    await click(buttonByText(box(c), /Use the calendar of/)!);
    expect((await savedComponent<GameSpeedComponent>(saveProject, 'Long Haul')).lists?.GameSpeed_Turns).toBeUndefined();
  });
});
