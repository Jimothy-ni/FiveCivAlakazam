// @vitest-environment jsdom
/**
 * The one list field, in the real app: Change, Remove and Undo
 * on a kept row put back exactly what was there (the item's changed values
 * too), for a new item and a change, a list keyed by a Type and one keyed by
 * words, and on "What it keeps"; focus after "Use these" and "Make it first";
 * a fold counts only rows that differ from what is kept. What the saved
 * edits write to the game's database is checked in tests/list-field-db.test.ts
 * (node:sqlite does not load in this environment).
 */
import { afterEach, describe, expect, it } from 'vitest';
import { act } from 'react';
import { newCityState, newTweak, newUnit } from '../src/core/factory';
import { generateMod } from '../src/core/generate';
import { componentTypeName } from '../src/core/ids';
import type { CityStateComponent, ModComponent, ModProject, TweakComponent, UnitComponent } from '../src/core/types';
import { field, mountOn, savedComponent, tab } from './support/clonedEditor';
import { click, typeInto, unmountAll, wait } from './support/renderer';

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
afterEach(() => unmountAll());

const change = (name: string, target: TweakComponent['area'], targetType: string): TweakComponent => ({ ...newTweak(name), area: target, row: { existing: targetType } });
const lineOf = (box: ParentNode, text: string | RegExp) =>
  Array.from(box.querySelectorAll<HTMLElement>('li')).find((li) => (typeof text === 'string' ? li.textContent?.includes(text) : text.test(li.textContent ?? '')))!;
const button = (el: ParentNode, start: string) => el.querySelector<HTMLButtonElement>(`button[aria-label^="${start}"]`)!;
const savedProject = async (saveProject: Parameters<typeof savedComponent>[0], name: string): Promise<{ p: ModProject; c: ModComponent }> => {
  const c = await savedComponent(saveProject, name);
  return { p: saveProject.mock.calls.at(-1)![1] as ModProject, c };
};

/** Change on a kept line, a new value in its copy, Remove, Undo: the copy and its value are back. */
async function changeRemoveUndo(box: HTMLElement, line: () => HTMLElement, table: string, setValue: (row: HTMLElement) => Promise<void>) {
  await click(button(line(), 'Change'));
  await wait(60);
  const row = box.querySelector<HTMLElement>(`[data-field="${table}#0"]`)!;
  expect(row.contains(document.activeElement), 'Change focuses the copy').toBe(true);
  await setValue(row);
  await click(button(line(), 'Remove'));
  expect(line().querySelector('s')).toBeTruthy();
  expect(box.querySelector(`[data-field="${table}#0"]`), 'Remove takes the copy out').toBeNull();
  await click(button(line(), 'Undo'));
  expect(line().querySelector('s')).toBeNull();
}

describe('Change, Remove, Undo puts back what was there', () => {
  // (A resource's tile yields are a yield grid since format 8, in both modes: the Market's percent bonus is a list of rows.)
  it("a change to the Market: +25% Gold changed to 40, removed, undone, is 40 again, saved and in the database", async () => {
    const { c, saveProject } = await mountOn([change('Market change', 'building', 'BUILDING_MARKET')], 'Market change');
    await tab(c, 'What it gives');
    const box = field(c, 'Building_YieldModifiers')!;
    await changeRemoveUndo(box, () => lineOf(box, '+25% Gold'), 'Building_YieldModifiers', (row) => typeInto(row.querySelector<HTMLInputElement>('input[type=number]')!, '40'));
    const { c: saved } = await savedProject(saveProject, 'Market change');
    expect(saved.lists).toEqual({ Building_YieldModifiers: { added: [{ YieldType: 'YIELD_GOLD', Yield: 40 }] } });
  });

  it('a new city-state: Naval 8 changed to 12, removed, undone, is 12 again, saved and written', async () => {
    const cs = newCityState('Atlantis');
    const { c, saveProject } = await mountOn([cs], 'Atlantis');
    await tab(c, 'Goals');
    const box = field(c, 'MinorCivilization_Flavors')!;
    await changeRemoveUndo(box, () => lineOf(box, 'Naval 8'), 'MinorCivilization_Flavors', (row) => typeInto(row.querySelector<HTMLInputElement>('input[type=number]')!, '12'));
    const { p, c: saved } = await savedProject(saveProject, 'Atlantis');
    expect((saved as CityStateComponent).lists).toEqual({ MinorCivilization_Flavors: { added: [{ FlavorType: 'FLAVOR_NAVAL', Flavor: 12 }] } });
    const sql = generateMod(p).files.map((f) => f.content).join('\n');
    expect(sql).toMatch(new RegExp(`${componentTypeName('cityState', saved, '')}'?, 'FLAVOR_NAVAL', 12`));
  });

  it('a change to the Great Writer: a name\'s Great Work changed, removed, undone, is back, saved and in the database', async () => {
    const { c, saveProject } = await mountOn([change('Writer change', 'unit', 'UNIT_WRITER')], 'Writer change');
    await tab(c, 'Abilities');
    const box = field(c, 'Unit_UniqueNames')!;
    const first = box.querySelector<HTMLElement>('.fc-game-rows li')!.textContent!.split(/\s+(?:Change|Remove)/)[0]!;
    await changeRemoveUndo(box, () => lineOf(box, first), 'Unit_UniqueNames', async (row) => {
      // The Great Work is a picker with a search box: choose the first work that is not the one it has.
      const input = row.querySelector<HTMLInputElement>('.fc-combobox input')!;
      await act(async () => { input.focus(); input.click(); });
      const option = Array.from(row.querySelectorAll<HTMLElement>('[role=option]')).find((o) => o.textContent && !/^Choose/.test(o.textContent) && o.textContent !== input.value && o.getAttribute('aria-selected') !== 'true')!;
      await act(async () => {
        option.dispatchEvent(new MouseEvent('click', { bubbles: true, cancelable: true }));
      });
    });

    const { c: saved } = await savedProject(saveProject, 'Writer change');
    const added = saved.lists?.Unit_UniqueNames?.added ?? [];
    expect(added).toHaveLength(1);
    // Homer's Odyssey changed to another work, which the saved row keeps after Undo.
    expect(added[0]!.UniqueName).toBe('TXT_KEY_GREAT_PERSON_HOMER');
    expect(added[0]!.GreatWorkType).toMatch(/^GREAT_WORK_/);
    expect(added[0]!.GreatWorkType).not.toBe('GREAT_WORK_ODYSSEY');
    expect(saved.lists?.Unit_UniqueNames?.removed).toBeUndefined();
  });

  it('Needs 1 Iron, kept from the base, changed to 2, removed and undone, is 2 again', async () => {
    const u: UnitComponent = { ...newUnit('Legionary'), row: { new: 'UNIT_SWORDSMAN' } };
    const { c, saveProject } = await mountOn([u], 'Legionary');
    const keeps = () => lineOf(field(c, 'Unit_ResourceQuantityRequirements')!, /^Needs 1 Iron/);
    await click(button(keeps(), 'Change'));
    await wait(120);
    const row = field(c, 'Unit_ResourceQuantityRequirements')!.querySelector<HTMLElement>('[data-field="Unit_ResourceQuantityRequirements#0"]')!;
    await typeInto(row.querySelector<HTMLInputElement>('input[type=number]')!, '2');
    await click(button(keeps(), 'Remove'));
    expect(keeps().querySelector('s')).toBeTruthy();
    await click(button(keeps(), 'Undo'));
    const saved = await savedComponent<UnitComponent>(saveProject, 'Legionary');
    expect(saved.lists).toEqual({ Unit_ResourceQuantityRequirements: { added: [{ ResourceType: 'RESOURCE_IRON', Cost: 2 }] } });
  });
});

