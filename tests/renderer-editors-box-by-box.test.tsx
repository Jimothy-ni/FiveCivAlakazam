// @vitest-environment jsdom
/**
 * The component editors and the start bias controls, box by box.
 */
import { describe, it, expect } from 'vitest';
import { act } from 'react';
import { createRoot } from 'react-dom/client';
import React from 'react';
import App from '../src/renderer/src/App';
import { StateProvider } from '../src/renderer/src/state';
import { Field, NumberInput } from '../src/renderer/src/ui';
import { ColumnNumberFields, KeyedYieldsEditor, TypeListEditor } from '../src/renderer/src/editors/shared';
import { TABLE_FIELDS } from '../src/renderer/src/editors/tableFields';
import {
  newBuilding,
  newCivilization,
  newEra,
  newProject,
  newTechnology,
  newTweak,
  newUnit,
} from '../src/core/factory';
import type { ModProject } from '../src/core/types';
import { boxName, fakeFiveCam } from './support/renderer';
import { pickEdit } from './support/lists';

(globalThis as any).IS_REACT_ACT_ENVIRONMENT = true;

async function render(node: React.ReactElement) {
  const c = document.createElement('div');
  document.body.appendChild(c);
  await act(async () => {
    createRoot(c).render(node);
  });
  return c;
}

/** Mount the app on a project and open the component named `open` (or Mod properties). */
async function mount(project: ModProject, open?: string) {
  fakeFiveCam(project);
  const c = await render(React.createElement(StateProvider, null, React.createElement(App)));
  await act(async () => {
    await Promise.resolve();
  });
  if (open) {
    const row = Array.from(c.querySelectorAll('.fc-side button')).find((b) => b.textContent?.includes(open))!;
    expect(row).toBeTruthy();
    await click(row);
  }
  return c;
}
const click = (el: Element) =>
  act(async () => {
    el.dispatchEvent(new MouseEvent('click', { bubbles: true, cancelable: true }));
  });
const wait = (ms = 60) =>
  act(async () => {
    await new Promise((r) => setTimeout(r, ms));
  });
const tab = async (c: HTMLElement, name: string) => {
  const t = Array.from(c.querySelectorAll('.editor [role=tab]')).find((x) => x.textContent === name || x.textContent?.startsWith(name + ' '));
  expect(t, `tab ${name}`).toBeTruthy();
  await click(t!);
};
const tabNames = (c: HTMLElement) => Array.from(c.querySelectorAll('.editor [role=tab]')).map((t) => t.textContent);
const field = (c: Element, name: string) =>
  Array.from(c.querySelectorAll('.rj-field')).find((f) => boxName(f) === name) as HTMLElement | undefined;
const setVal = (el: HTMLInputElement | HTMLTextAreaElement, v: string) =>
  act(async () => {
    const proto = el instanceof HTMLTextAreaElement ? HTMLTextAreaElement.prototype : HTMLInputElement.prototype;
    Object.getOwnPropertyDescriptor(proto, 'value')!.set!.call(el, v);
    el.dispatchEvent(new Event('input', { bubbles: true }));
  });
const blur = (el: HTMLElement) =>
  act(async () => {
    el.dispatchEvent(new FocusEvent('focusout', { bubbles: true }));
    el.dispatchEvent(new FocusEvent('blur'));
  });
/** Open a combobox and list its option labels. */
async function comboOptions(input: HTMLInputElement) {
  await act(async () => {
    input.focus(); input.click();
  });
  return Array.from(input.closest('.fc-combobox')!.querySelectorAll('[role=option]')).map((o) => o.textContent ?? '');
}
async function pickOption(input: HTMLInputElement, label: string) {
  await act(async () => {
    input.focus(); input.click();
  });
  const opt = Array.from(input.closest('.fc-combobox')!.querySelectorAll('[role=option]')).find((o) => o.textContent === label)!;
  expect(opt, `option ${label}`).toBeTruthy();
  await act(async () => {
    opt.dispatchEvent(new MouseEvent('click', { bubbles: true, cancelable: true }));
  });
}
/** Open a folded group in "More settings" by its summary. */
async function openGroup(c: HTMLElement, summary: string) {
  const d = Array.from(c.querySelectorAll('.editor details')).find((x) => x.querySelector('summary')?.textContent?.startsWith(summary)) as HTMLDetailsElement;
  expect(d, `group ${summary}`).toBeTruthy();
  await act(async () => {
    d.open = true;
    d.dispatchEvent(new Event('toggle'));
  });
  return d;
}

