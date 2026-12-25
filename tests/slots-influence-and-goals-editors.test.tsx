// @vitest-environment jsdom
/**
 * A change to a Great Work slot, a kind of city-state and an influence level, as a
 * beginner sees each (the game's pictures as "Keep (…)", the pictures of one's own, the bar of the side a level leaves
 * empty not offered), and a goal of one's own offered in a goal list.
 */
import { afterEach, describe, expect, it } from 'vitest';
import { act } from 'react';
import { newFlavor, newTweak, newUnit } from '../src/core/factory';
import type { TweakComponent, TweakTarget } from '../src/core/types';
import { field, mountOn, pickOption, tab } from './support/clonedEditor';
import { openIntro, unmountAll } from './support/renderer';
import { STATUS_MARKERS } from '../src/core/schema/leftOutTables';

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
afterEach(() => unmountAll());

const text = (c: HTMLElement) => c.querySelector('.editor')!.textContent ?? '';
const change = (area: TweakTarget, existing: string, name: string): TweakComponent => ({ ...newTweak(name), name, area, row: { existing } });

describe('the left-out tables brought back, on screen', () => {
  it('a Great Work slot: its two pictures and two tooltips, in words', async () => {
    const { c } = await mountOn([change('greatWorkSlot', 'GREAT_WORK_SLOT_LITERATURE', 'Writing slot changes')], 'Writing slot changes');
    for (const key of ['FilledIcon', 'EmptyIcon', 'texts.SlotsToolTipText', 'texts.EmptyToolTipText', 'assets.slotFilled', 'assets.slotEmpty']) expect(field(c, key), key).toBeTruthy();
    expect(text(c)).toMatch(/Picture of a filled slot, your own/);
    await openIntro(c.querySelector('.editor-tabpanel')!);
    expect(text(c)).toMatch(/fixed in the game’s code, so a mod cannot add a fourth/);
    expect(text(c)).not.toMatch(/GREAT_WORK_SLOT_|FilledIcon|SlotsToolTipText/);
  });

  it('a kind of city-state: its heading and three pictures', async () => {
    const { c } = await mountOn([change('cityStateKind', 'MINOR_TRAIT_MARITIME', 'Maritime changes')], 'Maritime changes');
    for (const key of ['texts.Description', 'TraitIcon', 'TraitTitleIcon', 'BackgroundImage', 'assets.kindIcon', 'assets.kindTitle', 'assets.kindBackground']) expect(field(c, key), key).toBeTruthy();
    expect(field(c, 'texts.Description')!.textContent).toMatch(/New heading/);
    expect(text(c)).not.toMatch(/MINOR_TRAIT_|TraitIcon/);
  });

  it('an influence level: the bar of the side it fills, and why the other is not offered', async () => {
    const { c } = await mountOn([change('cityStateStatus', 'MINOR_FRIENDSHIP_STATUS_FRIENDS', 'Friends changes')], 'Friends changes');
    for (const key of ['StatusIcon', 'StatusMeterIconAtlasIndex', 'PositiveStatusMeter', 'assets.statusIcon', 'assets.statusBar']) expect(field(c, key), key).toBeTruthy();
    expect(field(c, 'NegativeStatusMeter')).toBeFalsy();
    // The side it leaves empty is not mentioned while it holds nothing.
    expect(text(c)).not.toMatch(/leaves the left-hand bar empty/);
    expect(text(c)).not.toMatch(/MINOR_FRIENDSHIP_|StatusMeterIconAtlasIndex/);
    // Its own bar is drawn once, in the fold of the side it fills.
    expect(c.querySelectorAll('[data-field="assets.statusBar"]')).toHaveLength(1);
  });

  // The marker is picked by its name (STATUS_MARKERS), and stored as the game's number.
  it('an influence level’s marker is picked by name and stored as its number', async () => {
    const t = change('cityStateStatus', 'MINOR_FRIENDSHIP_STATUS_NEUTRAL', 'Neutral changes');
    t.columns = { StatusMeterIconAtlasIndex: 1 };
    const { c } = await mountOn([t], 'Neutral changes');
    const select = field(c, 'StatusMeterIconAtlasIndex')!.querySelector('select')!;
    expect(Array.from(select.options).map((o) => o.textContent)).toEqual(['Keep (Grey (neutral))', ...STATUS_MARKERS.map((m) => m.label)]);
    expect(select.value).toBe('1');
  });

  // A bar set by hand on the side a level leaves empty is said with its reason and Remove, where "Go to"
  // on the error lands; no picker invites setting it again.
  it('a bar set by hand on the empty side: the reason and Remove, no picker', async () => {
    const t = change('cityStateStatus', 'MINOR_FRIENDSHIP_STATUS_NEUTRAL', 'Neutral bar');
    t.columns = { NegativeStatusMeter: 'CityStateMeterBaseRed.dds' };
    const { c } = await mountOn([t], 'Neutral bar');
    const held = field(c, 'NegativeStatusMeter')!;
    expect(held.querySelector('select')).toBeNull();
    expect(held.querySelector('button[aria-label="Remove the value of Bar to the left"]')).toBeTruthy();
    expect(text(c)).toMatch(/leaves the left-hand bar empty/);
    expect(c.querySelectorAll('[data-field="assets.statusBar"]')).toHaveLength(1);
  });

  // The game's pick first, then a picture of one's own ("used instead of the picture picked above"),
  // under one heading, the fold's.
  it('the game’s pick comes before the picture of one’s own, under one heading', async () => {
    const cases: [TweakComponent, string, string][] = [
      [change('greatWorkSlot', 'GREAT_WORK_SLOT_MUSIC', 'Music'), 'FilledIcon', 'assets.slotFilled'],
      [change('greatWorkSlot', 'GREAT_WORK_SLOT_MUSIC', 'Music 2'), 'EmptyIcon', 'assets.slotEmpty'],
      [change('cityStateKind', 'MINOR_TRAIT_CULTURED', 'Cultured'), 'TraitIcon', 'assets.kindIcon'],
      [change('cityStateStatus', 'MINOR_FRIENDSHIP_STATUS_ALLIES', 'Allies'), 'StatusIcon', 'assets.statusIcon'],
      [change('cityStateStatus', 'MINOR_FRIENDSHIP_STATUS_ALLIES', 'Allies 2'), 'PositiveStatusMeter', 'assets.statusBar'],
    ];
    for (const [t, pick, own] of cases) {
      const { c } = await mountOn([t], t.name);
      const a = field(c, pick)!;
      const b = field(c, own)!;
      expect(a.compareDocumentPosition(b) & Node.DOCUMENT_POSITION_FOLLOWING, `${t.name}: ${pick} before ${own}`).toBeTruthy();
      const headings = Array.from(c.querySelectorAll('.editor h2, .editor h3, .editor summary')).map((h) => h.textContent?.trim());
      expect(headings.filter((h) => h === 'Pictures' || h === 'Picture').length, `${t.name}: one Pictures heading`).toBeLessThanOrEqual(1);
      await unmountAll();
    }
  });

  it('a goal of this mod’s own is offered in a unit’s goal list', async () => {
    const goal = newFlavor('Mercenary');
    const unit = newUnit('Sellsword');
    const { c } = await mountOn([goal, unit], 'Sellsword');
    await tab(c, 'Type and role');
    const adder = c.querySelector<HTMLInputElement>('[data-field="Unit_Flavors"] input[role=combobox]')!;
    await pickOption(adder, 'Mercenary (this mod)');
    expect(c.querySelector('[data-field="Unit_Flavors.FLAVOR_MERCENARY"]')?.textContent).toMatch(/Mercenary \(this mod\)/);
  });

  it('a stored meltdown chance: its problem and Go to’s Remove box name it in words', async () => {
    const t = change('building', 'BUILDING_NUCLEAR_PLANT', 'Reactor change');
    t.columns = { NukeExplosionRand: 10 };
    const { c } = await mountOn([t], 'Reactor change');
    const ed = c.querySelector('.editor')!;
    const problem = [...ed.querySelectorAll('.fc-problems li')].find((li) => /meltdown/i.test(li.textContent ?? ''))!;
    expect(problem.textContent).toContain('“Meltdown chance” is set, but no mod may set it');
    expect(problem.textContent).not.toMatch(/Nuke explosion rand/i);
    const goTo = [...problem.querySelectorAll('button')].find((b) => b.textContent === 'Go to')!;
    await act(async () => goTo.click());
    for (let i = 0; i < 10; i++) await act(async () => { await new Promise((r) => setTimeout(r, 15)); });
    const removes = [...ed.querySelectorAll('button')].map((b) => b.getAttribute('aria-label') ?? b.textContent ?? '').filter((l) => /^Remove/.test(l));
    expect(removes.filter((l) => l.includes('Meltdown chance')).length).toBeGreaterThan(0);
    expect(removes.filter((l) => /Nuke explosion rand/i.test(l))).toEqual([]);
  });
});
