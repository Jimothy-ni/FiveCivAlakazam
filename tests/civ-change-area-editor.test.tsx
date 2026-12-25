// @vitest-environment jsdom
/**
 * A change to a game
 * civilization opens with the tabs a new civilization has and the game's own
 * rows in its lists, "Make it first" reorders a list whose order the game
 * reads, and "Its other lists" shows a game item's other lists.
 */
import { act } from 'react';
import { afterEach, describe, expect, it } from 'vitest';
import { newTweak } from '../src/core/factory';
import type { TweakComponent, TweakTarget } from '../src/core/types';
import { field, mountOn, savedComponent, tab, tabNames } from './support/clonedEditor';
import { click, unmountAll } from './support/renderer';

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
afterEach(() => unmountAll());

const change = (name: string, target: TweakTarget, targetType: string, patch: Partial<TweakComponent> = {}): TweakComponent => ({ ...newTweak(name), name, area: target, row: { existing: targetType }, ...patch });

describe('a change to a game civilization', () => {
  it('opens with its tabs, boxes and the game’s lists in words', async () => {
    const { c } = await mountOn([change('America changes', 'civilization', 'CIVILIZATION_AMERICA')], 'America changes');
    expect(tabNames(c)).toEqual(['Basics', 'Cities, text and speech', 'Uniques', 'Starting place']);
    // Its names, look and colours, the boxes a new civilization has.
    for (const key of ['texts.ShortDescription', 'texts.Description', 'texts.Adjective', 'texts.DawnOfManQuote', 'cityLook', 'DefaultPlayerColor']) expect(field(c, key), key).toBeTruthy();
    expect(field(c, 'cityLook')!.textContent).toMatch(/Keep \(European/);
    await tab(c, 'Cities, text and speech');
    const names = field(c, 'Civilization_CityNames')!;
    expect(names.textContent).toContain('Washington');
    expect(names.textContent).not.toContain('TXT_KEY');
    expect(field(c, 'Civilization_SpyNames')!.textContent).toMatch(/The game’s spy name 1/);
    await tab(c, 'Uniques');
    expect(field(c, 'Civilization_UnitClassOverrides')!.textContent).toMatch(/Minuteman.* instead of Musketman/);
    await tab(c, 'Starting place');
    expect(field(c, 'Civilization_FreeBuildingClasses')!.textContent).toMatch(/Palace/);
    expect(field(c, 'Civilization_FreeTechs')!.textContent).toMatch(/Agriculture/);
    expect(field(c, 'Civilization_FreeUnits')!.textContent).toMatch(/Settler ×1/);
    for (const key of ['Civilization_DisableTechs', 'Civilization_Start_Along_Ocean', 'Civilization_Start_Region_Priority', 'Civilization_Religions']) expect(field(c, key), key).toBeTruthy();
  });

  it('“Make it first” puts a city name first and is saved as the list’s order', async () => {
    const t = change('America changes', 'civilization', 'CIVILIZATION_AMERICA');
    const { c, saveProject } = await mountOn([t], 'America changes');
    await tab(c, 'Cities, text and speech');
    const names = field(c, 'Civilization_CityNames')!;
    expect(names.textContent).toMatch(/In the order the game reads them \(the first is the capital’s name\)/);
    await click(names.querySelector<HTMLButtonElement>('button[aria-label="Make New York first"]')!);
    const saved = await savedComponent<TweakComponent>(saveProject, 'America changes');
    expect(saved.lists?.Civilization_CityNames?.order?.[0]).toEqual({ CityName: 'TXT_KEY_CITY_NAME_NEW_YORK' });
    expect(saved.lists?.Civilization_CityNames?.order?.[1]).toEqual({ CityName: 'TXT_KEY_CITY_NAME_WASHINGTON' });
  });
});

describe('a game item’s other lists', () => {
  it('shows the lists the game’s Market has rows in, and offers the others one at a time', async () => {
    const { c } = await mountOn([change('Market changes', 'building', 'BUILDING_MARKET')], 'Market changes');
    const fold = c.querySelector<HTMLElement>('.editor [data-fields*="Building_Flavors"]')!;
    expect(fold).toBeTruthy();
    expect(fold.textContent).toMatch(/Its other lists/);
    // Open the fold.
    await act(async () => {
      const details = fold.querySelector('details')!;
      details.open = true;
      details.dispatchEvent(new Event('toggle'));
    });
    expect(field(c, 'Building_Flavors')).toBeTruthy();
    expect(field(c, 'otherLists')).toBeTruthy();
    // Its AI wishes are flavour boxes, each saying what it keeps.
    expect(Array.from(field(c, 'Building_Flavors')!.querySelectorAll('input')).some((i) => /^Keep \(\d+\)$/.test(i.placeholder))).toBe(true);
  });
});