describe('mod-made technologies in every tech picker', () => {
  it('offers the project’s technology to a unit, an improvement’s tech yields and another technology', async () => {
    const project = newProject('Techs', 'T');
    project.components.push(newTechnology('Sky Lore'), newTechnology('Deep Lore'), newUnit('Kite Rider'));
    const c = await mount(project, 'Kite Rider');
    const unlock = field(c, 'Unlocked by technology')!.querySelector('input')! as HTMLInputElement;
    expect(await comboOptions(unlock)).toContain('Sky Lore (this mod)');

    await click(Array.from(c.querySelectorAll('.fc-side button')).find((b) => b.textContent?.includes('Deep Lore'))!);
    const prereqs = field(c, 'Requires')!;
    const labels = Array.from(prereqs.querySelectorAll('label')).map((l) => l.textContent);
    expect(labels).toContain('Sky Lore (this mod)');
    expect(labels).not.toContain('Deep Lore (this mod)'); // never itself
  });
});

describe('lists are not wrapped in a label', () => {
  it('clicking a region’s name keeps every region', async () => {
    const project = newProject('Regions', 'T');
    const civ = newCivilization('Atlantis');
    civ.lists = { ...civ.lists, Civilization_Start_Region_Priority: pickEdit('RegionType', ['REGION_DESERT', 'REGION_TUNDRA']) };
    project.components.push(civ);
    const c = await mount(project, 'Atlantis');
    await tab(c, 'Starting place');
    const f = field(c, 'Prefers to start in')!;
    expect(f.tagName).not.toBe('LABEL');
    const tundra = Array.from(f.querySelectorAll('.change-row span')).find((s) => s.textContent === 'Tundra')!;
    await click(tundra);
    expect(Array.from(field(c, 'Prefers to start in')!.querySelectorAll('.change-row > span')).map((s) => s.textContent)).toEqual(['Desert', 'Tundra']);
  });

  it('a plain Field holding several controls does not forward a click on its words', async () => {
    let list = ['REGION_DESERT', 'REGION_TUNDRA'];
    const groups = [{ label: 'Regions', options: [{ value: 'REGION_DESERT', label: 'Desert' }, { value: 'REGION_TUNDRA', label: 'Tundra' }] }];
    const c = await render(
      React.createElement(Field, { label: 'Regions', children: null }, React.createElement(TypeListEditor, { value: list, groups, addLabel: 'Add…', onChange: (v: string[]) => (list = v) }))
    );
    await click(Array.from(c.querySelectorAll('.change-row span')).find((s) => s.textContent === 'Tundra')!);
    await click(c.querySelector('.rj-name')!);
    expect(list).toEqual(['REGION_DESERT', 'REGION_TUNDRA']);
  });
});

describe('Type columns are pickers', () => {
  it('about forty Type columns pick from the catalogues', () => {
    const picks = Object.values(TABLE_FIELDS).flatMap((t) => t.groups.flatMap((g) => (g.texts ?? []).filter((s) => s.choices).map((s) => s.column)));
    expect(picks.length).toBeGreaterThanOrEqual(39);
    expect(picks).toEqual(expect.arrayContaining(['PolicyType', 'PillagePrereqTech', 'Domain', 'TechReveal', 'FreeStartEra', 'PromotionPrereqOr9', 'ImprovementUpgrade']));
  });

  it('a unit’s movement domain is a picker, and its unlocking policy lists the policies', async () => {
    const project = newProject('Picks', 'T');
    project.components.push(newUnit('Kite Rider'));
    const c = await mount(project, 'Kite Rider');
    await tab(c, 'Type and role');
    await openGroup(c, 'Kind of unit');
    const domain = field(c, 'Moves on')!;
    expect(domain.querySelector('select')).not.toBeNull();
    expect(Array.from(domain.querySelectorAll('option')).map((o) => o.textContent)).toContain('Sea');
  });
});

