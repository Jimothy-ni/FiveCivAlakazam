/** Messages whose words come from the numbers the rule itself uses, and one message for one fault. */

import { describe, expect, it } from 'vitest';
import * as F from '../src/core/factory';
import { columnSpec } from '../src/core/schema/tableFields';
import type { ModComponent, TweakTarget } from '../src/core/types';
import { validateProject } from '../src/core/validate';
import { wholeHundredsWords } from '../src/core/wholeHundreds';

const issues = (...components: ModComponent[]) => validateProject({ ...F.newProject('Test Mod', 'x', { typePrefix: 'TST' }), components }).filter((i) => !i.todo && i.componentId !== null);
const change = (area: TweakTarget, existing: string, columns: object, lists: object = {}, name = 'The change') =>
  ({ ...F.newTweak(name), area, row: { existing }, columns, lists, texts: {}, ext: {} }) as ModComponent;
const said = (c: ModComponent, field: string, ...others: ModComponent[]) => issues(c, ...others).filter((i) => i.componentId === c.id && i.field === field).map((i) => `${i.severity} ${i.message}`);

describe('one wrong number, one limit', () => {
  it('is said by the box when the box refuses it, not again by a sum or a range', () => {
    const size = change('worldSize', 'WORLDSIZE_STANDARD', { ResearchPercent: 600, NumCitiesTechCostMod: 30 });
    expect(said(size, 'ResearchPercent')).toEqual([expect.stringContaining('from 1 to 500')]);
    expect(said(size, 'NumCitiesTechCostMod')).toEqual([expect.stringContaining('from 0 to 25')]);
    // Within the box's limits the sum still speaks.
    expect(said(change('worldSize', 'WORLDSIZE_STANDARD', { ResearchPercent: 450, NumCitiesTechCostMod: 25 }), 'ResearchPercent').join()).toContain('the game’s sum');
    expect(said(change('unit', 'UNIT_WARRIOR', { Moves: 5000 }), 'Moves')).toHaveLength(1);
  });

  it('is said once for each World Congress reward taken away', () => {
    const one = change('leagueProject', 'LEAGUE_PROJECT_WORLD_FAIR', { RewardTier1: null, RewardTier2: null, RewardTier3: null });
    const about = issues(one).filter((i) => i.field?.startsWith('RewardTier'));
    expect(about.map((i) => i.field).sort()).toEqual(['RewardTier1', 'RewardTier2', 'RewardTier3']);
    expect(about.every((i) => i.severity === 'error')).toBe(true);
  });
});

describe('numbers in words', () => {
  it('say what a number below 0 does where the game counts whole hundreds', () => {
    expect([-1, -100, -199].map((n) => wholeHundredsWords(n, false))).toEqual(Array(3).fill('this takes all of it away'));
    expect(wholeHundredsWords(-200, false)).toBe('this turns all of it into an equal loss');
    expect(wholeHundredsWords(-350, false)).toBe('this turns all of it into a loss 2 times as large');
    expect(wholeHundredsWords(-350, true)).toBe('this takes all of it away');
    expect(wholeHundredsWords(50, false)).toBe('this does nothing');
    expect(wholeHundredsWords(250, false)).toBe('this works as 200');
    expect(said(change('trait', 'TRAIT_OCEAN_MOVEMENT', { PlunderModifier: -250 }), 'PlunderModifier').join()).toContain('into an equal loss');
  });

  it('count the needed technologies the game reads by its rule, as the mod leaves it', () => {
    const TECHS = ['POTTERY', 'MINING', 'SAILING', 'CALENDAR', 'TRAPPING', 'THE_WHEEL', 'MASONRY'].map((t) => ({ PrereqTech: `TECH_${t}` }));
    const tech = { ...F.newTechnology('Alchemy'), lists: { Technology_PrereqTechs: { added: TECHS } } } as ModComponent;
    const rule = (n: number) => change('defines', '', { NUM_AND_TECH_PREREQS: n }, {}, 'Rules');
    const about = (...o: ModComponent[]) => said(tech, 'Technology_PrereqTechs', ...o).filter((m) => m.includes('the game reads'));
    expect(about()).toEqual([expect.stringContaining('reads only 6 of these')]);
    expect(about(rule(10))).toEqual([]);
    expect(about(rule(5))).toEqual([expect.stringContaining('reads only 5 of these')]);
  });

  it('name who lacks a unit when nearly everyone has it', () => {
    const rome = change('civilization', 'CIVILIZATION_ROME', {}, { Civilization_UnitClassOverrides: { added: [{ UnitClassType: 'UNITCLASS_ARCHER', UnitType: '' }] } });
    const yard = { ...F.newBuilding('Yard'), lists: { Building_FreeUnits: { added: [{ UnitType: 'UNIT_ARCHER', NumUnits: 1 }] } } } as ModComponent;
    const about = said(yard, 'Building_FreeUnits', rome).join();
    expect(about).toContain('Rome has no Archer');
    expect(about).not.toContain('only ');
  });

  it('name both of two land rules, whatever kind of Yes they hold', () => {
    const farm = { ...F.newImprovement('Hut'), columns: { InAdjacentFriendly: 2, OutsideBorders: 2 } } as ModComponent;
    expect(said(farm, 'whoseLand').join()).toMatch(/two rules at once \([^)]+; [^)]+\)/);
  });
});

describe('hints that state the game’s limits', () => {
  const hint = (table: string, column: string) => columnSpec(table, column)!.spec.hint!;
  it('say them as the game’s code has them', () => {
    // CvPlayer.cpp 11840-11847: the sum stops at the loss itself.
    expect(hint('Policies', 'WoundedUnitDamageMod')).toContain('-33 or lower removes the loss');
    // CvPlot.cpp 3425-3468: friendly territory is also land open to you.
    for (const c of ['FriendlyLandsModifier', 'FriendlyLandsAttackModifier', 'OutsideFriendlyLandsModifier', 'FriendlyHealChange', 'HealOutsideFriendly']) expect(hint('UnitPromotions', c), c).toContain('open to you');
    // CvPlayer.cpp 6534: it stops founding only; training is Trait_NoTrain's (6677).
    expect(hint('Traits', 'NoAnnexing')).toContain('It can still train Settlers');
    // CvCity.cpp 12302-12307: a city with no religion buys nothing with faith.
    expect(hint('Buildings', 'FaithCost')).toContain('any city that follows a religion');
    expect(said({ ...F.newBuilding('Shrine'), columns: { FaithCost: 100 } } as ModComponent, 'UnlockedByBelief').join()).toContain('any city that follows a religion');
  });
});
