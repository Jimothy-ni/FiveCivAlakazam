// @vitest-environment jsdom
/**
 * The civilization editor: the six tabs, the one Start bias choice, Looks like,
 * the free unit's technology with no blank choice, the create-a-unique buttons,
 * and the unique ability's goal folds.
 */
import { describe, it, expect, vi } from 'vitest';
import { act } from 'react';
import { newCivilization, newProject } from '../src/core/factory';
import type { BuildingComponent, CivilizationComponent, ModProject } from '../src/core/types';
import { boxName, chooseOption, click, mountApp, typeInto } from './support/renderer';
import { flagEdit, pickEdit } from './support/lists';
import { civStartBias } from '../src/core/schema/civilizationLists';
import { isNew } from '../src/core/types';

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

async function mount(project: ModProject, open: string) {
  const saveProject = vi.fn<(dir: string, p: ModProject) => Promise<void>>(() => Promise.resolve());
  const c = await mountApp(project, { saveProject });
  await click(Array.from(c.querySelectorAll('.fc-side button')).find((b) => b.textContent?.includes(open))!);
  return { c, saveProject };
}
const tabNames = (c: HTMLElement) => Array.from(c.querySelectorAll('.editor [role=tab]')).map((t) => t.textContent?.replace(/\s*\d+ (?:warnings?|errors?|problems?|to do).*$/, '') ?? '');
const tab = async (c: HTMLElement, name: string) => {
  const t = Array.from(c.querySelectorAll('.editor [role=tab]')).find((x) => x.textContent === name || x.textContent?.startsWith(name + ' '));
  expect(t, `tab ${name}`).toBeTruthy();
  await click(t!);
};
const field = (c: Element, name: string) =>
  Array.from(c.querySelectorAll('.rj-field')).find((f) => boxName(f) === name) as HTMLElement | undefined;
async function saved(saveProject: ReturnType<typeof vi.fn>): Promise<ModProject> {
  await act(async () => {
    window.dispatchEvent(new KeyboardEvent('keydown', { key: 's', ctrlKey: true, bubbles: true }));
    await new Promise((r) => setTimeout(r, 20));
  });
  return saveProject.mock.calls.at(-1)![1] as ModProject;
}
const civOf = async (saveProject: ReturnType<typeof vi.fn>, id: string) => (await saved(saveProject)).components.find((x) => x.id === id) as CivilizationComponent;
async function openFold(c: HTMLElement, summary: string): Promise<HTMLDetailsElement> {
  const d = Array.from(c.querySelectorAll('.editor details')).find((x) => x.querySelector('summary')?.textContent?.startsWith(summary)) as HTMLDetailsElement;
  expect(d, `fold ${summary}`).toBeTruthy();
  await act(async () => {
    d.open = true;
    d.dispatchEvent(new Event('toggle'));
  });
  return d;
}
/** The labels a searchable picker lists for `query`. */
async function listed(picker: Element, query: string): Promise<string[]> {
  const input = picker.querySelector('.fc-combobox input') as HTMLInputElement;
  expect(input, 'searchable picker').toBeTruthy();
  await typeInto(input, query);
  return Array.from(picker.querySelectorAll('.fc-picker-list .rj-item')).map((o) => o.textContent ?? '');
}
async function pick(picker: Element, query: string, label: string) {
  const input = picker.querySelector('.fc-combobox input') as HTMLInputElement;
  await typeInto(input, query);
  const item = Array.from(picker.querySelectorAll('.fc-picker-list .rj-item')).find((o) => o.textContent === label)!;
  expect(item, `option ${label}`).toBeTruthy();
  await act(async () => item.dispatchEvent(new MouseEvent('click', { bubbles: true })));
}

/** Its start bias as the four lists hold it: [coast, river, prefers, avoids]. */
const biasOf = (c: CivilizationComponent) => {
  const b = civStartBias(c);
  return [b.ocean, b.river, b.priority, b.avoid];
};

function project(edit?: (c: CivilizationComponent) => void) {
  const p = newProject('Civ', 'T');
  const civ = newCivilization('Atlantis');
  edit?.(civ);
  p.components.push(civ);
  return { p, civ };
}

