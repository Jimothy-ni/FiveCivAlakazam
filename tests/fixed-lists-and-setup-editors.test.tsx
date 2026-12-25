// @vitest-environment jsdom
/**
 * A change to a yield, a map size, a game option, a unit action button,
 * the turn timer, a month and the river page, as a beginner sees each (its boxes in words, the game's values as
 * "Keep (…)", the folds), and a value typed saved where the game reads it.
 */
import { afterEach, describe, expect, it } from 'vitest';
import { newTweak } from '../src/core/factory';
import type { TweakComponent, TweakTarget } from '../src/core/types';
import { field, mountOn, savedComponent } from './support/clonedEditor';
import { click, unmountAll, wait } from './support/renderer';
import { act } from 'react';

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
afterEach(() => unmountAll());

const text = (c: HTMLElement) => c.querySelector('.editor')!.textContent ?? '';
const inputIn = (el: Element) => el.querySelector<HTMLInputElement>('input, textarea')!;
const change = (area: TweakTarget, existing: string, name: string, columns: TweakComponent['columns'] = {}): TweakComponent => ({ ...newTweak(name), name, area, row: { existing }, columns });

async function typeInto(input: HTMLInputElement, value: string) {
  await act(async () => {
    input.focus();
    const proto = input instanceof HTMLTextAreaElement ? HTMLTextAreaElement.prototype : HTMLInputElement.prototype;
    Object.getOwnPropertyDescriptor(proto, 'value')!.set!.call(input, value);
    input.dispatchEvent(new Event('input', { bubbles: true }));
  });
  await act(async () => input.blur());
}

describe('the change areas of the fixed lists and setup tables on screen', () => {
  it('a yield: its tile rules in words, the game’s values kept, the golden age folded open, no codes', async () => {
    const { c } = await mountOn([change('yield', 'YIELD_FOOD', 'Food changes')], 'Food changes');
    for (const key of ['HillsChange', 'LakeChange', 'CityChange', 'MinCity', 'GoldenAgeYield', 'GoldenAgeYieldMod', 'texts.Description']) expect(field(c, key), key).toBeTruthy();
    expect(inputIn(field(c, 'LakeChange')!).placeholder).toMatch(/\b1\b/);
    expect(inputIn(field(c, 'MinCity')!).placeholder).toMatch(/\b2\b/);
    expect(text(c)).toMatch(/Extra on every lake tile/);
    expect(text(c)).not.toMatch(/YIELD_|AIWeightPercent|IconString|HillsChange/);
  });

  it('a yield: a typed floor is saved on the yield’s row', async () => {
    const { c, saveProject } = await mountOn([change('yield', 'YIELD_FOOD', 'Food changes')], 'Food changes');
    await typeInto(inputIn(field(c, 'MinCity')!), '3');
    expect((await savedComponent<TweakComponent>(saveProject, 'Food changes')).columns.MinCity).toBe(3);
  });

  it('a map size: the setup numbers as stats, the costs, and Large’s 7.5 kept as it is', async () => {
    const { c } = await mountOn([change('worldSize', 'WORLDSIZE_LARGE', 'Large changes')], 'Large changes');
    for (const key of ['DefaultPlayers', 'DefaultMinorCivs', 'MaxActiveReligions', 'ResearchPercent', 'NumCitiesPolicyCostMod', 'FogTilesPerBarbarianCamp']) expect(field(c, key), key).toBeTruthy();
    expect(inputIn(field(c, 'NumCitiesPolicyCostMod')!).placeholder).toMatch(/7\.5/);
    expect(text(c)).toMatch(/Religions that can be founded/);
    expect(text(c)).not.toMatch(/WORLDSIZE_|NumNaturalWonders|UnitNameModifier/);
  });

  it('a game option: its setup boxes as Yes or No, and its words', async () => {
    const { c } = await mountOn([change('gameOption', 'GAMEOPTION_NO_SCIENCE', 'No Science changes')], 'No Science changes');
    for (const key of ['Visible', 'Default', 'SupportsSinglePlayer', 'SupportsMultiplayer', 'texts.Description', 'texts.Help']) expect(field(c, key), key).toBeTruthy();
    expect(text(c)).toMatch(/Shown at game setup/);
    expect(text(c)).toMatch(/Ticked when a game starts/);
    expect(text(c)).not.toMatch(/GAMEOPTION_/);
  });

  it('a unit action button: its words, its “cannot now” words in words, and the button’s place', async () => {
    const { c, saveProject } = await mountOn([change('unitAction', 'MISSION_FORTIFY', 'Fortify changes')], 'Fortify changes');
    for (const key of ['texts.Description', 'texts.Help', 'texts.DisabledHelp', 'OrderPriority', 'Visible', 'Sound']) expect(field(c, key), key).toBeTruthy();
    expect(field(c, 'texts.DisabledHelp')!.textContent).toMatch(/New help when it cannot be used/);
    expect(text(c)).not.toMatch(/MISSION_|DisabledHelp|HotKey/);
    await typeInto(inputIn(field(c, 'texts.DisabledHelp')!), 'Not here.');
    expect((await savedComponent<TweakComponent>(saveProject, 'Fortify changes')).texts?.DisabledHelp).toBe('Not here.');
  });

  it('the turn timer: its three numbers, the game’s kept', async () => {
    const timer = await mountOn([change('turnTimer', 'TURNTIMER_FAST', 'Timer changes')], 'Timer changes');
    for (const key of ['BaseTime', 'CityResource', 'UnitResource']) expect(field(timer.c, key), key).toBeTruthy();
    expect(inputIn(field(timer.c, 'BaseTime')!).placeholder).toMatch(/25/);
  });

  it('a month: its name', async () => {
    const month = await mountOn([change('month', 'MONTH_MAY', 'May changes')], 'May changes');
    expect(field(month.c, 'texts.Description')).toBeTruthy();
  });

  it('the river page: its name and its text, in words', async () => {
    const river = await mountOn([change('lakeRiver', 'FEATURE_RIVER', 'River changes')], 'River changes');
    expect(field(river.c, 'texts.Civilopedia')!.textContent).toMatch(/Civilopedia page text/);
    expect(text(river.c)).not.toMatch(/FEATURE_|Civilopedia\b(?! page)/);
  });
});

