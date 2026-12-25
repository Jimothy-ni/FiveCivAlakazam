// @vitest-environment jsdom
/**
 * "Go to", end to end: a problem that names its field leads to it. Real validation runs (nothing here rewrites
 * an issue's `field`), so these tests hold the editors to the keys validation actually uses — a column
 * (`Combat`), `texts.Help`, `ext.availability`, `Leaders.<column>`, `guid`, `Civilization_CityNames` — not to
 * keys a mock made up. "Go to" opens the tab, then every closed fold around the control (plain
 * and lazy folds), and puts focus in it; the tab that holds it carries a marker.
 */
import { afterEach, describe, it, expect } from 'vitest';
import { newBuilding, newCivilization, newImprovement, newProject, newTweak, newUnit } from '../src/core/factory';
import type { ModProject } from '../src/core/types';
import { fieldCandidates } from '../src/renderer/src/editors/shared/widgets';
import { TABLE_FIELDS, type TableFields } from '../src/core/schema/tableFields';
import { buttonByText, click, mountApp, wait } from './support/renderer';
import { namesEdit, pickEdit } from './support/lists';

const editorTabs = (c: HTMLElement) => Array.from(c.querySelectorAll<HTMLElement>('.editor [role=tab]'));
const selectedTab = (c: HTMLElement) => editorTabs(c).find((t) => t.getAttribute('aria-selected') === 'true')?.textContent ?? '';
const tabNamed = (c: HTMLElement, start: string) => editorTabs(c).find((t) => t.textContent?.startsWith(start));
const problem = (c: HTMLElement, re: RegExp) => Array.from(c.querySelectorAll('.editor .fc-problems li')).find((li) => re.test(li.textContent ?? ''));

/** Open `name` from the side list (or Mod properties), find the problem matching `re`, and press its Go to. */
async function goTo(project: ModProject, name: string, re: RegExp) {
  const c = await mountApp(project);
  await click(buttonByText(c.querySelector('.fc-side')!, new RegExp(name))!);
  const li = problem(c, re);
  expect(li, `a problem matching ${re}`).toBeDefined();
  const button = li!.querySelector<HTMLButtonElement>('button:not(.rj-help)');
  expect(button?.textContent).toBe('Go to');
  return { c, press: async () => {
    await click(button!);
    await wait(150);
  } };
}

/** The field key focus landed in. */
const focusedField = () => document.activeElement?.closest('[data-field]')?.getAttribute('data-field');

