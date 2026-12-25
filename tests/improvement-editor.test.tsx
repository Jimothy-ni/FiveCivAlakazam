// @vitest-environment jsdom
/**
 * The improvement editor: five goal tabs, "How it
 * is built" (a Great Scientist builder builds the Academy's way: Kill 1, no
 * build time), "Use the Farm's terrains…", "Whose land", the sea-and-land
 * notice. The rows on the real game database are in
 * tests/improvements-resources-core.test.ts.
 */
import { describe, it, expect, vi } from 'vitest';
import { act } from 'react';
import { newImprovement, newProject } from '../src/core/factory';
import { generateMod } from '../src/core/generate';
import { FIELD_LABELS } from '../src/core/schema/fieldLabels';
import { bannedIn } from '../src/core/vocabulary';
import type { ImprovementComponent, ModComponent, ModProject } from '../src/core/types';
import { boxName, buttonByText, click, mountApp, typeInto } from './support/renderer';
import { pickEdit } from './support/lists';

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

const projectOf = (...components: ModComponent[]): ModProject => {
  const p = newProject('Improvements', 'T');
  p.components.push(...components);
  return p;
};

async function mount(components: ModComponent[], open: string) {
  const saveProject = vi.fn<(dir: string, p: ModProject) => Promise<void>>(() => Promise.resolve());
  const c = await mountApp(projectOf(...components), { saveProject });
  await click(buttonByText(c.querySelector('.fc-side')!, new RegExp(open))!);
  return { c, saveProject };
}
async function saved(saveProject: ReturnType<typeof vi.fn>): Promise<ImprovementComponent> {
  await act(async () => {
    window.dispatchEvent(new KeyboardEvent('keydown', { key: 's', ctrlKey: true, bubbles: true }));
    await new Promise((r) => setTimeout(r, 20));
  });
  return (saveProject.mock.calls.at(-1)![1] as ModProject).components[0] as ImprovementComponent;
}
const tabs = (c: HTMLElement) => Array.from(c.querySelectorAll<HTMLElement>('.editor [role=tab]'));
const tab = async (c: HTMLElement, name: string) => {
  const t = tabs(c).find((x) => x.textContent === name || x.textContent?.startsWith(name + ' '));
  expect(t, `tab ${name}`).toBeTruthy();
  await click(t!);
};
const field = (c: Element, name: string) =>
  Array.from(c.querySelectorAll('.rj-field')).find((f) => boxName(f) === name) as HTMLElement | undefined;
const card = (c: Element, label: string) =>
  Array.from(c.querySelectorAll<HTMLLabelElement>('.rj-choice-card')).find((l) => l.querySelector('strong')?.textContent === label)!.querySelector('input')!;

