// @vitest-environment jsdom
/**
 * The warnings of look-alikes, upgrades and a leader's numbers show in an item's problems list with "Go to", and Go to
 * lands on the box each names (real validation, as tests/renderer-editor-goto.test.tsx does for others).
 */
import { afterEach, describe, expect, it } from 'vitest';
import { newBuilding, newCivilization, newProject, newUnit } from '../src/core/factory';
import type { CivilizationComponent, ModProject } from '../src/core/types';
import { buttonByText, click, mountApp, wait } from './support/renderer';

const problem = (c: HTMLElement, re: RegExp) => Array.from(c.querySelectorAll('.editor .fc-problems li')).find((li) => re.test(li.textContent ?? ''));
const focusedField = () => document.activeElement?.closest('[data-field]')?.getAttribute('data-field');

async function goTo(project: ModProject, name: string, re: RegExp) {
  const c = await mountApp(project);
  await click(buttonByText(c.querySelector('.fc-side')!, new RegExp(name))!);
  const li = problem(c, re);
  expect(li, `a problem matching ${re}`).toBeDefined();
  const button = li!.querySelector<HTMLButtonElement>('button:not(.rj-help)');
  expect(button?.textContent).toBe('Go to');
  await click(button!);
  await wait(150);
  return c;
}

afterEach(() => {
  document.body.innerHTML = '';
});

describe('the warnings lead to their boxes', () => {
  const setup = () => {
    const project = newProject('Go to', 'T', { typePrefix: 'LA' });
    const civ = newCivilization('Pebbleland');
    civ.ext.leader.name = 'Mora Reed';
    civ.ext.leader.columns = { Boldness: 11 };
    civ.lists = { Leader_Flavors: { added: [{ FlavorType: 'FLAVOR_OFFENSE', Flavor: 8 }] } };
    const unit = newUnit('Halberdier');
    unit.row = { new: 'UNIT_PIKEMAN' };
    unit.ext = { availability: { mode: 'unique', civilizationComponentId: civ.id } };
    const wat = newBuilding('Kloster');
    wat.row = { new: 'BUILDING_UNIVERSITY' };
    wat.ext = { availability: { mode: 'unique', civilizationComponentId: civ.id } };
    wat.lists = { Building_YieldChanges: { added: [{ YieldType: 'YIELD_CULTURE', Yield: 3 }] } };
    project.components.push(civ, unit, wat);
    return project;
  };

  it('a personality number and blank goals: their boxes on the Computer player tab', async () => {
    await goTo(setup(), 'Pebbleland', /“Boldness” is 11, higher than any/);
    expect(focusedField()).toBe('Leaders.Boldness');
    document.body.innerHTML = '';
    // The goals' fold opens with focus in the first blank goal's box (Offence is set, so Defence).
    await goTo(setup(), 'Pebbleland', /goals empty/);
    expect(focusedField()).toBe('Leader_Flavors.FLAVOR_DEFENSE');
    expect((document.activeElement!.closest('details[data-field="Leader_Flavors"]') as HTMLDetailsElement).open).toBe(true);
  });

  it('an upgrade that changes kind: the unit’s upgrade box', async () => {
    await goTo(setup(), 'Halberdier', /different kind of unit/);
    expect(focusedField()).toBe('Unit_ClassUpgrades');
  });

  it('a look-alike on a column: the ability’s box and the unit’s strength', async () => {
    const project = setup();
    const civ = project.components[0] as CivilizationComponent;
    civ.ext.ability.columns = { FasterInHills: 1 };
    const hoplite = newUnit('Shield Bearer');
    hoplite.row = { new: 'UNIT_SPEARMAN' };
    hoplite.ext = { availability: { mode: 'unique', civilizationComponentId: civ.id } };
    hoplite.columns = { Combat: 13 };
    project.components.push(hoplite);
    await goTo(project, 'Pebbleland', /Faster movement in hills, as Inca’s ability/);
    expect(focusedField()).toBe('FasterInHills');
    document.body.innerHTML = '';
    await goTo(project, 'Shield Bearer', /close to Greece’s Hoplite/);
    expect(focusedField()).toBe('Combat');
  });

  it('a look-alike: the list that holds the matching effect', async () => {
    await goTo(setup(), 'Kloster', /close to Siam’s Wat/);
    expect(focusedField()).toMatch(/^Building_YieldChanges/);
  });
});
