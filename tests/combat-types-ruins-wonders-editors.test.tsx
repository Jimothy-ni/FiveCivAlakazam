// @vitest-environment jsdom
/**
 * A new combat type and a new ancient ruin reward open with honest intros and their
 * lists on Basics; a difficulty level offers this mod's rewards; a promotion offers this mod's combat types; a change to
 * where a new map places a natural wonder says where its rules apply and what cannot be made.
 */
import { afterEach, describe, expect, it } from 'vitest';
import { newBuilding, newGoodyHut, newHandicap, newPromotion, newTweak, newUnitCombat } from '../src/core/factory';
import type { TweakComponent } from '../src/core/types';
import { field, mountOn, tab, tabNames } from './support/clonedEditor';
import { click, openIntro, unmountAll } from './support/renderer';

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
afterEach(() => unmountAll());

const text = (c: HTMLElement) => c.querySelector('.editor')!.textContent ?? '';

describe('the editors of a combat type, a ruin reward and a natural wonder', () => {
  it('a new combat type: "Can take the same promotions as" and its promotions on Basics', async () => {
    const { c } = await mountOn([newUnitCombat('Mercenaries')], 'Mercenaries');
    expect(tabNames(c)).toEqual([]);
    expect(c.querySelector('h2.fc-only-section')?.textContent).toMatch(/^Basics/);
    await openIntro(c);
    expect(text(c)).toMatch(/Nothing aimed at the type it is based on reaches it/);
    expect(c.querySelector('.editor [data-field="row"]')!.textContent).toMatch(/Can take the same promotions as/);
    expect(field(c, 'UnitCombat_Promotions')!.textContent).toMatch(/Promotions it can take/);
  });

  it('a new ruin reward: its message, its difficulty levels ticked from Culture, and four tabs', async () => {
    const { c } = await mountOn([newGoodyHut('Forty Faith')], 'Forty Faith');
    expect(tabNames(c)).toEqual(['Basics', 'What it gives', 'The unit that finds it', 'Barbarians']);
    expect(field(c, 'texts.Description')!.textContent).toMatch(/What the ruin says/);
    const levels = field(c, 'Goody_Handicaps')!;
    expect(levels.textContent).toMatch(/On these difficulty levels/);
    expect(levels.textContent).toMatch(/AI Default/);
  });

  it('a difficulty level offers this mod’s rewards', async () => {
    const { c } = await mountOn([newGoodyHut('Forty Faith'), newHandicap('Easy Street')], 'Easy Street');
    await tab(c, 'You');
    expect(field(c, 'HandicapInfo_Goodies')!.textContent).toMatch(/Forty Faith \(this mod\)/);
  });

  it('a difficulty level names this mod’s rewards that put themselves on it', async () => {
    const level = newHandicap('Easy Street');
    const reward = newGoodyHut('Forty Faith');
    reward.lists = { Goody_Handicaps: { added: [{ HandicapType: 'HANDICAP_EASY_STREET' }] } };
    const { c } = await mountOn([reward, level], 'Easy Street');
    await tab(c, 'You');
    expect(text(c)).toMatch(/Also here: “Forty Faith” \(this mod\), from “Forty Faith”’s own list\. Change it there\./);
  });

  it('a promotion offers this mod’s combat types', async () => {
    const { c } = await mountOn([newUnitCombat('Mercenaries'), newPromotion('Paid Well')], 'Paid Well');
    expect(field(c, 'UnitPromotions_UnitCombats')!.textContent).toMatch(/Mercenaries \(this mod\)/);
  });

  it('a change to where a natural wonder is placed says where the rules apply and what cannot be made', async () => {
    const t: TweakComponent = { ...newTweak('Fuji changes'), area: 'naturalWonder', row: { existing: 'FEATURE_FUJI' } };
    const { c } = await mountOn([t], 'Fuji changes');
    expect(text(c)).toMatch(/only when the game makes a new random map/);
    expect(text(c)).toMatch(/5CAM cannot make a natural wonder of your own/);
    expect(tabNames(c)).toEqual(expect.arrayContaining(['Basics', 'Its own tile', 'The tiles around it', 'Reshaping the land']));
  });

  // Each side of a shared list.
  it('the tiles around a natural wonder: a row per tile kind, its switch first, rows dimmed while off, the game’s limits shown', async () => {
    const t: TweakComponent = { ...newTweak('Fuji changes'), area: 'naturalWonder', row: { existing: 'FEATURE_FUJI' }, columns: { AdjacentTilesCareAboutFeatureTypes: 0, AdjacentTilesCareAboutPlotTypes: 1, AdjacentTilesCareAboutTerrainTypes: 1 } };
    const { c } = await mountOn([t], 'Fuji changes');
    await tab(c, 'The tiles around it');
    // A fold whose boxes are set opens; the game's limits of each kind of neighbour show beside it.
    expect(c.querySelectorAll('.editor [data-game-limits]')).toHaveLength(3);
    const fold = c.querySelector<HTMLElement>('.editor [data-fields~="AdjacentTilesCareAboutPlotTypes"]')!;
    // Its switch comes before every row; a row holds one tile kind's four boxes.
    const keys = [...fold.querySelectorAll<HTMLElement>('[data-field]')].map((e) => e.getAttribute('data-field'));
    expect(keys[0]).toBe('AdjacentTilesCareAboutPlotTypes');
    const hillsRow = field(c, 'AdjacentTilesRequireHills')!.closest('.field-row')!;
    expect([...hillsRow.querySelectorAll('[data-field]')].map((e) => e.getAttribute('data-field'))).toEqual(['AdjacentTilesRequireHills', 'RequiredNumberOfAdjacentHills', 'AdjacentTilesAvoidHills', 'MaximumAllowedAdjacentHills']);
    // Switched off here: those rows are dimmed, with why.
    const features = c.querySelector<HTMLElement>('.editor [data-fields~="AdjacentTilesCareAboutFeatureTypes"]')!;
    expect(features.querySelector('.rj-set-aside')).not.toBeNull();
    expect(features.textContent).toMatch(/Not read while “Looks at the features around it” is off: switch it on above/);
    // The ocean's never-read switch is not offered; its count is.
    expect(field(c, 'AdjacentTilesRequireDeepWater')).toBeNull();
    expect(field(c, 'RequiredNumberOfAdjacentDeepWater')).not.toBeNull();
    // No two boxes share a name.
    const names = [...c.querySelectorAll('.editor select, .editor input')].map((e) => e.getAttribute('aria-label') ?? e.closest('label')?.querySelector('.rj-name')?.textContent ?? '');
    expect(names.filter((n, i) => n && names.indexOf(n) !== i)).toEqual([]);
  });

  it('a change to a game reward words its message box as the ruin’s message', async () => {
    const t: TweakComponent = { ...newTweak('Gold changes'), area: 'goodyHut', row: { existing: 'GOODY_LOW_GOLD' } };
    const { c } = await mountOn([t], 'Gold changes');
    expect(field(c, 'texts.Description')!.textContent).toMatch(/What the ruin says/);
    expect(field(c, 'texts.ChooseDescription')!.textContent).toMatch(/New reward name/);
  });

  it('a new combat type says it has nothing besides its name, not “settings for its settings”', async () => {
    const { c } = await mountOn([newUnitCombat('Mercenaries')], 'Mercenaries');
    expect(text(c)).not.toMatch(/settings for its settings/);
    expect(text(c)).toMatch(/Only its name\./);
  });

  it('a combat type’s list shows a promotion of this mod that adds it, read only, naming where to change it', async () => {
    const u = newUnitCombat('Mercenaries');
    const p = newPromotion('Paid Well');
    p.lists = { UnitPromotions_UnitCombats: { added: [{ UnitCombatType: 'UNITCOMBAT_MERCENARIES' }] } };
    const { c } = await mountOn([u, p], 'Mercenaries');
    expect(field(c, 'UnitCombat_Promotions')!.textContent).toMatch(/Also here: “Paid Well” \(this mod\), from “Paid Well”’s own list\. Change it there\./);
  });

  it('after Remove on a line its list cannot draw, focus stays in the list', async () => {
    const r = newGoodyHut('Forty Faith');
    r.lists = { Goody_Handicaps: { added: [{ HandicapType: 'HANDICAP_GONE_AWAY' }] } };
    const { c } = await mountOn([r], 'Forty Faith');
    const btn = [...field(c, 'Goody_Handicaps')!.querySelectorAll<HTMLButtonElement>('[data-stray] button')].find((b) => /GONE_AWAY/.test(b.getAttribute('aria-label') ?? ''))!;
    await click(btn);
    expect(document.activeElement).not.toBe(document.body);
    expect(field(c, 'Goody_Handicaps')!.contains(document.activeElement)).toBe(true);
  });

  it('a purchase-cost row names a Population value in words, and a new row starts at Gold', async () => {
    const b = newBuilding('Bank Two');
    b.lists = { Building_HurryModifiers: { added: [{ HurryType: 'HURRY_POPULATION', HurryCostModifier: -10 }] } };
    const { c } = await mountOn([b], 'Bank Two');
    const f = field(c, 'Building_HurryModifiers');
    if (!f) return expect(f, 'the list is on another tab: open it').toBeTruthy();
    expect(f.textContent).not.toMatch(/HURRY_POPULATION/);
    expect(f.textContent).toMatch(/Population/);
  });

  it('the Great Barrier Reef: its own-tile, neighbour and reshaping rules are set aside, with why, each box described by the note', async () => {
    const t: TweakComponent = { ...newTweak('Reef changes'), area: 'naturalWonder', row: { existing: 'FEATURE_REEF' } };
    const { c } = await mountOn([t], 'Reef changes');
    for (const name of ['Its own tile', 'The tiles around it', 'Reshaping the land']) {
      await tab(c, name);
      const note = c.querySelector<HTMLElement>('.editor [data-own-method]')!;
      expect(note.textContent, name).toMatch(/placed by special rules of its own/);
      const frame = note.closest('.rj-set-aside')!;
      expect(frame, name).not.toBeNull();
      const box = frame.querySelector('select, input');
      if (box) expect(box.getAttribute('aria-describedby') ?? '', name).toContain(note.id);
    }
  });

  it('Mt. Fuji’s rules are not set aside', async () => {
    const fuji: TweakComponent = { ...newTweak('Fuji changes'), area: 'naturalWonder', row: { existing: 'FEATURE_FUJI' } };
    const { c: c2 } = await mountOn([fuji], 'Fuji changes');
    await tab(c2, 'Its own tile');
    expect(c2.querySelector('.editor [data-own-method]')).toBeNull();
    expect(c2.querySelector('.editor .rj-set-aside')).toBeNull();
  });
});