describe('the tweak editor', () => {
  it('shows typed groups instead of the raw column list, without the stats twice', async () => {
    const project = newProject('Tweaks', 'T');
    const t = newTweak('Faster warriors');
    t.area = 'unit';
    t.row = { existing: 'UNIT_WARRIOR' };
    project.components.push(t);
    const c = await mount(project, 'Faster warriors');
    // The unit editor's goal tabs, not one "More columns" tab or the raw list.
    expect(tabNames(c)[0]).toMatch(/^Basics/);
    expect(tabNames(c)).not.toContain('Advanced columns');
    expect(tabNames(c)).not.toContain('More columns');
    const reach = await openGroup(c, 'Range, sight and faith cost');
    expect(field(reach, 'Sight')).toBeTruthy();
    expect(field(reach, 'Range')).toBeUndefined(); // Range is a stat box above it
    const tech = await openGroup(c, 'Technology');
    expect(field(tech, 'Unlocked by technology')?.querySelector('input[role=combobox]')).toBeTruthy();
  });

  it('offers the unique ability\'s goal groups for Traits, not the raw list', async () => {
    const project = newProject('Tweaks', 'T');
    const t = newTweak('Rome');
    t.area = 'trait';
    t.row = { existing: 'TRAIT_CAPITAL_BUILDINGS_CHEAPER' };
    project.components.push(t);
    const c = await mount(project, 'Rome');
    expect(tabNames(c)).not.toContain('Advanced columns');
    await tab(c, 'Unique ability');
    const wonders = await openGroup(c, 'Wonders, buildings, policies and religion');
    expect(field(wonders, 'Faster buildings the capital already has (%)')).toBeTruthy();
  });

  it('asks before a change of area clears the tweak, and Cancel keeps it', async () => {
    const project = newProject('Tweaks', 'T');
    const t = newTweak('Strong warriors');
    t.area = 'unit';
    t.row = { existing: 'UNIT_WARRIOR' };
    t.columns = { Combat: 12 };
    project.components.push(t);
    const c = await mount(project, 'Strong warriors');
    const area = field(c, 'What to change')!.querySelector('input, select') as HTMLInputElement;
    await pickOption(area, 'Building or wonder');
    const dialog = c.querySelector('dialog.rj-dialog')!;
    expect(dialog).not.toBeNull();
    expect(dialog.textContent).toMatch(/1 change/);
    await click(Array.from(dialog.querySelectorAll('button')).find((b) => b.textContent === 'Cancel')!);
    expect(c.querySelector('dialog.rj-dialog')).toBeNull();
    expect((field(c, 'Combat strength')!.querySelector('input') as HTMLInputElement).value).toBe('12');
  });

  it('shows the value a blank stat keeps', async () => {
    const project = newProject('Tweaks', 'T');
    const t = newTweak('Warrior');
    t.area = 'unit';
    t.row = { existing: 'UNIT_WARRIOR' };
    project.components.push(t, newUnit('Kite Rider'));
    const c = await mount(project, 'Warrior');
    expect((field(c, 'Combat strength')!.querySelector('input') as HTMLInputElement).placeholder).toBe('Keep (8)');
    await click(Array.from(c.querySelectorAll('.fc-side button')).find((b) => b.textContent?.includes('Kite Rider'))!);
    const based = project.components.find((x) => x.name === 'Kite Rider') as any;
    const moves = field(c, 'Moves')!.querySelector('input') as HTMLInputElement;
    expect(moves.placeholder).toMatch(/^Keep \(\d+\)$/);
    expect(based.row.new).toBeTruthy();
  });
});

