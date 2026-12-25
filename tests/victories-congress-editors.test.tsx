// @vitest-environment jsdom
/**
 * A new victory (its conditions, the counts its lists ask for, its awards, its
 * Hall of Fame line; never the conditions the game cannot meet or never reads), a change to the Science victory (its
 * end-screen picture and sound, or one of its own), a new special session (its votes offer only resolutions whose proposer picks nothing,
 * this mod's included) and a new World Congress project (its rewards, this mod's included, and its own picture).
 */
import { afterEach, describe, expect, it } from 'vitest';
import { act } from 'react';
import { newLeagueProject, newLeagueReward, newLeagueSession, newResolution, newTweak, newVictory, newVictoryAward } from '../src/core/factory';
import type { TweakComponent } from '../src/core/types';
import { field, mountOn, tab, tabNames } from './support/clonedEditor';
import { openIntro, unmountAll } from './support/renderer';

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
afterEach(() => unmountAll());

const text = (c: HTMLElement) => c.querySelector('.editor')!.textContent ?? '';

/** Every choice a picker inside `el` offers: a native select's options, or a searchable picker's once focused. */
async function choicesIn(el: Element): Promise<string[]> {
  const select = el.querySelector('select');
  if (select) return Array.from(select.options).map((o) => o.textContent ?? '');
  const input = el.querySelector('.fc-combobox input') as HTMLInputElement | null;
  expect(input, 'a picker').toBeTruthy();
  await act(async () => {
    input!.focus(); input!.click();
  });
  return Array.from(input!.closest('.fc-combobox')!.querySelectorAll('[role=option]')).map((o) => o.textContent ?? '');
}

async function openFolds(c: HTMLElement) {
  for (const d of Array.from(c.querySelectorAll<HTMLDetailsElement>('.editor details'))) {
    await act(async () => {
      d.open = true;
      d.dispatchEvent(new Event('toggle'));
    });
  }
}

describe('the victory editor', () => {
  it('says what a new victory is, and offers its conditions, counts and awards, never the ones the game cannot use', async () => {
    const { c } = await mountOn([newVictory('Population Victory')], 'Population Victory');
    expect(tabNames(c)).toEqual(expect.arrayContaining(['Basics', 'What a team needs', 'Victory points']));
    await openIntro(c);
    expect(text(c)).toMatch(/Every condition it has must be met together, and the game checks each team every turn once 10 turns have passed/);
    expect(text(c)).toMatch(/the end screen should show the Time victory’s picture/);
    for (const key of ['row', 'WinsGame', 'texts.VictoryStatement']) expect(field(c, key), key).toBeTruthy();
    await tab(c, 'What a team needs');
    for (const key of ['PopulationPercentLead', 'LandPercent', 'Conquest', 'TargetScore', 'BuildingClass_VictoryThresholds', 'Project_VictoryThresholds']) expect(field(c, key), key).toBeTruthy();
    for (const key of ['ReligionInAllCities', 'VictoryDelayTurns', 'VictoryBackground', 'Audio']) expect(field(c, key), key).toBeNull();
    await tab(c, 'Victory points');
    expect(field(c, 'VictoryPointAwards')).toBeTruthy();
    expect(text(c)).not.toMatch(/VICTORY_|PROJECT_SS|BUILDINGCLASS_/);
  });

  it('a change to the Science victory picks its end-screen picture and sound from the game’s five', async () => {
    const t: TweakComponent = { ...newTweak('Science victory changes'), area: 'victory', row: { existing: 'VICTORY_SPACE_RACE' } };
    const { c } = await mountOn([t], 'Science victory changes');
    await openFolds(c);
    const picture = field(c, 'VictoryBackground')!;
    expect(picture).toBeTruthy();
    expect(await choicesIn(picture)).toEqual(expect.arrayContaining(['Cultural victory’s picture', 'Science victory’s picture (the spaceship)']));
    expect(field(c, 'Audio')).toBeTruthy();
    // Or a picture of its own, in the box's words.
    expect(field(c, 'assets.victoryPicture')?.textContent).toMatch(/End screen picture, your own/);
  });

  it('a victory points award has its points, cities and city size', async () => {
    const { c } = await mountOn([newVictoryAward('Ten Cities')], 'Ten Cities');
    for (const key of ['NumVictoryPoints', 'NumCities', 'CityPopulation']) expect(field(c, key), key).toBeTruthy();
    expect(text(c)).toMatch(/count only with a victory “Won by victory points” and a technology that ends the game/);
  });
});

