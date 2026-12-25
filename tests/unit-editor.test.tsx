// @vitest-environment jsdom
/**
 * The unit editor: six tabs by goal, Range and Sight on Basics with the base
 * unit's values, code boxes as pickers, the resources it needs and what it
 * upgrades to as controls of their own, and the base unit's free promotions as
 * tick boxes that can be unticked.
 */
import { describe, it, expect, vi } from 'vitest';
import { act } from 'react';
import { newCivilization, newProject, newUnit } from '../src/core/factory';
import type { ModComponent, ModProject, UnitComponent } from '../src/core/types';
import { buttonByText, chooseOption, click, mountApp, typeInto } from './support/renderer';
import { isNew } from '../src/core/types';

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

const editorTabs = (c: HTMLElement) => Array.from(c.querySelectorAll<HTMLElement>('.editor [role=tab]'));
const tab = async (c: HTMLElement, name: string) => click(editorTabs(c).find((t) => t.textContent?.startsWith(name))!);
const field = (c: ParentNode, key: string) => c.querySelector<HTMLElement>(`.editor [data-field="${key}"]`);

async function mount(components: ModComponent[], open: string) {
  const project = newProject('Units', 'T');
  project.components.push(...components);
  const saveProject = vi.fn<(dir: string, p: ModProject) => Promise<void>>(() => Promise.resolve());
  const c = await mountApp(project, { saveProject });
  await click(buttonByText(c.querySelector('.fc-side')!, new RegExp(open))!);
  return { c, saveProject };
}
async function saved(saveProject: ReturnType<typeof vi.fn>): Promise<UnitComponent> {
  await act(async () => {
    window.dispatchEvent(new KeyboardEvent('keydown', { key: 's', ctrlKey: true, bubbles: true }));
    await new Promise((r) => setTimeout(r, 20));
  });
  const p = saveProject.mock.calls.at(-1)![1] as ModProject;
  return p.components.find((x) => isNew(x, 'unit')) as UnitComponent;
}
const unit = (name: string, base: string): UnitComponent => {
  const u = newUnit(name);
  u.row = { ...u.row, new: base };
  return u;
};
const pick = (root: HTMLElement) => act(async () => root.querySelector('.fc-picker-list .rj-item')!.dispatchEvent(new MouseEvent('click', { bubbles: true })));