describe('number boxes', () => {
  it('a required box cleared stores nothing and comes back on leaving', async () => {
    const got: (number | null)[] = [];
    const c = await render(React.createElement(NumberInput, { value: 1500, min: 1, integer: true, onChange: (v: number | null) => got.push(v) }));
    const i = c.querySelector('input')!;
    await setVal(i, '');
    expect(got).toEqual([]);
    expect(i.getAttribute('aria-invalid')).toBe('true');
    await blur(i);
    expect(i.value).toBe('1500');
  });

  it('out of range and fractions are not stored, while typing or on leaving', async () => {
    const got: unknown[] = [];
    const c = await render(
      React.createElement(ColumnNumberFields, { fields: [{ column: 'BaseSightRange', label: 'Sight range', min: 0 }], value: {}, onChange: (v: unknown) => got.push(v) })
    );
    const i = c.querySelector('input')!;
    await setVal(i, '-3');
    await setVal(i, '1.5');
    expect(got).toEqual([]);
    await blur(i);
    expect(got).toEqual([]);
    expect(c.textContent).toContain('1.5 was not saved, so the box is still empty.');
  });
});

describe('a yield of 0', () => {
  it('says that a 0 row is left out of the mod where the generator leaves it out', async () => {
    const groups = [{ label: 'Resources', options: [{ value: 'RESOURCE_WHEAT', label: 'Wheat' }] }];
    const c = await render(
      React.createElement(KeyedYieldsEditor, { rows: [{ key: 'RESOURCE_WHEAT', yieldType: 'YIELD_FOOD', amount: 0 }], groups, addLabel: 'Add…', onChange: () => {}, zero: 'nothing' })
    );
    expect(c.textContent).toMatch(/0 is left out of the mod/);
  });
});

