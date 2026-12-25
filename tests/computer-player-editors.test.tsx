// @vitest-environment jsdom
/**
 * A leaning of every computer player (who leans, what toward, from and until when,
 * what your advisor says), and a change to a game strategy (its test in words at the top, its goals on Basics, its
 * timing on "When it is on", its advice on "Advisor"), a victory plan, a battle move and an army.
 */
import { act } from 'react';
import { afterEach, describe, expect, it } from 'vitest';
import { loadProject } from '../src/core/migrate';
import { newAiLeaning, newTechnology, newTweak } from '../src/core/factory';
import type { TweakComponent, TweakTarget } from '../src/core/types';
import { field, mountOn, pickOption, tab, tabNames } from './support/clonedEditor';
import { chooseOption, click, typeInto, unmountAll, openIntro } from './support/renderer';

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
afterEach(() => unmountAll());

const text = (c: HTMLElement) => c.querySelector('.editor')!.textContent ?? '';
const change = (area: TweakTarget, row: string): TweakComponent => ({ ...newTweak('Computer players’ changes'), area, row: { existing: row } });

describe('the editors of how computer players behave', () => {
  it('a leaning: who leans, its two lists on Basics, from and until, and the advisor', async () => {
    const { c } = await mountOn([newAiLeaning('Wonder fever')], 'Wonder fever');
    expect(tabNames(c)).toEqual(['Basics', 'When it is on', 'Advisor']);
    expect(text(c)).toMatch(/care more, or less, about something/);
    const who = field(c, 'ext.who')!;
    expect(who.textContent).toMatch(/Who leans this way/);
    expect(who.textContent).toMatch(/not city-states/);
    expect(field(c, 'AIEconomicStrategy_Player_Flavors')!.textContent).toMatch(/the player leans towards/);
    expect(field(c, 'AIEconomicStrategy_City_Flavors')!.textContent).toMatch(/its cities lean toward/);
    await tab(c, 'When it is on');
    expect(field(c, 'TechPrereq')).not.toBeNull();
    expect(field(c, 'TechObsolete')!.textContent).toMatch(/Goes out of date with/);
    expect(field(c, 'CheckTriggerTurnCount')).toBeNull();
    await tab(c, 'Advisor');
    expect(field(c, 'texts.AdvisorCounsel')!.textContent).toMatch(/Advice/);
  });

  it('a change to a game strategy: its goals, its timing with its test in words first, and its advice', async () => {
    const { c } = await mountOn([change('economicStrategy', 'ECONOMICAISTRATEGY_LOSING_MONEY')], 'Computer players’ changes');
    expect(tabNames(c)).toEqual(expect.arrayContaining(['Basics', 'When it is on', 'Advisor']));
    expect(field(c, 'AIEconomicStrategy_Player_Flavors')).not.toBeNull();
    await tab(c, 'When it is on');
    expect(text(c)).toMatch(/When the game switches it on for a computer player: on when/);
    await openIntro(c.querySelector('.editor-tabpanel')!);
    expect(text(c)).toMatch(/gold per turn below which it is on/);
    expect(field(c, 'CheckTriggerTurnCount')!.textContent).toMatch(/stays on for the rest of the game/);
    expect(field(c, 'AIEconomicStrategy_PersonalityFlavorThresholdMods')).not.toBeNull();
    await tab(c, 'Advisor');
    expect(field(c, 'texts.AdvisorCounsel')).not.toBeNull();
    expect(field(c, 'Advisor')).not.toBeNull();
  });

  it('a change to a city strategy keeps "Stays on for good"', async () => {
    const city = await mountOn([change('cityStrategy', 'AICITYSTRATEGY_LANDLOCKED')], 'Computer players’ changes');
    await tab(city.c, 'When it is on');
    expect(text(city.c)).toMatch(/computer player’s city: on when the city is not next to a body of water/);
    expect(field(city.c, 'Permanent')).not.toBeNull();
  });

  it('a change to a military strategy keeps its city-state and city-role switches', async () => {
    const military = await mountOn([change('militaryStrategy', 'MILITARYAISTRATEGY_AT_WAR')], 'Computer players’ changes');
    await tab(military.c, 'When it is on');
    expect(field(military.c, 'OnlyMinorCivs')).not.toBeNull();
    expect(field(military.c, 'UpdateCitySpecializations')).not.toBeNull();
  });

  it('a victory plan: why there is no fifth, and its three lists', async () => {
    const { c } = await mountOn([change('grandStrategy', 'AIGRANDSTRATEGY_SPACESHIP')], 'Computer players’ changes');
    await openIntro(c.querySelector('.editor-tabpanel')!);
    expect(text(c)).toMatch(/a mod cannot add a fifth/);
    for (const list of ['AIGrandStrategy_Flavors', 'AIGrandStrategy_FlavorMods', 'AIGrandStrategy_Yields']) expect(field(c, list), list).not.toBeNull();
  });

  it('a battle move: its place in the order', async () => {
    const move = await mountOn([change('tacticalMove', 'TACTICAL_HEAL')], 'Computer players’ changes');
    expect(field(move.c, 'Priority')!.textContent).toMatch(/Below 0: never made/);
  });

  it('an army: its places, each with its place number', async () => {
    const army = await mountOn([change('formation', 'MUFORMATION_EARLY_RUSH')], 'Computer players’ changes');
    const places = field(army.c, 'MultiUnitFormation_SlotEntries')!;
    expect(places.textContent).toMatch(/Places in the army/);
    expect(places.textContent).toMatch(/Place 1: Attack or Defend|Place 1:/);
    await openIntro(army.c.querySelector('.editor-tabpanel')!);
    expect(text(army.c)).toMatch(/a mod cannot add one/);
  });
});

