// @vitest-environment jsdom
/**
 * The city-state editor opens with an
 * honest intro and its three tabs (Basics, City names, AI priorities), its
 * lists start with its own name and its base's AI priorities, and a change to a
 * game city-state shows the same tabs with the game's rows.
 */
import { afterEach, describe, expect, it } from 'vitest';
import { newCityState, newTweak } from '../src/core/factory';
import type { CityStateComponent, TweakComponent } from '../src/core/types';
import { field, mountOn, savedComponent, tab, tabNames } from './support/clonedEditor';
import { click, openIntro, unmountAll } from './support/renderer';

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
afterEach(() => unmountAll());

const text = (c: HTMLElement) => c.querySelector('.editor')!.textContent ?? '';

describe('the city-state editor', () => {
  it('opens with an honest intro and three tabs', async () => {
    const { c } = await mountOn([newCityState('Atlantis')], 'Atlantis');
    expect(tabNames(c)).toEqual(['Basics', 'City names', 'Goals']);
    await openIntro(c);
    const intro = text(c);
    expect(intro).toMatch(/The game picks which city-states play/);
    expect(intro).toMatch(/at random as far as is known/i);
    expect(intro).toMatch(/in some games, not every one/);
    expect(intro).toMatch(/Not tried in a game yet/);
    expect(intro).toMatch(/personality .* is picked at random each game and cannot be set/);
    expect(intro).toMatch(/unique unit and a Mercantile one’s special luxury are picked at random/);
    // Basics: its kind and colour, kept from Riga, and its own text.
    for (const key of ['MinorCivTrait', 'DefaultPlayerColor', 'texts.Adjective', 'texts.Civilopedia']) expect(field(c, key), key).toBeTruthy();
    expect(field(c, 'assets.icon')).toBeNull();
    expect(field(c, 'texts.Help')).toBeNull();
    expect(c.querySelector('.editor [data-field="MinorCivTrait"]')!.textContent).toMatch(/Kind of city-state/);
    expect(text(c)).toMatch(/settings for its goals, kept as they are/);
    // Riga's priorities are already the usual Maritime ones: nothing to offer.
    await tab(c, 'Goals');
    expect(Array.from(c.querySelectorAll('.editor button')).some((b) => b.textContent === 'Use these')).toBe(false);
  });

  it('City names starts with its own name; priorities lists Riga\'s and offers the usual ones of its kind', async () => {
    const cs: CityStateComponent = { ...newCityState('Atlantis'), columns: { MinorCivTrait: 'MINOR_TRAIT_MERCANTILE' } };
    const { c, saveProject } = await mountOn([cs], 'Atlantis');
    await tab(c, 'City names');
    const names = field(c, 'MinorCivilization_CityNames')!;
    expect(names.textContent).toContain('Its own name (“Atlantis”)');
    expect(names.textContent).toMatch(/first is its capital’s name/);
    await tab(c, 'Goals');
    const ai = field(c, 'MinorCivilization_Flavors')!;
    expect(ai.textContent).toMatch(/Naval 8/);
    expect(ai.textContent).toMatch(/Growth 8/);
    expect(text(c)).toMatch(/The game’s Mercantile city-states have .*Gold 10/);
    const use = Array.from(c.querySelectorAll<HTMLButtonElement>('.editor button')).find((b) => b.textContent === 'Use these')!;
    await click(use);
    const saved = await savedComponent<CityStateComponent>(saveProject, 'Atlantis');
    expect(saved.lists?.MinorCivilization_Flavors?.added).toContainEqual({ FlavorType: 'FLAVOR_GOLD', Flavor: 10 });
    expect(saved.lists?.MinorCivilization_Flavors?.removed).toEqual([{ FlavorType: 'FLAVOR_NAVAL' }, { FlavorType: 'FLAVOR_GROWTH' }]);
  });

  it('a change to Geneva shows the same tabs, with the game’s rows in words', async () => {
    const t: TweakComponent = { ...newTweak('Geneva changes'), name: 'Geneva changes', area: 'cityState', row: { existing: 'MINOR_CIV_GENEVA' } };
    const { c } = await mountOn([t], 'Geneva changes');
    expect(tabNames(c)).toEqual(['Basics', 'City names', 'Goals']);
    // The same boxes as a new city-state's: kind, colour, adjective, history (and a new name).
    for (const key of ['MinorCivTrait', 'DefaultPlayerColor', 'texts.Description', 'texts.Adjective', 'texts.Civilopedia']) expect(field(c, key), key).toBeTruthy();
    expect(field(c, 'texts.Adjective')!.textContent).toMatch(/for example “Genevan”/);
    await tab(c, 'City names');
    expect(field(c, 'MinorCivilization_CityNames')!.textContent).toContain('Geneva');
    expect(field(c, 'MinorCivilization_CityNames')!.textContent).not.toContain('TXT_KEY');
    await tab(c, 'Goals');
    expect(field(c, 'MinorCivilization_Flavors')!.textContent).toMatch(/Religion 10/);
    // Its own kind's priorities: nothing to offer.
    expect(Array.from(c.querySelectorAll('.editor button')).some((b) => b.textContent === 'Use these')).toBe(false);
  });

  it('a change of kind offers the new kind\'s usual priorities there too', async () => {
    const t: TweakComponent = { ...newTweak('Geneva changes'), name: 'Geneva changes', area: 'cityState', row: { existing: 'MINOR_CIV_GENEVA' }, columns: { MinorCivTrait: 'MINOR_TRAIT_MARITIME' } };
    const { c, saveProject } = await mountOn([t], 'Geneva changes');
    await tab(c, 'Goals');
    expect(text(c)).toMatch(/The game’s Maritime city-states have .*Naval 8/);
    await click(Array.from(c.querySelectorAll<HTMLButtonElement>('.editor button')).find((b) => b.textContent === 'Use these')!);
    const saved = await savedComponent<TweakComponent>(saveProject, 'Geneva changes');
    expect(saved.lists?.MinorCivilization_Flavors?.removed).toEqual([{ FlavorType: 'FLAVOR_RELIGION' }]);
  });
});

describe('"Find a rule" on a change to the global rules', () => {
  it('"friends, allies" shows the city-state bonus rules and hides the common rules that do not match', async () => {
    const rules = { ...newTweak('Rules'), area: 'defines', row: { existing: '' }, ext: { ...newTweak('Rules').ext, ruleFilter: 'friends, allies' } } as TweakComponent;
    const { c } = await mountOn([rules], 'Rules');
    const editor = c.querySelector('.editor')!;
    expect(editor.querySelector<HTMLInputElement>('[data-field="ext.ruleFilter"] input')!.value).toBe('friends, allies');
    expect(editor.textContent).toContain('Matching rules');
    expect(field(c, 'FRIENDS_CULTURE_BONUS_AMOUNT_ANCIENT')!.textContent).toMatch(/Culture for a cultured city-state’s friends, early eras/);
    expect(field(c, 'ALLIES_FAITH_FLAT_BONUS_AMOUNT_ANCIENT')).toBeTruthy();
    expect(field(c, 'MIN_CITY_RANGE')).toBeNull();
  });
});