describe('the unit editor', () => {
  it('applies an exclusive extra unit without taking the existing replacement slot', async () => {
    const civ = newCivilization('Atlantis');
    const original = unit('Champion', 'UNIT_WARRIOR');
    original.ext.availability = { mode: 'unique', civilizationComponentId: civ.id };
    const { c, saveProject } = await mount([unit('Sentinel', 'UNIT_WARRIOR'), original, civ], 'Sentinel');
    await chooseOption(field(c, 'ext.availability')!.querySelector('select')!, 'exclusive');
    const apply = buttonByText(c, 'Apply change')!;
    expect(apply.disabled).toBe(false);
    await click(apply);
    expect((await saved(saveProject)).ext.availability).toEqual({ mode: 'exclusive', civilizationComponentId: civ.id });
  });

  it('previews a training limit, allows cancellation and keeps unlimited training across owner changes', async () => {
    const first = newCivilization('Atlantis');
    const second = newCivilization('Avalon');
    const sentinel = unit('Sentinel', 'UNIT_WARRIOR');
    sentinel.ext.availability = { mode: 'exclusive', civilizationComponentId: first.id };
    const { c, saveProject } = await mount([sentinel, first, second], 'Sentinel');
    const limit = () => field(c, 'ext.availability.trainingLimit')!.querySelector('select')!;
    expect(limit().value).toBe('one');
    await chooseOption(limit(), 'unlimited');
    expect(c.textContent).toContain('There is no training limit.');
    await click(buttonByText(c.querySelector('.editor')!, 'Cancel')!);
    expect(limit().value).toBe('one');
    await chooseOption(limit(), 'unlimited');
    await click(buttonByText(c, 'Apply change')!);
    await chooseOption(field(c, 'ext.availability')!.querySelector('select')!, second.id);
    await click(buttonByText(c, 'Apply change')!);
    expect((await saved(saveProject)).ext.availability).toEqual({
      mode: 'exclusive', civilizationComponentId: second.id, trainingLimit: 'unlimited',
    });
    await chooseOption(limit(), 'one');
    await click(buttonByText(c, 'Apply change')!);
    expect((await saved(saveProject)).ext.availability).toEqual({ mode: 'exclusive', civilizationComponentId: second.id });
  });

  it('has six tabs by goal', async () => {
    const { c } = await mount([unit('Raider', 'UNIT_WARRIOR')], 'Raider');
    expect(editorTabs(c).map((t) => t.textContent?.replace(/ \d+ to do$/, ''))).toEqual(['Basics', 'Abilities', 'Building and buying', 'Type and role', 'Text, art and sound', 'More settings']);
  });

  it('shows Range and Sight on Basics with the Archer’s values, open', async () => {
    const { c } = await mount([unit('Longbow', 'UNIT_ARCHER')], 'Longbow');
    expect(field(c, 'Range')!.querySelector('input')!.placeholder).toBe('Keep (2)');
    expect(field(c, 'BaseSightRange')!.querySelector('input')!.placeholder).toBe('Keep (2)');
    // The techs say what they keep.
    expect(field(c, 'ObsoleteTech')!.textContent).toMatch(/Goes out of date with/);
  });

  it('offers the combat type as a picker of plain names', async () => {
    const { c } = await mount([unit('Raider', 'UNIT_SPEARMAN')], 'Raider');
    await tab(c, 'Type and role');
    const box = field(c, 'CombatClass')!;
    expect(box.textContent).toMatch(/Combat type/);
    // Fourteen kinds: a searchable picker, whose blank says what it keeps.
    const input = box.querySelector<HTMLInputElement>('.fc-combobox input')!;
    expect(input.placeholder).toBe('Keep (Melee)');
    await typeInto(input, 'mounted');
    const options = Array.from(box.querySelectorAll('.fc-picker-list .rj-item')).map((o) => o.textContent);
    expect(options).toEqual(['Mounted']);
  });

  it('lists the copied Iron as a resource it needs, and adds a resource of its own', async () => {
    const { c, saveProject } = await mount([unit('Legionary', 'UNIT_SWORDSMAN')], 'Legionary');
    const needs = field(c, 'Unit_ResourceQuantityRequirements')!;
    // The row it keeps from the Swordsman is in place, with Change and Remove (the one list field).
    const kept = Array.from(needs.querySelectorAll('li')).find((li) => /Needs 1 Iron/.test(li.textContent ?? ''));
    expect(kept?.querySelector('button[aria-label^="Remove"]')).toBeTruthy();
    await click(buttonByText(needs, /Add a resource/)!);
    const u = await saved(saveProject);
    expect(u.lists?.Unit_ResourceQuantityRequirements?.added).toEqual([{ Cost: 0 }]);
  });

  it('removing the copied Iron writes a removed key', async () => {
    const { c, saveProject } = await mount([unit('Legionary', 'UNIT_SWORDSMAN')], 'Legionary');
    const line = Array.from(field(c, 'Unit_ResourceQuantityRequirements')!.querySelectorAll('li')).find((li) => li.textContent?.includes('Needs 1 Iron'))!;
    await click(buttonByText(line, 'Remove')!);
    const u = await saved(saveProject);
    expect(u.lists?.Unit_ResourceQuantityRequirements?.removed).toEqual([{ ResourceType: 'RESOURCE_IRON' }]);
    expect(field(c, 'Unit_ResourceQuantityRequirements')!.textContent).not.toMatch(/From Swordsman/);
  });

  it('"Upgrades to" keeps the base’s, and a pick replaces it', async () => {
    const { c, saveProject } = await mount([unit('Raider', 'UNIT_WARRIOR')], 'Raider');
    const box = field(c, 'Unit_ClassUpgrades')!;
    const input = box.querySelector<HTMLInputElement>('.fc-combobox input')!;
    expect(input.placeholder || box.textContent).toMatch(/Keep \(Swordsman\)/);
    await typeInto(input, 'Knight');
    await pick(box);
    const u = await saved(saveProject);
    expect(u.lists?.Unit_ClassUpgrades).toEqual({ added: [{ UnitClassType: 'UNITCLASS_KNIGHT' }], removed: [{ UnitClassType: 'UNITCLASS_SWORDSMAN' }] });
  });

  it("ticks the Spearman's own promotion, and unticking it drops it", async () => {
    const { c, saveProject } = await mount([unit('Pike', 'UNIT_SPEARMAN')], 'Pike');
    await tab(c, 'Abilities');
    const box = field(c, 'Unit_FreePromotions')!;
    expect(box.textContent).toMatch(/Spearman has these \(untick one to drop it\)/);
    const own = Array.from(box.querySelectorAll('label.rj-check')).find((l) => l.textContent?.includes('Bonus vs Mounted (50)'))!;
    const tick = own.querySelector('input')!;
    expect(tick.checked).toBe(true);
    await click(tick);
    const u = await saved(saveProject);
    expect(u.lists?.Unit_FreePromotions?.removed).toEqual([{ PromotionType: 'PROMOTION_ANTI_MOUNTED_I' }]);
    expect(u.lists?.Unit_FreePromotions?.added).toBeUndefined();
  });

  it('a Missionary copy shows its religion fold with the base values', async () => {
    const { c } = await mount([unit('Preacher', 'UNIT_MISSIONARY')], 'Preacher');
    await tab(c, 'Abilities');
    const fold = Array.from(c.querySelectorAll<HTMLDetailsElement>('.editor-tabpanel details')).find((d) => d.querySelector('summary')?.textContent?.startsWith('Religion'))!;
    await act(async () => {
      fold.open = true;
      fold.dispatchEvent(new Event('toggle'));
    });
    expect(field(c, 'ReligiousStrength')!.querySelector('input')!.placeholder).toBe('Keep (1000)');
  });

  it('a new resource row picks from the game’s resources', async () => {
    const u = unit('Legionary', 'UNIT_SWORDSMAN');
    u.lists = { Unit_ResourceQuantityRequirements: { added: [{ ResourceType: 'RESOURCE_IRON', Cost: 2 }] } };
    const { c } = await mount([u], 'Legionary');
    const box = field(c, 'Unit_ResourceQuantityRequirements')!;
    // Its own row replaces the Iron it starts with, so the note no longer lists it.
    expect(box.textContent).not.toMatch(/From Swordsman/);
    const amount = box.querySelector<HTMLInputElement>('input[aria-label^="How many"]')!;
    expect(amount.value).toBe('2');
  });
});