describe('improvement editor', () => {
  it('has five goal tabs', async () => {
    const { c } = await mount([newImprovement('Grove')], 'Grove');
    expect(tabs(c).map((t) => t.textContent?.replace(/\s*\d+ (problems?|to do).*$/, ''))).toEqual(['Basics', 'What it gives', 'How it is built', 'More rules', 'Text, art and sound']);
  });

  it('restores the exact worker time and the old choice on Undo across tabs', async () => {
    const imp = newImprovement('Grove');
    imp.ext.buildStyle = 'worker';
    imp.ext.buildTime = 425;
    const { c, saveProject } = await mount([imp], 'Grove');
    await tab(c, 'How it is built');
    const status = c.querySelector('[data-field="ext.buildStyle"] [role=status]')!;
    expect(status.textContent).toBe('');
    await click(card(c, 'Built the way the Academy is built'));
    expect(status.textContent).toContain('4.25 turns');
    expect((await saved(saveProject)).ext.buildTime).toBeNull();
    await tab(c, 'Basics');
    await tab(c, 'How it is built');
    await click(buttonByText(c, 'Undo: put back the worker turns')!);
    const worker = card(c, 'A worker spends turns on it');
    expect(document.activeElement).toBe(worker);
    expect(worker.checked).toBe(true);
    expect((await saved(saveProject)).ext).toMatchObject({ buildStyle: 'worker', buildTime: 425 });
    expect(buttonByText(c, 'Undo: put back the worker turns')).toBeUndefined();
  });

  it('a Great Scientist builder builds it the Academy’s way: no build time box, Kill 1 and no Time in the mod', async () => {
    const imp = newImprovement('Field Lab');
    imp.ext.builderUnits = ['UNIT_SCIENTIST'];
    const { c, saveProject } = await mount([imp], 'Field Lab');
    await tab(c, 'How it is built');
    expect(card(c, 'Built the way the Academy is built').checked).toBe(true);
    expect(field(c, 'Work needed (Worker turns)')).toBeUndefined();
    expect(c.textContent).toContain('Decided from who builds it');
    const sql = generateMod(projectOf(imp)).files.find((f) => f.path.includes('Improvement_'))!.content as string;
    expect(sql).toMatch(/INSERT INTO Builds \(Type, Description, ImprovementType, EntityEvent, ShowInPedia, ShowInTechTree, Kill\)\nVALUES \('BUILD_FIELD_LAB', '[A-Z_]+', 'IMPROVEMENT_FIELD_LAB', 'ENTITY_EVENT_BUILD', 1, 1, 1\);/);
    expect(sql).toContain('CreatedByGreatPerson');

    // Choosing the worker way shows the turns again and is saved as a choice.
    await click(card(c, 'A worker spends turns on it'));
    expect(field(c, 'Work needed (Worker turns)')).toBeTruthy();
    expect(c.textContent).toContain('Chosen by you.');
    expect((await saved(saveProject)).ext.buildStyle).toBe('worker');
  });

  it('a sea improvement says it is built as Fishing Boats and warns when land terrains are mixed in', async () => {
    const imp = newImprovement('Kelp Bed');
    imp.lists = { ...imp.lists, Improvement_ValidTerrains: pickEdit('TerrainType', ['TERRAIN_COAST', 'TERRAIN_GRASS']) };
    const { c } = await mount([imp], 'Kelp Bed');
    // A list since format 8 (keyed by its table), its sea note under it.
    expect(c.querySelector('[data-field="Improvement_ValidTerrains"]')).toBeTruthy();
    expect(c.querySelector('.editor')!.textContent).toMatch(/Grassland\s+would not be used/);
    await tab(c, 'How it is built');
    expect(c.textContent).toContain('built the way Fishing Boats are');
    expect(c.querySelectorAll('.rj-choice-card input[name^="build-style"]')).toHaveLength(0);
  });

  it('fills terrains, resources and yields from the improvement it is based on', async () => {
    const imp = newImprovement('Rice Paddy');
    imp.lists = { ...imp.lists, Improvement_ValidTerrains: pickEdit('TerrainType', []) };
    const { c, saveProject } = await mount([imp], 'Rice Paddy');
    await click(buttonByText(c, /Use Farm’s terrains, features, resources and yields/)!);
    expect(buttonByText(c, /Use Farm’s terrains/)).toBeFalsy();
    const out = await saved(saveProject);
    expect(out.lists?.Improvement_ValidTerrains).toEqual(pickEdit('TerrainType', ['TERRAIN_GRASS', 'TERRAIN_PLAINS', 'TERRAIN_DESERT']));
    expect(out.lists?.Improvement_Yields).toEqual({ added: [{ YieldType: 'YIELD_FOOD', Yield: 1 }] });
    expect(out.ext.resourceTypes).toEqual(['RESOURCE_WHEAT']);
  });

  it('based on the Mine, the fill also sets "Also on hills"', async () => {
    const imp = newImprovement('Quarry Pit');
    imp.row = { ...imp.row, new: 'IMPROVEMENT_MINE' };
    const { c, saveProject } = await mount([imp], 'Quarry Pit');
    expect(c.textContent).toContain('It also goes on hills');
    await click(buttonByText(c, /Use Mine’s terrains/)!);
    // Its own terrains (the Farm's, from a new improvement) would be replaced: it asks first, naming them.
    const dialog = c.querySelector('dialog')!;
    expect(dialog.textContent).toMatch(/replaces its terrains \(Grassland, Plains, Desert\) with those of Mine/);
    await click(buttonByText(dialog, 'Replace lists')!);
    const out = await saved(saveProject);
    expect(out.columns.HillsMakesValid).toBe(1);
    expect(out.lists?.Improvement_ValidTerrains).toBeUndefined();
    expect(out.ext.resourceTypes).toContain('RESOURCE_IRON');
  });

  it('"Whose land" writes the four ownership columns as one choice, and goes back to the base’s', async () => {
    const imp = newImprovement('Outpost');
    const { c, saveProject } = await mount([imp], 'Outpost');
    await tab(c, 'More rules');
    expect(card(c, 'Your land only').checked).toBe(true);
    await click(card(c, 'Your land or land nobody owns'));
    let out = await saved(saveProject);
    expect(out.columns).toEqual({ InAdjacentFriendly: 0, OutsideBorders: 1, OnlyCityStateTerritory: 0, IgnoreOwnership: 0 });
    expect(c.querySelector('.editor')!.textContent).not.toContain('These settings are in the project file but have no box');
    await click(buttonByText(c, /^Keep \(Your land only\)$/)!);
    out = await saved(saveProject);
    expect(out.columns).toEqual({});
  });

  it('extra yields on a resource and the fresh-water rows are edited in What it gives', async () => {
    const imp = newImprovement('Orchard');
    const { c, saveProject } = await mount([imp], 'Orchard');
    await tab(c, 'What it gives');
    const resYields = c.querySelector('[data-field="ext.resourceYields"]')!;
    await typeInto(resYields.querySelector('.fc-combobox input') as HTMLInputElement, 'wheat');
    const item = Array.from(resYields.querySelectorAll('.fc-picker-list .rj-item')).find((o) => o.textContent === 'Wheat')!;
    await act(async () => item.dispatchEvent(new MouseEvent('click', { bubbles: true })));
    const out = await saved(saveProject);
    expect(out.ext.resourceYields).toEqual([{ resourceType: 'RESOURCE_WHEAT', yieldType: 'YIELD_CULTURE', amount: 1 }]);
    expect(c.textContent).toContain('Fresh-water yields from a technology');
  });

  it('its labels and hints use the app’s words', () => {
    for (const [key, l] of Object.entries(FIELD_LABELS.improvement ?? {})) {
      expect(bannedIn(l.label), key).toEqual([]);
      expect(bannedIn((l.hint ?? '').replace(/\(Modders: [^)]*\)/g, '')), key).toEqual([]);
    }
  });
});