describe('Go to, with real validation', () => {
  it('an extra-column value on a unit opens More settings, its fold, and the box', async () => {
    const project = newProject('Go to', 'T');
    const unit = newUnit('Raider');
    // A column of a More settings group (Range sits on Basics).
    unit.columns = { ...unit.columns, AirUnitCap: 'abc' };
    project.components.push(unit);
    const { c, press } = await goTo(project, 'Raider', /takes a number, but it is set to “abc”/);
    expect(tabNamed(c, 'More settings')!.querySelector('.rj-badge.rj-bad')?.textContent).toBe('1 error');
    expect(selectedTab(c)).not.toMatch(/^More settings/);
    await press();
    expect(selectedTab(c)).toMatch(/^More settings/);
    expect(document.activeElement?.tagName).toBe('INPUT');
    expect(focusedField()).toBe('AirUnitCap');
    expect((document.activeElement!.closest('details') as HTMLDetailsElement).open).toBe(true);
  });

  it("a tweak's column change opens the goal tab and the fold that holds it", async () => {
    const project = newProject('Go to', 'T');
    const tweak = newTweak('Cheaper warriors');
    tweak.columns = { WorkRate: 'lots' };
    project.components.push(tweak);
    const { c, press } = await goTo(project, 'Cheaper warriors', /takes a number, but it is set to “lots”/);
    expect(tabNamed(c, 'Abilities')!.querySelector('.rj-badge.rj-bad')).not.toBeNull();
    await press();
    expect(selectedTab(c)).toMatch(/^Abilities/);
    expect(focusedField()).toBe('WorkRate');
    expect((document.activeElement!.closest('details') as HTMLDetailsElement).open).toBe(true);
  });

  it("a leader’s personality value opens the Computer player tab and the folded personality", async () => {
    const project = newProject('Go to', 'T');
    const civ = newCivilization('Atlantis');
    civ.ext.leader.columns = { ...civ.ext.leader.columns, Boldness: 40 };
    project.components.push(civ);
    const { c, press } = await goTo(project, 'Atlantis', /personality value “Boldness”/i);
    expect(tabNamed(c, 'Computer player')!.querySelector('.rj-badge.rj-bad')).not.toBeNull();
    await press();
    expect(selectedTab(c)).toMatch(/^Computer player/);
    expect(focusedField()).toBe('Leaders.Boldness');
    const fold = document.activeElement!.closest('details[data-field="Leaders"]') as HTMLDetailsElement;
    expect(fold.open).toBe(true);
  });

  it("a city name with a control character opens Cities, text and speech and the city list", async () => {
    const project = newProject('Go to', 'T');
    const civ = newCivilization('Atlantis');
    civ.lists = { ...civ.lists, Civilization_CityNames: namesEdit('CityName', ['Poseidonia', 'Tide\tReach', 'Coral', 'Deep', 'Pearl', 'Shoal', 'Reef', 'Kelp']) };
    project.components.push(civ);
    const { c, press } = await goTo(project, 'Atlantis', /the box “City names”, at character \d+, has a tab/);
    await press();
    expect(selectedTab(c)).toMatch(/^Cities, text and speech/);
    expect(focusedField()).toBe('Civilization_CityNames');
  });

  it("the mod's GUID leads to its box in Mod properties", async () => {
    const project = newProject('Go to', 'T');
    project.properties.guid = 'not-a-guid';
    const { press } = await goTo(project, 'Mod properties', /The mod id .* is damaged/);
    await press();
    expect(focusedField()).toBe('guid');
    expect((document.activeElement as HTMLInputElement).value).toBe('not-a-guid');
  });

  it("a building's prerequisite and free building lead to their boxes, each on its own tab", async () => {
    const project = newProject('Go to', 'T');
    const b = newBuilding('Tide Hall');
    // Its needed buildings are a list since format 8 (by class): "Go to" lands on the list.
    b.lists = { Building_ClassesNeededInCity: { added: [{ BuildingClassType: 'BUILDINGCLASS_NOPE' }] } };
    b.columns = { ...b.columns, FreeBuilding: 'BUILDINGCLASS_GONE' };
    project.components.push(b);
    const first = await goTo(project, 'Tide Hall', /BUILDINGCLASS_NOPE/);
    await first.press();
    expect(focusedField()).toBe('Building_ClassesNeededInCity');
    expect(selectedTab(first.c)).toMatch(/^Where and when/);
    const li = problem(first.c, /“Free building in every city” is set to something/)!;
    await click(li.querySelector<HTMLButtonElement>('button:not(.rj-help)')!);
    await wait(150);
    expect(selectedTab(first.c)).toMatch(/^Empire and one-time effects/);
    expect(focusedField()).toBe('FreeBuilding');
  });

  it("an improvement with no terrains leads to its terrain list", async () => {
    const project = newProject('Go to', 'T');
    const imp = newImprovement('Kelp Farm');
    imp.lists = { ...imp.lists, Improvement_ValidTerrains: pickEdit('TerrainType', []) };
    project.components.push(imp);
    const { press } = await goTo(project, 'Kelp Farm', /nowhere to build it/);
    await press();
    expect(focusedField()).toBe('Improvement_ValidTerrains');
  });

  it("the unique ability’s free unit opens the Unique ability tab on the Free unit box", async () => {
    const project = newProject('Go to', 'T');
    const civ = newCivilization('Atlantis');
    civ.ext.ability.columns = { ...civ.ext.ability.columns, FreeUnit: 'UNITCLASS_NOPE' };
    project.components.push(civ);
    const { c, press } = await goTo(project, 'Atlantis', /“Free unit” is set to something/);
    await press();
    expect(selectedTab(c)).toMatch(/^Unique ability/);
    expect(focusedField()).toBe('FreeUnit');
    // The Free unit box itself, not the effect around it.
    expect(document.activeElement!.closest('.rj-field')?.textContent).toMatch(/^Free unit/);
  });

  it("the mod’s name leads to its box in Mod properties", async () => {
    const project = newProject('CON', 'T');
    const { press } = await goTo(project, 'Mod properties', /keeps for a device/);
    await press();
    expect(focusedField()).toBe('name');
    expect((document.activeElement as HTMLInputElement).value).toBe('CON');
  });

  it('offers no Go to for a problem that names no field', async () => {
    const project = newProject('Go to', 'T');
    project.components.push(newTweak('Empty tweak')); // changes nothing: a problem about the tweak as a whole
    const c = await mountApp(project);
    await click(buttonByText(c.querySelector('.fc-side')!, /Empty tweak/)!);
    const warning = problem(c, /does nothing yet/)!;
    const disclosure = warning.closest('details')!;
    expect(disclosure.open).toBe(false);
    expect(disclosure.querySelector('summary')?.textContent).toMatch(/warning/);
    await click(disclosure.querySelector('summary')!);
    expect(disclosure.open).toBe(true);
    expect(warning.querySelector<HTMLButtonElement>('button:not(.rj-help)')).toBeNull();
  });

  it('a civilization with no city names leads to the city list', async () => {
    const project = newProject('Go to', 'T');
    project.components.push(newCivilization('Atlantis'));
    const { c, press } = await goTo(project, 'Atlantis', /at least one city name/);
    await press();
    expect(selectedTab(c)).toMatch(/^Cities, text and speech/);
    expect(focusedField()).toBe('Civilization_CityNames');
  });
});