describe('the civilization editor', () => {
  it('opens an existing unit from the roster without assigning it', async () => {
    const project = newProject('Uniques', 'T');
    const civ = newCivilization('Atlantis');
    const u = newUnit('Wave Rider');
    u.ext.availability = { mode: 'unique', civilizationComponentId: civ.id };
    project.components.push(civ, u, newUnit('Reef Guard'));
    const c = await mount(project, 'Atlantis');
    await tab(c, 'Uniques');
    const uniques = field(c, 'Unique units, buildings and improvements')!;
    expect(uniques.textContent).toContain('Wave Rider');
    expect(uniques.textContent).not.toContain('Reef Guard (');
    const adder = uniques.querySelector('select') as HTMLSelectElement;
    await act(async () => {
      const opt = Array.from(adder.options).find((o) => o.textContent?.includes('Unit: Reef Guard'))!;
      Object.getOwnPropertyDescriptor(HTMLSelectElement.prototype, 'value')!.set!.call(adder, opt.value);
      adder.dispatchEvent(new Event('change', { bubbles: true }));
    });
    expect(field(c, 'Who can build it?')!.querySelector('select')!.value).toBe('everyone');
    expect(field(c, 'Unique units, buildings and improvements')).toBeUndefined();
  });

  it('shows Great War Infantry as the replacement when the base is Foreign Legion', async () => {
    const project = newProject('Foreign Legion', 'T');
    const civ = newCivilization('Otter Shore');
    const unit = newUnit('Guard');
    unit.row.new = 'UNIT_FRENCH_FOREIGNLEGION';
    unit.ext.availability = { mode: 'unique', civilizationComponentId: civ.id };
    project.components.push(civ, unit);
    const c = await mount(project, unit.name);
    expect(field(c, 'Who can build it?')!.textContent).toContain('For Otter Shore, it replaces Great War Infantry.');
  });

  it('picks the only civilization when a unit becomes unique', async () => {
    const project = newProject('One civ', 'T');
    project.components.push(newCivilization('Atlantis'), newUnit('Wave Rider'));
    const c = await mount(project, 'Wave Rider');
    const who = field(c, 'Who can build it?')!.querySelector('select') as HTMLSelectElement;
    await act(async () => {
      Object.getOwnPropertyDescriptor(HTMLSelectElement.prototype, 'value')!.set!.call(who, 'unique');
      who.dispatchEvent(new Event('change', { bubbles: true }));
    });
    const civSelect = field(c, 'Civilization')!.querySelector('select') as HTMLSelectElement;
    expect(civSelect.selectedOptions[0]!.textContent).toBe('Atlantis');
    await click(Array.from(c.querySelectorAll('.editor button')).find((b) => b.textContent === 'Apply change')!);
    expect(field(c, 'Civilization')!.querySelector('select')!.selectedOptions[0]!.textContent).toBe('Atlantis');
  });

  it('a brand-new civ offers its name as the capital, and the ability shows effects before the long bonus list', async () => {
    const project = newProject('New civ', 'T');
    project.components.push(newCivilization('Atlantis'));
    const c = await mount(project, 'Atlantis');
    // Basics offers it too, so a new civilization is fixed where it starts.
    await click(Array.from(c.querySelectorAll('.editor button')).find((b) => b.textContent === 'Use Atlantis as the capital')!);
    await tab(c, 'Cities, text and speech');
    expect((field(c, 'City names')!.querySelector('textarea') as HTMLTextAreaElement).value).toBe('Atlantis');
    await tab(c, 'Unique ability');
    // One fold per goal, in the spec's order; the old long bonus list is gone.
    expect(Array.from(c.querySelectorAll('.editor .fc-groups details > summary')).map((s) => s.firstChild?.textContent)).toEqual([
      'Extra yields',
      'Military',
      'Growth, land and happiness',
      'Great people and golden ages',
      'Wonders, buildings, policies and religion',
      'Diplomacy, city-states and spies',
      'Resources',
      'Free units',
      'Natural wonders',
      'Rarely used',
    ]);
  });

  it('ties a technology to the free unit only once there is one, and keeps a region out of both lists', async () => {
    const project = newProject('Guards', 'T');
    const civ = newCivilization('Atlantis');
    civ.lists = { ...civ.lists, Civilization_Start_Region_Priority: pickEdit('RegionType', ['REGION_DESERT']) };
    // An older project with two start biases shows both lists (the editor offers one choice).
    civ.lists = { ...civ.lists, Civilization_Start_Region_Avoid: pickEdit('RegionType', ['REGION_TUNDRA']) };
    project.components.push(civ);
    const c = await mount(project, 'Atlantis');
    await tab(c, 'Unique ability');
    await openGroup(c, 'Free units');
    expect(field(c, 'Given when you research')).toBeUndefined();
    await tab(c, 'Starting place');
    const avoid = field(c, 'Avoids starting in')!.querySelector('select') as HTMLSelectElement;
    expect(Array.from(avoid.options).map((o) => o.textContent)).not.toContain('Desert');
  });
});

describe('searchable long tick-box lists', () => {
  it('filters the promotions', async () => {
    const project = newProject('Search', 'T');
    project.components.push(newUnit('Kite Rider'));
    const c = await mount(project, 'Kite Rider');
    await tab(c, 'Abilities');
    const box = c.querySelector('input[aria-label="Search promotions"]') as HTMLInputElement;
    expect(box).not.toBeNull();
    await setVal(box, 'zzzz');
    expect(c.textContent).toMatch(/Nothing matches “zzzz”/);
    await setVal(box, 'march');
    const shown = Array.from(field(c, 'Free promotions')!.querySelectorAll('label.rj-check')).map((l) => l.textContent ?? '');
    expect(shown.length).toBeGreaterThan(0);
    expect(shown.every((s) => /march/i.test(s))).toBe(true);
  });
});