describe('the civilization editor', () => {
  it('has six tabs, in the order a beginner fills them in', async () => {
    const { p } = project();
    const { c } = await mount(p, 'Atlantis');
    expect(tabNames(c)).toEqual(['Basics', 'Unique ability', 'Uniques', 'Cities, text and speech', 'Starting place', 'Computer player']);
    // The starting identity and artwork controls are together on Basics.
    for (const label of ['Civilization name', 'Leader name', 'Looks like', 'Civilization icon', 'Leader portrait']) expect(field(c, label), label).toBeTruthy();
    expect(c.textContent).toContain('Use Atlantis as the capital');
  });

  it('shows the missing preference and clears the warning when the user picks a religion', async () => {
    const { p, civ } = project();
    const { c, saveProject } = await mount(p, 'Atlantis');
    await tab(c, 'Computer player');
    const list = c.querySelector('[data-child-table="Civilization_Religions"]')!;
    expect(list.querySelector('input')!.value).toBe('No preference');
    expect(c.textContent).toContain('it may then never found a religion');
    await pick(list, 'Taoism', 'Taoism');
    expect(c.textContent).not.toContain('it may then never found a religion');
    expect((await civOf(saveProject, civ.id)).lists?.Civilization_Religions?.added).toEqual([{ ReligionType: 'RELIGION_TAOISM' }]);
  });

  it('Start bias is one choice: each option writes its flag and clears the others', async () => {
    const { p, civ } = project((x) => (x.lists = { ...x.lists, Civilization_Start_Along_River: flagEdit('StartAlongRiver', true) }));
    const { c, saveProject } = await mount(p, 'Atlantis');
    await tab(c, 'Starting place');
    const radio = (label: string) => Array.from(c.querySelectorAll('.rj-choice-card')).find((l) => l.querySelector('strong')?.textContent === label)!.querySelector('input')!;
    expect(radio('By a river').checked).toBe(true);

    await click(radio('On the coast'));
    let out = await civOf(saveProject, civ.id);
    expect(biasOf(out)).toEqual([true, false, [], []]);

    await click(radio('Prefers a kind of land'));
    const list = field(c, 'Prefers to start in')!;
    expect(field(c, 'Avoids starting in')).toBeUndefined();
    await chooseOption(list.querySelector('select')!, 'REGION_DESERT');
    out = await civOf(saveProject, civ.id);
    expect(biasOf(out)).toEqual([false, false, ['REGION_DESERT'], []]);

    await click(radio('Avoids a kind of land'));
    out = await civOf(saveProject, civ.id);
    expect(civStartBias(out).priority).toEqual([]);
    expect(field(c, 'Avoids starting in')).toBeTruthy();

    expect(c.querySelector('[data-field=startBias] [role=status]')?.textContent).toContain('Desert');
    await tab(c, 'Basics');
    await tab(c, 'Starting place');
    await click(c.querySelector('[data-field=startBias] button:not(.rj-help)')!);
    expect(document.activeElement).toBe(radio('Prefers a kind of land'));
    expect(radio('Prefers a kind of land').checked).toBe(true);
    expect(biasOf(await civOf(saveProject, civ.id))).toEqual([false, false, ['REGION_DESERT'], []]);

    await click(radio('No preference'));
    out = await civOf(saveProject, civ.id);
    expect(biasOf(out)).toEqual([false, false, [], []]);
  });

  it('an older project with several start biases says so and shows every list until one is chosen', async () => {
    const { p, civ } = project((x) => {
      x.lists = { ...x.lists, Civilization_Start_Along_Ocean: flagEdit('StartAlongOcean', true) };
      x.lists = { ...x.lists, Civilization_Start_Region_Priority: pickEdit('RegionType', ['REGION_HILLS']) };
    });
    const { c, saveProject } = await mount(p, 'Atlantis');
    await tab(c, 'Starting place');
    expect(c.textContent).toMatch(/asks for several start biases/);
    expect(field(c, 'Prefers to start in')).toBeTruthy();
    expect(Array.from(c.querySelectorAll<HTMLInputElement>('.rj-choice-card input')).some((r) => r.checked)).toBe(false);
    // Choosing one keeps it, clears the others, and the notice goes.
    const prefers = Array.from(c.querySelectorAll<HTMLInputElement>('.rj-choice-card input')).find((r) => r.closest('label')?.textContent?.startsWith('Prefers a kind of land'))!;
    await click(prefers);
    const out = await civOf(saveProject, civ.id);
    expect(biasOf(out)).toEqual([false, false, ['REGION_HILLS'], []]);
    expect(c.textContent).not.toMatch(/asks for several start biases/);
    expect(prefers.checked).toBe(true);
    expect(field(c, 'Prefers to start in')).toBeTruthy();
    expect(field(c, 'Avoids starting in')).toBeFalsy();
    await click(c.querySelector('[data-field=startBias] button:not(.rj-help)')!);
    expect(biasOf(await civOf(saveProject, civ.id))).toEqual([true, false, ['REGION_HILLS'], []]);
    expect(c.textContent).toMatch(/asks for several start biases/);
  });

  it('Looks like sets both the look and the leader scene from one civilization', async () => {
    const { p, civ } = project();
    const { c, saveProject } = await mount(p, 'Atlantis');
    const looks = field(c, 'Looks like')!;
    expect(await listed(looks, '')).toContain('Choose a civilization…');
    await pick(looks, 'eng', 'England (Elizabeth)');
    const out = await civOf(saveProject, civ.id);
    expect([out.ext.borrowArtFromCiv, out.ext.borrowSceneFromLeader]).toEqual(['CIVILIZATION_ENGLAND', 'LEADER_ELIZABETH']);
    // Once chosen, there is no going back to none.
    expect(await listed(field(c, 'Looks like')!, '')).not.toContain('Choose a civilization…');
  });

  it("the free unit's technology offers no blank once chosen, and never \"From the start\"", async () => {
    const { p, civ } = project((x) => (x.ext.ability.columns = { ...x.ext.ability.columns, FreeUnit: 'UNITCLASS_WORKER' }));
    const { c, saveProject } = await mount(p, 'Atlantis');
    await tab(c, 'Unique ability');
    await openFold(c, 'Free units');
    const tech = field(c, 'Given when you research')!;
    const offered = await listed(tech, '');
    expect(offered).toContain('Choose a technology…');
    expect(offered).not.toContain('From the start');
    await pick(tech, 'writ', 'Writing');
    expect((await civOf(saveProject, civ.id)).ext.ability.columns.FreeUnitPrereqTech).toBe('TECH_WRITING');
    const after = await listed(field(c, 'Given when you research')!, '');
    expect(after).not.toContain('Choose a technology…');
    expect(after.length).toBeGreaterThan(50);
  });

  it('"Add a unique building" makes a building unique to this civilization and opens it', async () => {
    const { p, civ } = project();
    const { c, saveProject } = await mount(p, 'Atlantis');
    await tab(c, 'Uniques');
    await click(Array.from(c.querySelectorAll('.editor button')).find((b) => b.textContent === 'Add a unique building')!);
    const out = await saved(saveProject);
    const b = out.components.find((x) => isNew(x, 'building')) as BuildingComponent;
    expect(b.ext.availability).toEqual({ mode: 'unique', civilizationComponentId: civ.id });
    expect(c.querySelector('#editor-heading')!.textContent).not.toBe('Civilization');
  });

  it('a goal fold counts what is set and opens by itself; its boxes write the ability', async () => {
    const { p, civ } = project((x) => (x.ext.ability.columns = { ExtraSpies: 1 }));
    const { c, saveProject } = await mount(p, 'Atlantis');
    await tab(c, 'Unique ability');
    const diplomacy = Array.from(c.querySelectorAll('.editor details')).find((x) => x.querySelector('summary')?.textContent?.startsWith('Diplomacy')) as HTMLDetailsElement;
    expect(diplomacy.open).toBe(true);
    expect(diplomacy.querySelector('summary')!.textContent).toMatch(/1 set/);
    const military = await openFold(c, 'Military');
    await chooseOption(field(military, 'Units fight at full strength when damaged')!.querySelector('select')!, '1');
    expect((await civOf(saveProject, civ.id)).ext.ability.columns).toEqual({ ExtraSpies: 1, FightWellDamaged: 1 });
    // A blank box on a new ability adds nothing: it says "Default", never "Keep".
    expect((field(military, 'Great General rate (%)')!.querySelector('input') as HTMLInputElement).placeholder).toBe('Default');
  });

  it('lists a setting with no box under Rarely used, so it can be fixed', async () => {
    const { p } = project((x) => (x.ext.ability.columns = { NotAColumn: 3 }));
    const { c } = await mount(p, 'Atlantis');
    await tab(c, 'Unique ability');
    const rare = Array.from(c.querySelectorAll('.editor details')).find((x) => x.querySelector('summary')?.textContent?.startsWith('Rarely used')) as HTMLDetailsElement;
    expect(rare.open).toBe(true);
    expect(rare.textContent).toMatch(/Not a column/i);
  });

  it('the units-of-a-type promotion is a list of rows on the Military fold', async () => {
    const { p, civ } = project();
    const { c, saveProject } = await mount(p, 'Atlantis');
    await tab(c, 'Unique ability');
    const military = await openFold(c, 'Military');
    const f = field(military, 'Units of a type start with a promotion')!;
    await click(Array.from(f.querySelectorAll('button')).find((b) => /^Add/.test(b.textContent ?? ''))!);
    expect((await civOf(saveProject, civ.id)).lists?.Trait_FreePromotionUnitCombats?.added).toHaveLength(1);
  });
});
