import { expect, it } from 'vitest';
import { newAiLeaning, newProject, newTweak } from '../src/core/factory';
import { generateMod } from '../src/core/generate';
import { validateProject } from '../src/core/validate';
import type { ModComponent, TweakTarget } from '../src/core/types';

function change(area: TweakTarget, type: string) {
  const t = newTweak('Test');
  t.area = area;
  t.row = { existing: type };
  return t;
}

function project(...items: ModComponent[]) {
  const mod = newProject('Strategy checks', 'Test');
  mod.components.push(...items);
  return mod;
}

it('counts UTF-8 bytes, including the terminator, for every kind of advice', () => {
  for (const item of [
    newAiLeaning('New advice'),
    change('militaryStrategy', 'MILITARYAISTRATEGY_AT_WAR'),
    change('cityStrategy', 'AICITYSTRATEGY_SMALL_CITY'),
    change('economicStrategy', 'ECONOMICAISTRATEGY_LOSING_MONEY'),
  ]) {
    item.columns.Advisor = 'ECONOMIC';
    const errors = () => validateProject(project(item)).filter((i) => i.severity === 'error' && i.field === 'texts.AdvisorCounsel');
    item.texts.AdvisorCounsel = 'é'.repeat(255) + '.';
    expect(errors()).toEqual([]);
    item.texts.AdvisorCounsel += '.';
    expect(errors()).toMatchObject([{ message: expect.stringContaining('512 of the 511') }]);
  }
});

it('never promises a player advice they cannot see and rejects invalid advisor names', () => {
  const item = newAiLeaning('New advice');
  item.texts.AdvisorCounsel = 'Consider another city.';
  item.ext.who = 'cityStates';
  item.columns.Advisor = 'ECONOMIC';
  expect(generateMod(project(item)).explain[0]!.details.join(' ')).toContain('never shown');
  item.columns.Advisor = 'UNKNOWN';
  expect(validateProject(project(item))).toContainEqual(expect.objectContaining({ severity: 'error', field: 'Advisor' }));
});

it('detects contradictory exclusions even when one comes from the game, but allows a later correction', () => {
  const row = 'MILITARYAISTRATEGY_AT_WAR';
  const first = change('militaryStrategy', row);
  first.columns.OnlyMinorCivs = 1;
  const second = change('militaryStrategy', row);
  second.columns.NoMinorCivs = 0;
  const conflicts = (...items: ModComponent[]) => validateProject(project(...items)).filter((i) => i.message.includes('No player can run'));
  expect(conflicts(first)).toMatchObject([{ severity: 'warning', field: 'OnlyMinorCivs' }]);
  expect(conflicts(first, second)).toEqual([]);
  second.columns.TechPrereq = second.columns.TechObsolete = 'TECH_WRITING';
  expect(validateProject(project(second)).some((i) => i.message.includes('same technology'))).toBe(true);
});

it('refuses a missing first civilian slot and incomplete new places', () => {
  const scout = change('formation', 'MUFORMATION_QUICK_COLONY_SETTLER');
  const table = 'MultiUnitFormation_SlotEntries';
  const errors = () => validateProject(project(scout)).filter((i) => i.field === table && i.severity === 'error');
  scout.lists = { [table]: { removed: [{ Place: 1 }] } };
  expect(errors()).toMatchObject([{ message: expect.stringContaining('first place') }]);
  scout.lists = { [table]: { added: [{ Place: 2 }] } };
  expect(errors()).toHaveLength(3);
  const escort = change('formation', 'MUFORMATION_MERCHANT_ESCORT');
  escort.lists = { [table]: { removed: [{ Place: 1 }] } };
  expect(validateProject(project(escort)).some((i) => i.message.includes('place 2 is now first'))).toBe(true);
});

it('checks the city strategy stop technology even though every game row leaves it blank', () => {
  const city = change('cityStrategy', 'AICITYSTRATEGY_SMALL_CITY');
  const errors = () => validateProject(project(city)).filter((i) => i.severity === 'error' && i.field === 'TechObsolete');
  city.columns.TechObsolete = 'TECH_MISSING';
  expect(errors()).toHaveLength(1);
  city.columns.TechObsolete = 'TECH_WRITING';
  expect(errors()).toHaveLength(0);
});