describe('focus', () => {
  it('after "Use these", on the first row it wrote', async () => {
    const cs: CityStateComponent = { ...newCityState('Atlantis'), columns: { MinorCivTrait: 'MINOR_TRAIT_MERCANTILE' } };
    const { c } = await mountOn([cs], 'Atlantis');
    await tab(c, 'Goals');
    await click(Array.from(c.querySelectorAll<HTMLButtonElement>('.editor button')).find((b) => b.textContent === 'Use these')!);
    await wait(60);
    expect(c.querySelector('[data-field="MinorCivilization_Flavors#0"]')!.contains(document.activeElement)).toBe(true);
  });

  it('"Use these" over a list with rows only taken out: said in a live region that was there before, and undone', async () => {
    const lists = { MinorCivilization_Flavors: { removed: [{ FlavorType: 'FLAVOR_GOLD' }] } };
    const cs = { ...newCityState('Atlantis'), columns: { MinorCivTrait: 'MINOR_TRAIT_MERCANTILE' }, lists } as CityStateComponent;
    const { c, saveProject } = await mountOn([cs], 'Atlantis');
    await tab(c, 'Goals');
    const regions = Array.from(c.querySelectorAll('.editor [role=status]'));
    await click(Array.from(c.querySelectorAll<HTMLButtonElement>('.editor button')).find((b) => b.textContent === 'Use these')!);
    const said = Array.from(c.querySelectorAll('.editor [role=status]')).find((r) => r.textContent === 'What you had changed in this list was replaced.');
    expect(regions).toContain(said);
    await click(Array.from(c.querySelectorAll<HTMLButtonElement>('.editor button')).find((b) => b.textContent === 'Undo: put back the entries')!);
    expect((await savedComponent<CityStateComponent>(saveProject, 'Atlantis')).lists).toEqual(lists);
  });

  it('after "Make it first", on the row that moved', async () => {
    const t = change('France change', 'civilization', 'CIVILIZATION_FRANCE');
    const { c } = await mountOn([t], 'France change');
    await tab(c, 'Cities, text and speech');
    const order = c.querySelector<HTMLElement>('[data-fields="Civilization_CityNames.order"]')!;
    const second = order.querySelectorAll('li')[1]!;
    const words = second.querySelector('span')!.textContent;
    await click(second.querySelector('button')!);
    await wait(60);
    const first = c.querySelector<HTMLElement>('[data-fields="Civilization_CityNames.order"] li')!;
    expect(first.querySelector('.rj-grow > span')!.textContent).toBe(words);
    expect(document.activeElement).toBe(first);
  });
});

describe('a fold counts rows that differ from what is kept', () => {
  it('Change alone sets nothing; a new value sets 1', async () => {
    const { c } = await mountOn([change('Farm change', 'improvement', 'IMPROVEMENT_FARM')], 'Farm change');
    await tab(c, 'What it gives');
    const fold = () => Array.from(c.querySelectorAll<HTMLDetailsElement>('.editor details')).find((d) => d.querySelector('summary')?.textContent?.startsWith('Fresh-water yields'))!;
    await click(button(lineOf(fold(), 'Civil Service'), 'Change'));
    await wait(60);
    expect(fold().querySelector('summary')!.textContent).not.toMatch(/\d/);
    await typeInto(fold().querySelector<HTMLInputElement>('[data-field="Improvement_TechFreshWaterYieldChanges#0"] input[type=number]')!, '3');
    expect(fold().querySelector('summary')!.textContent).toMatch(/1 set/);
  });
});