describe('fieldCandidates', () => {
  it('stands a validation field for the editor keys that may hold it, most specific first', () => {
    expect(fieldCandidates('Leaders.Boldness')).toEqual(['Leaders.Boldness', 'Leaders']);
    expect(fieldCandidates('Building_YieldChanges.YIELD_GOLD')).toEqual(['Building_YieldChanges.YIELD_GOLD', 'Building_YieldChanges']);
    expect(fieldCandidates('ext.leader.name')).toEqual(['ext.leader.name', 'ext.leader', 'ext']);
    expect(fieldCandidates('guid')).toEqual(['guid']);
  });
});

describe('Go to a column in a goal tab', () => {
  const units = TABLE_FIELDS.Units!;
  afterEach(() => {
    TABLE_FIELDS.Units = units;
  });
  /** Give the Units table these goal tabs only, with Range's group in `tab` and every other group in More settings. */
  const goalTabs = (tab: string) => {
    const tabs: TableFields['tabs'] = [{ id: 'basics', label: 'Basics' }, { id: 'fighting', label: 'Fighting' }, { id: 'text', label: 'Text and art' }];
    TABLE_FIELDS.Units = { ...units, tabs, groups: units.groups.map((g) => ({ ...g, tab: g.id === 'reach' ? tab : undefined })) };
  };

  it('a column in a goal tab of its own: Go to opens that tab, the fold and the box', async () => {
    goalTabs('fighting');
    const project = newProject('Go to', 'T');
    const unit = newUnit('Raider');
    unit.columns = { ...unit.columns, Range: 'abc' };
    project.components.push(unit);
    const { c, press } = await goTo(project, 'Raider', /takes a number, but it is set to “abc”/);
    expect(tabNamed(c, 'Fighting')!.querySelector('.rj-badge.rj-bad')).not.toBeNull();
    expect(tabNamed(c, 'More settings')?.querySelector('.rj-badge.rj-bad') ?? null).toBeNull();
    await press();
    expect(selectedTab(c)).toMatch(/^Fighting/);
    expect(focusedField()).toBe('Range');
  });

  it('a column whose group is appended to a hand-written tab (Basics): Go to opens Basics and the box', async () => {
    goalTabs('basics');
    const project = newProject('Go to', 'T');
    const unit = newUnit('Raider');
    unit.columns = { ...unit.columns, Range: 'abc' };
    project.components.push(unit);
    const { c, press } = await goTo(project, 'Raider', /takes a number, but it is set to “abc”/);
    await click(tabNamed(c, 'Text')!);
    await press();
    expect(selectedTab(c)).toMatch(/^Basics/);
    expect(focusedField()).toBe('Range');
    expect(c.querySelector('.editor-tabpanel [data-field="name"]')).not.toBeNull();
  });
});