describe('the World Congress editors', () => {
  it('a session’s votes offer only resolutions whose proposer picks nothing, this mod’s included', async () => {
    const plain = newResolution('Plain Accord');
    const luxury = { ...newResolution('Luxury Accord'), columns: { CulturePerWonder: 0, ResourceQuantity: 1 } };
    const { c } = await mountOn([plain, luxury, newLeagueSession('Moon Council')], 'Moon Council');
    await openFolds(c);
    const choices = await choicesIn(field(c, 'ImmediateProposal')!);
    expect(choices).toEqual(expect.arrayContaining(['Choose Host', 'Plain Accord (this mod)']));
    expect(choices).not.toContain('Luxury Accord (this mod)');
    expect(choices).not.toContain('Ban Luxury');
  });

  it('a game resolution this mod changed to ask for a pick is no longer offered as a session’s vote', async () => {
    const army: TweakComponent = { ...newTweak('Army changes'), area: 'resolution', row: { existing: 'RESOLUTION_STANDING_ARMY_TAX' }, columns: { HolyCityTourism: 50 } };
    const { c } = await mountOn([army, newLeagueSession('Senate')], 'Senate');
    await openFolds(c);
    const choices = await choicesIn(field(c, 'ImmediateProposal')!);
    expect(choices).toContain('Choose Host');
    expect(choices).not.toContain('Standing Army Tax');
  });

  it('a new project picks its rewards, this mod’s included, and has a picture of its own', async () => {
    const reward = newLeagueReward('Moon Rock');
    const { c } = await mountOn([reward, newLeagueProject('Moon Base')], 'Moon Base');
    await openIntro(c);
    expect(text(c)).toMatch(/It comes with its own city focus for that, and with a resolution that starts it/);
    expect(field(c, 'assets.projectSplash')).toBeTruthy();
    await tab(c, 'Rewards');
    const choices = await choicesIn(field(c, 'RewardTier3')!);
    expect(choices).toEqual(expect.arrayContaining(['Moon Rock (this mod)', 'Hosted Fair (World’s Fair, top reward)']));
  });

  it('a stale session vote is said in words; a changed game resolution picking nothing is offered back', async () => {
    const luxury = { ...newResolution('Plain Accord'), columns: { CulturePerWonder: 0, ResourceQuantity: 1 } };
    const embargo: TweakComponent = { ...newTweak('Embargo changes'), area: 'resolution', row: { existing: 'RESOLUTION_PLAYER_EMBARGO' }, columns: { EmbargoPlayer: 0, GoldPerTurn: 1 } };
    const s = { ...newLeagueSession('Senate'), columns: { EraTrigger: 'ERA_FUTURE', ImmediateProposal: 'RESOLUTION_PLAIN_ACCORD' } };
    const { c } = await mountOn([luxury, embargo, s], 'Senate');
    await openFolds(c);
    const choices = await choicesIn(field(c, 'ImmediateProposal')!);
    expect(choices).toContain('Plain Accord (this mod), asks for a pick');
    expect(choices).toContain('Embargo');
    expect(choices.join(' ')).not.toMatch(/RESOLUTION_/);
  });

  it('Choose Host’s change shows why its effects are not offered', async () => {
    const host: TweakComponent = { ...newTweak('Host changes'), area: 'resolution', row: { existing: 'RESOLUTION_CHANGE_LEAGUE_HOST' } };
    const { c } = await mountOn([host], 'Host changes');
    await tab(c, 'What it does');
    await openFolds(c);
    expect(field(c, 'GoldPerTurn')).toBeNull();
    expect(text(c)).toMatch(/Not offered on World Leader or Choose Host/);
  });

  it('a victory’s project rows are a picker of projects', async () => {
    const sci: TweakComponent = { ...newTweak('Science changes'), area: 'victory', row: { existing: 'VICTORY_SPACE_RACE' }, lists: { Project_VictoryThresholds: { added: [{ ProjectType: 'PROJECT_SS_BOOSTER', Threshold: 2, MinThreshold: 2 }] } } };
    const r = await mountOn([sci], 'Science changes');
    await tab(r.c, 'What a team needs');
    const row = field(r.c, 'Project_VictoryThresholds#0')!;
    expect(row).toBeTruthy();
    expect(await choicesIn(row)).toEqual(expect.arrayContaining(['Spaceship booster']));
    expect(text(r.c)).not.toMatch(/PROJECT_SS/);
  });
});

describe('stray lists on a change', () => {
  it('rows of a table its area does not write are listed with Remove, where Go to lands', async () => {
    const t: TweakComponent = { ...newTweak('Name changes'), area: 'leagueName', row: { existing: 'LEAGUE_NAME_CONGRESS' }, lists: { Unit_Flavors: { added: [{ FlavorType: 'FLAVOR_OFFENSE', Flavor: 2 }] } } };
    const { c } = await mountOn([t], 'Name changes');
    const box = field(c, 'strayLists')!;
    expect(box).toBeTruthy();
    expect(box.querySelector('button[aria-label^="Remove"]')).toBeTruthy();
  });
});