async function reopen(saveProject: Awaited<ReturnType<typeof mountOn>>['saveProject']) {
  await act(async () => {
    window.dispatchEvent(new KeyboardEvent('keydown', { key: 's', ctrlKey: true, bubbles: true }));
    await new Promise((done) => setTimeout(done, 20));
  });
  return loadProject(JSON.parse(JSON.stringify(saveProject.mock.calls.at(-1)![1]))).components[0]!;
}

describe('Edits survive saving and opening the project again', () => {
  it('a new leaning can start with a game technology and end with a technology from this mod', async () => {
    const { c, saveProject } = await mountOn([newAiLeaning('Wonder fever'), newTechnology('Sky Lore')], 'Wonder fever');
    await tab(c, 'When it is on');
    const start = field(c, 'TechPrereq')!.querySelector<HTMLInputElement>('input')!;
    const end = field(c, 'TechObsolete')!.querySelector<HTMLInputElement>('input')!;
    expect(start).not.toBeNull();
    await pickOption(start, 'Writing');
    await pickOption(end, 'Sky Lore (this mod)');
    expect((await reopen(saveProject)).columns).toMatchObject({ TechPrereq: 'TECH_WRITING', TechObsolete: 'TECH_SKY_LORE' });
    await pickOption(start, 'None');
    expect((await reopen(saveProject)).columns).toEqual({ TechObsolete: 'TECH_SKY_LORE' });
  });

  it('an advisor starts blank and can be set to the first option and removed', async () => {
    const { c, saveProject } = await mountOn([newAiLeaning('Wonder fever')], 'Wonder fever');
    await tab(c, 'Advisor');
    const advisor = field(c, 'Advisor')!.querySelector('select')!;
    expect(advisor.value).toBe('');
    await chooseOption(advisor, 'MILITARY');
    expect((await reopen(saveProject)).columns.Advisor).toBe('MILITARY');
    await chooseOption(advisor, '');
    expect((await reopen(saveProject)).columns.Advisor).toBeUndefined();
  });

  it('adding twice appends two optional army places without overwriting the first kept place', async () => {
    const { c, saveProject } = await mountOn([change('formation', 'MUFORMATION_EARLY_RUSH')], 'Computer players’ changes');
    const places = field(c, 'MultiUnitFormation_SlotEntries')!;
    const add = places.querySelector('button.rj-add')!;
    await click(add);
    await click(add);
    expect(Array.from(places.querySelectorAll<HTMLInputElement>('input[aria-label^="Place,"]')).map((e) => e.value)).toEqual(['10', '11']);
    const item = await reopen(saveProject);
    expect(item.lists?.MultiUnitFormation_SlotEntries?.added).toEqual([10, 11].map((Place) => ({
      Place, PrimaryUnitType: 'UNITAI_GENERAL', SecondaryUnitType: 'UNITAI_GENERAL', MultiUnitPositionType: 'MUPOSITION_CIVILIAN_SUPPORT', RequiredSlot: 0,
    })));
  });

  it('a damaged audience does not appear to be the first choice, and choosing the first one repairs it', async () => {
    const leaning = newAiLeaning('Lost audience');
    Object.assign(leaning.ext, { who: 'unrecognised' });
    const { c, saveProject } = await mountOn([leaning], 'Lost audience');
    const picker = field(c, 'ext.who')!.querySelector('select')!;
    expect(picker.value).toBe('');
    await chooseOption(picker, 'civilizations');
    expect((await reopen(saveProject)).ext).toEqual({ who: 'civilizations' });
  });

  it('typing the minus sign of a negative weight does not delete a goal or lose focus', async () => {
    const leaning = newAiLeaning('Fewer ships');
    leaning.lists = { AIEconomicStrategy_City_Flavors: { added: [{ FlavorType: 'FLAVOR_NAVAL', Flavor: 5 }] } };
    const { c, saveProject } = await mountOn([leaning], 'Fewer ships');
    const box = field(c, 'AIEconomicStrategy_City_Flavors.FLAVOR_NAVAL')!.querySelector('input')!;
    box.focus();
    // Browsers expose a lone minus as an empty value with badInput. jsdom only supplies the empty value.
    Object.defineProperty(box, 'validity', { configurable: true, value: { badInput: true } });
    await typeInto(box, '-');
    expect(document.activeElement).toBe(box);
    Reflect.deleteProperty(box, 'validity');
    await typeInto(box, '-6');
    await chooseOption(field(c, 'ext.who')!.querySelector('select')!, 'cityStates');
    const item = await reopen(saveProject);
    expect(item.ext).toEqual({ who: 'cityStates' });
    expect(item.lists?.AIEconomicStrategy_City_Flavors?.added).toEqual([{ FlavorType: 'FLAVOR_NAVAL', Flavor: -6 }]);
  });
});
