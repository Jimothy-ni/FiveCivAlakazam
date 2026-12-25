// @vitest-environment jsdom
/**
 * The resource editor: four goal tabs, the "Kind of
 * resource" choice, happiness only for a luxury, the amount per tile only for a
 * strategic resource, where it appears as rows with Remove, and the improvement
 * that connects it. The rows on the real game database are in
 * tests/improvements-resources-core.test.ts.
 */
import { describe, it, expect, vi } from 'vitest';
import { act } from 'react';
import { newProject, newResource } from '../src/core/factory';
import { FIELD_LABELS } from '../src/core/schema/fieldLabels';
import { bannedIn } from '../src/core/vocabulary';
import type { ModComponent, ModProject, ResourceComponent } from '../src/core/types';
import { boxName, buttonByText, click, mountApp, typeInto } from './support/renderer';

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

const resource = (name: string, base: string): ResourceComponent => {
  const r = newResource(name);
  r.row = { ...r.row, new: base };
  return r;
};

async function mount(components: ModComponent[], open: string) {
  const saveProject = vi.fn<(dir: string, p: ModProject) => Promise<void>>(() => Promise.resolve());
  const p = newProject('Resources', 'T');
  p.components.push(...components);
  const c = await mountApp(p, { saveProject });
  await click(buttonByText(c.querySelector('.fc-side')!, new RegExp(open))!);
  return { c, saveProject };
}
async function saved(saveProject: ReturnType<typeof vi.fn>): Promise<ResourceComponent> {
  await act(async () => {
    window.dispatchEvent(new KeyboardEvent('keydown', { key: 's', ctrlKey: true, bubbles: true }));
    await new Promise((r) => setTimeout(r, 20));
  });
  return (saveProject.mock.calls.at(-1)![1] as ModProject).components[0] as ResourceComponent;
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

describe('resource editor', () => {
  it('has four goal tabs', async () => {
    const { c } = await mount([resource('Rye', 'RESOURCE_WHEAT')], 'Rye');
    expect(tabs(c).map((t) => t.textContent?.replace(/\s*\d+ (problems?|warnings?).*$/, ''))).toEqual(['Basics', 'What it gives', 'Where it appears', 'Text and art']);
  });

  it('a new resource with no way into a game is told so on Where it appears, by the setting that puts it on every map', async () => {
    const { c } = await mount([resource('Rye', 'RESOURCE_WHEAT')], 'Rye');
    expect(tabs(c).find((t) => /Where it appears/.test(t.textContent ?? ''))?.textContent).toMatch(/1 warning/);
    await tab(c, 'Where it appears');
    expect(field(c, 'Scatter it over the map')).toBeDefined();
    await tab(c, 'What it gives');
    expect(c.textContent).toContain('Who gives it');
    expect(field(c, 'Every player starts with this many')).toBeDefined();
    expect(field(c, 'Given by mercantile city-states')).toBeDefined();
  });

  it('an improvement may turn it up: the box beside the improvement writes that improvement’s row', async () => {
    const { c, saveProject } = await mount([resource('Plantain', 'RESOURCE_BANANA')], 'Plantain');
    await tab(c, 'What it gives');
    const box = field(c, 'May turn up under it, not counted as yours: 1 chance in')!;
    const input = box.querySelector('input') as HTMLInputElement;
    await typeInto(input, '20');
    const out = await saved(saveProject);
    expect(out.lists?.Improvement_ResourceTypes?.added).toEqual([{ ImprovementType: 'IMPROVEMENT_PLANTATION', ResourceMakesValid: 1, ResourceTrade: 1, DiscoveryRand: 20 }]);
  });

  it('“Scatter it over the map” starts at 1 for each civilization, takes a number, and leaves nothing behind when switched off', async () => {
    const { c, saveProject } = await mount([resource('Tin', 'RESOURCE_IRON')], 'Tin');
    await tab(c, 'Where it appears');
    const box = () => field(c, 'Scatter it over the map')!;
    const tick = () => box().querySelector<HTMLInputElement>('input[type=checkbox]')!;
    expect(box().querySelector('input[type=number]')).toBeNull();
    await click(tick());
    expect((await saved(saveProject)).ext).toEqual({ scatterPerCivilization: 1 });
    await typeInto(box().querySelector<HTMLInputElement>('input[type=number]')!, '3');
    expect((await saved(saveProject)).ext).toEqual({ scatterPerCivilization: 3 });
    // A strategic resource: where its amount is set; and what a script means for the mod.
    expect(box().textContent).toContain('Each tile holds one of the amounts in “Amount per tile”, on Basics.');
    expect(box().textContent).toContain('single player only');
    expect(c.textContent).not.toContain('The random map scripts never place a resource a mod adds.');
    expect(bannedIn(box().textContent ?? '')).toEqual([]);
    await click(tick());
    expect((await saved(saveProject)).ext).toEqual({});
  });

  it('"Kind of resource" is a choice with what each kind does; happiness shows only for a luxury', async () => {
    const { c, saveProject } = await mount([resource('Rye', 'RESOURCE_WHEAT')], 'Rye');
    expect(c.textContent).toContain('Keep (Bonus)');
    expect(c.textContent).toContain('Makes your empire happy (Silk).');
    expect(field(c, 'Happiness it gives')).toBeUndefined();
    await click(card(c, 'Luxury'));
    const box = field(c, 'Happiness it gives')!;
    expect(box.querySelector('input')!.getAttribute('placeholder')).toBe('Keep (4)');
    expect((await saved(saveProject)).columns.ResourceClassType).toBe('RESOURCECLASS_LUXURY');
  });

  it('the amount per tile shows for a strategic resource only, with the base’s amounts', async () => {
    const { c } = await mount([resource('Tin', 'RESOURCE_IRON'), resource('Rye', 'RESOURCE_WHEAT')], 'Tin');
    const amount = field(c, 'Amount per tile')!;
    expect(amount.textContent).toContain('6 per tile');
    expect(amount.textContent).toContain('2 per tile');
    await click(buttonByText(c.querySelector('.fc-side')!, /Rye/)!);
    expect(field(c, 'Amount per tile')).toBeUndefined();
  });

  it('lists where it appears with Remove and Undo, under the map-script notice', async () => {
    const { c, saveProject } = await mount([resource('Rye', 'RESOURCE_WHEAT')], 'Rye');
    await tab(c, 'Where it appears');
    expect(c.textContent).toContain('The random map scripts never place a resource a mod adds.');
    const terrains = field(c, 'Terrains it appears on')!;
    expect(terrains.textContent).toContain('Appears on Plains');
    await click(terrains.querySelector('button[aria-label^="Remove Appears on Plains from "]')!);
    expect(terrains.querySelector('s')?.textContent).toBe('Appears on Plains');
    expect((await saved(saveProject)).lists?.Resource_TerrainBooleans).toEqual({ removed: [{ TerrainType: 'TERRAIN_PLAINS' }] });
    await click(terrains.querySelector('button[aria-label^="Undo removing Appears on Plains from "]')!);
    expect((await saved(saveProject)).lists?.Resource_TerrainBooleans).toBeUndefined();
  });

  it('replaces the improvement that connects it, with the old one’s extra yields', async () => {
    const { c, saveProject } = await mount([resource('Plantain', 'RESOURCE_BANANA')], 'Plantain');
    await tab(c, 'What it gives');
    const picker = c.querySelector('[data-field="connectedBy"]')!;
    const input = picker.querySelector('.fc-combobox input') as HTMLInputElement;
    expect(input.getAttribute('placeholder') ?? '').toMatch(/Keep \(Plantation\)/);
    await typeInto(input, 'pasture');
    const item = Array.from(picker.querySelectorAll('.fc-picker-list .rj-item')).find((o) => o.textContent === 'Pasture')!;
    await act(async () => item.dispatchEvent(new MouseEvent('click', { bubbles: true })));
    const out = await saved(saveProject);
    expect(out.lists?.Improvement_ResourceTypes).toEqual({
      added: [{ ImprovementType: 'IMPROVEMENT_PASTURE', ResourceMakesValid: 1, ResourceTrade: 1 }],
      removed: [{ ImprovementType: 'IMPROVEMENT_PLANTATION' }],
    });
    expect(out.lists?.Improvement_ResourceType_Yields?.removed).toEqual([
      { ImprovementType: 'IMPROVEMENT_PLANTATION', YieldType: 'YIELD_FOOD' },
      { ImprovementType: 'IMPROVEMENT_PLANTATION', YieldType: 'YIELD_PRODUCTION' },
    ]);
  });

  it('its labels and hints use the app’s words', () => {
    for (const [key, l] of Object.entries(FIELD_LABELS.resource ?? {})) {
      expect(bannedIn(l.label), key).toEqual([]);
      expect(bannedIn((l.hint ?? '').replace(/\(Modders: [^)]*\)/g, '')), key).toEqual([]);
    }
  });
});