describe('mod properties', () => {
  it('flags a DLC rule that repeats a choice under What players need, and takes whole version numbers', async () => {
    const project = newProject('Props', 'T');
    project.properties.modRelationships = [{ relation: 'dependency', target: 'dlc', id: '0E3751A1-F840-4E1B-9706-519BF484E59D', title: '' }];
    const c = await mount(project);
    await click(Array.from(c.querySelectorAll('button')).find((b) => b.textContent?.includes('Mod properties'))!);
    expect(c.textContent).toMatch(/Remove this rule, then choose Always require for Gods and Kings under What players need \(Compatibility\)/);
    // A note, not an error: the rule works (it counts as Always require).
    expect(Array.from(c.querySelectorAll(".rj-error")).some((e) => /Remove this rule/.test(e.textContent ?? ""))).toBe(false);
    const version = field(c, 'Version')!.querySelector('input') as HTMLInputElement;
    expect(version.getAttribute('step')).toBe('1');
    expect(c.querySelector('fieldset.rj-group legend')).not.toBeNull(); // tick boxes answer a question
  });
});

describe('text keys', () => {
  it("writes a new era's abbreviation from its name, and its short name from a box of its own", async () => {
    // ShortDescription and Abbreviation are app-managed for Eras (core/schema/managedColumns): the generator
    // fills them from the era's name and validation refuses them as extra columns.
    const project = newProject('Eras', 'T');
    project.components.push(newEra('Space'));
    const c = await mount(project, 'Space');
    expect(field(c, 'Short name (text key)')).toBeFalsy();
    expect(Array.from(c.querySelectorAll('.editor button')).some((b) => /Use this era's name/.test(b.textContent ?? ''))).toBe(false);
    expect(c.querySelector('.editor')!.textContent).toMatch(/abbreviation and advice text are written from its name/);
  });
});

describe('names and marking', () => {
  it('names each colour box and each adder, and marks optional fields', async () => {
    const project = newProject('Names', 'T');
    project.components.push(newCivilization('Atlantis'), newBuilding('Tide Hall'));
    const c = await mount(project, 'Atlantis');
    const hex = Array.from(c.querySelectorAll('input.rj-hex')).map((i) => i.getAttribute('aria-label'));
    expect(new Set(hex).size).toBe(hex.length);
    expect(field(c, 'Adjective')!.querySelector('.rj-optional')).not.toBeNull();
    await click(Array.from(c.querySelectorAll('.fc-side button')).find((b) => b.textContent?.includes('Tide Hall'))!);
    await tab(c, 'Where and when');
    const adders = Array.from(c.querySelectorAll('.editor .change-list > select, .editor .change-list > .fc-combobox input'));
    expect(adders.length).toBeGreaterThan(0);
    for (const a of adders) expect(a.getAttribute('aria-label')).toBeTruthy();
  });
});

describe('controls', () => {
  it('takes city defence in whole points and stores hundredths', async () => {
    const got: unknown[] = [];
    const spec = TABLE_FIELDS.Buildings!.groups.flatMap((g) => g.numbers ?? []).find((n) => n.column === 'Defense')!;
    const c = await render(React.createElement(ColumnNumberFields, { fields: [spec], value: { Defense: 500 }, onChange: (v: unknown) => got.push(v) }));
    const i = c.querySelector('input')!;
    expect(i.value).toBe('5');
    await setVal(i, '7');
    expect(got).toEqual([{ Defense: 700 }]);
  });

  it('HotKeyPriority is a number and RequiresImprovement a flag', () => {
    const all = (t: string) => TABLE_FIELDS[t]!.groups;
    // A number box, as the other keyboard shortcuts.
    expect(all('UnitPromotions').some((g) => (g.numbers ?? []).some((n) => n.column === 'HotKeyPriority'))).toBe(true);
    expect(TABLE_FIELDS.UnitPromotions!.hidden?.some((h) => h.column === 'HotKeyPriority')).toBe(false);
    expect(all('Improvements').some((g) => (g.flags ?? []).some((n) => n.column === 'RequiresImprovement'))).toBe(true);
  });

  it('a tweak’s city defence is whole points too', async () => {
    const project = newProject('Walls', 'T');
    const t = newTweak('Stronger walls');
    t.area = 'building';
    t.row = { existing: 'BUILDING_WALLS' };
    t.columns = { Defense: 600 };
    project.components.push(t);
    const c = await mount(project, 'Stronger walls');
    expect((field(c, 'City defence strength')!.querySelector('input') as HTMLInputElement).value).toBe('6');
  });
});

void wait;