// What a box shows of a value it cannot draw, and how focus moves.
describe('On screen', () => {
  it('a Yes/No box holding another value says so with Remove, not "Keep"', async () => {
    const { c, saveProject } = await mountOn([change('gameOption', 'GAMEOPTION_NO_SCIENCE', 'Opt', { Visible: 2 })], 'Opt');
    const box = field(c, 'Visible')!;
    expect(box.textContent).toMatch(/Holds “2”, which this box cannot show/);
    const remove = Array.from(box.querySelectorAll('button')).find((b) => /Remove/.test(b.textContent ?? ''))!;
    await act(async () => remove.click());
    expect((await savedComponent<TweakComponent>(saveProject, 'Opt')).columns.Visible).toBeUndefined();
  });

  it('a stray setting is named in words, and Remove keeps focus in the editor', async () => {
    // A hidden column a hand edit left (the unit's waiting time of an action).
    const { c } = await mountOn([change('unitAction', 'MISSION_FORTIFY', 'Act', { Time: 5, OrderPriority: 3 })], 'Act');
    // Go to from its problem opens the box.
    const problem = Array.from(c.querySelectorAll('.editor .fc-problems li')).find((li) => /“Time”/.test(li.textContent ?? ''))!;
    await click(problem.querySelector<HTMLButtonElement>('button:not(.rj-help)')!);
    await wait(150);
    const row = c.querySelector<HTMLElement>('.change-row[data-field="Time"]')!;
    expect(row.querySelector('code')).toBeNull();
    const remove = row.querySelector<HTMLButtonElement>('button')!;
    expect(remove.getAttribute('aria-label')).toBe('Remove Time');
    await act(async () => remove.click());
    expect(document.activeElement).not.toBe(document.body);
    expect(c.contains(document.activeElement)).toBe(true);
  });

  it('a stray setting with a long name shows its words, as its problem says them', async () => {
    const { c } = await mountOn([change('worldSize', 'WORLDSIZE_HUGE', 'Huge', { NumNaturalWonders: 3 })], 'Huge');
    const problem = Array.from(c.querySelectorAll('.editor .fc-problems li')).find((li) => /Num natural wonders/.test(li.textContent ?? ''))!;
    await click(problem.querySelector<HTMLButtonElement>('button:not(.rj-help)')!);
    await wait(150);
    const row = c.querySelector<HTMLElement>('.change-row[data-field="NumNaturalWonders"]')!;
    expect(row.textContent).toMatch(/Num natural wonders/);
    expect(row.textContent).not.toMatch(/NumNaturalWonders/);
  });

  it('a whole-number box says why a value is not saved, and does not turn a fraction into another number', async () => {
    const { c } = await mountOn([change('worldSize', 'WORLDSIZE_HUGE', 'Huge changes')], 'Huge changes');
    const players = inputIn(field(c, 'DefaultPlayers')!);
    await act(async () => {
      players.focus();
      Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')!.set!.call(players, '23');
      players.dispatchEvent(new Event('input', { bubbles: true }));
    });
    expect(field(c, 'DefaultPlayers')!.textContent).toMatch(/Not saved: a whole number from 1 to 22: a game holds at most 22 civilizations\./);
    await act(async () => players.blur());
    expect(field(c, 'DefaultPlayers')!.textContent).toMatch(/23 was not saved, so the box is still empty\. Type a whole number from 1 to 22: a game holds at most 22 civilizations\./);
    await typeInto(inputIn(field(c, 'NumCitiesTechCostMod')!), '2.9');
    await act(async () => { const box = inputIn(field(c, 'NumCitiesTechCostMod')!); box.focus(); box.blur(); });
    expect(inputIn(field(c, 'NumCitiesTechCostMod')!).value).toBe('');
    expect(field(c, 'NumCitiesTechCostMod')!.textContent).toMatch(/2\.9 was not saved/);
  });

  it('a map size heads its setup numbers "At game setup"', async () => {
    const { c } = await mountOn([change('worldSize', 'WORLDSIZE_HUGE', 'Huge changes')], 'Huge changes');
    expect(Array.from(c.querySelectorAll('h2')).map((h) => h.textContent)).toContain('At game setup');
    expect(field(c, 'MaxActiveReligions')).toBeTruthy();
  });
});
