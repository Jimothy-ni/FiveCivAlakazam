// @vitest-environment jsdom
/**
 * The promotion editor: six tabs; on Basics how units get it, which kinds of
 * unit can take it (ticked from the promotion it is based on), what it needs
 * first, and where this mod uses it; on Combat its bonus against a combat type as
 * rows.
 */
import { describe, it, expect, vi } from 'vitest';
import { act } from 'react';
import { newProject, newPromotion, newUnit } from '../src/core/factory';
import { componentTypeName, normalizeTypePrefix } from '../src/core/ids';
import type { ModComponent, ModProject, PromotionComponent } from '../src/core/types';
import { buttonByText, chooseOption, click, mountApp } from './support/renderer';
import { pickEdit } from './support/lists';
import { isNew } from '../src/core/types';

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

const editorTabs = (c: HTMLElement) => Array.from(c.querySelectorAll<HTMLElement>('.editor [role=tab]'));
const tab = async (c: HTMLElement, name: string) => click(editorTabs(c).find((t) => t.textContent?.startsWith(name))!);
const field = (c: ParentNode, key: string) => c.querySelector<HTMLElement>(`.editor [data-field="${key}"]`);

async function mount(components: ModComponent[], open: string) {
  const project = newProject('Promotions', 'T');
  project.components.push(...components);
  const saveProject = vi.fn<(dir: string, p: ModProject) => Promise<void>>(() => Promise.resolve());
  const c = await mountApp(project, { saveProject });
  await click(buttonByText(c.querySelector('.fc-side')!, new RegExp(open))!);
  return { c, saveProject };
}
async function saved(saveProject: ReturnType<typeof vi.fn>): Promise<PromotionComponent> {
  await act(async () => {
    window.dispatchEvent(new KeyboardEvent('keydown', { key: 's', ctrlKey: true, bubbles: true }));
    await new Promise((r) => setTimeout(r, 20));
  });
  const p = saveProject.mock.calls.at(-1)![1] as ModProject;
  return p.components.find((x) => isNew(x, 'promotion')) as PromotionComponent;
}
const promotion = (name: string, base: string): PromotionComponent => {
  const p = newPromotion(name);
  p.row = { ...p.row, new: base };
  return p;
};
const ticks = (box: HTMLElement) =>
  Object.fromEntries(Array.from(box.querySelectorAll('label.rj-check')).map((l) => [l.textContent?.trim(), (l.querySelector('input') as HTMLInputElement).checked]));

describe('the promotion editor', () => {
  it('has six tabs by goal', async () => {
    const { c } = await mount([promotion('Hard March', 'PROMOTION_SHOCK_1')], 'Hard March');
    expect(editorTabs(c).map((t) => t.textContent?.replace(/ \d+ to do$/, ''))).toEqual(['Basics', 'Combat', 'Movement and sight', 'Healing and experience', 'Air and sea', 'More settings']);
  });

  it('"How units get it" keeps the base’s choice and writes CannotBeChosen', async () => {
    const { c, saveProject } = await mount([promotion('Hard March', 'PROMOTION_SHOCK_1')], 'Hard March');
    const select = field(c, 'CannotBeChosen')!.querySelector('select')!;
    expect(select.options[0]!.textContent).toBe('Keep (Picked on level-up)');
    await chooseOption(select, '1');
    expect((await saved(saveProject)).columns.CannotBeChosen).toBe(1);
    // Only given free: what it needs first is not asked.
    expect(field(c, 'PromotionPrereqOr1')).toBeNull();
  });

  it('"Which units can take it" starts from Shock I and writes what changes', async () => {
    const { c, saveProject } = await mount([promotion('Hard March', 'PROMOTION_SHOCK_1')], 'Hard March');
    const box = field(c, 'UnitPromotions_UnitCombats')!;
    expect(ticks(box)).toMatchObject({ Melee: true, Mounted: true, Gunpowder: true, Armour: true, Archers: false });
    const melee = Array.from(box.querySelectorAll('label.rj-check')).find((l) => l.textContent?.trim() === 'Melee')!.querySelector('input')!;
    const archers = Array.from(box.querySelectorAll('label.rj-check')).find((l) => l.textContent?.trim() === 'Archers')!.querySelector('input')!;
    await click(melee);
    await click(archers);
    const p = await saved(saveProject);
    expect(p.lists?.UnitPromotions_UnitCombats).toEqual({ added: [{ UnitCombatType: 'UNITCOMBAT_ARCHER' }], removed: [{ UnitCombatType: 'UNITCOMBAT_MELEE' }] });
  });

  it('"Needs one of these first" shows Shock II’s prerequisite and writes a list of its own', async () => {
    const { c, saveProject } = await mount([promotion('Hard March', 'PROMOTION_SHOCK_2')], 'Hard March');
    const box = field(c, 'PromotionPrereqOr1')!;
    expect(box.textContent).toMatch(/Shock I/);
    expect(box.textContent).toMatch(/Keep \(Shock I\)/);
    await click(box.querySelector('button[aria-label="Remove Shock I"]')!);
    // Emptied: it needs none.
    const p = await saved(saveProject);
    expect(p.columns.PromotionPrereqOr1).toBeUndefined();
    expect(p.ext.noPrereqOr).toBe(true);
    expect(field(c, 'PromotionPrereqOr1')!.textContent).toMatch(/Needs none, unlike Shock II/);
  });

  it('"Against a combat type" adds a row on the Combat tab', async () => {
    const { c, saveProject } = await mount([promotion('Pike Wall', 'PROMOTION_FORMATION_1')], 'Pike Wall');
    await tab(c, 'Combat');
    const box = field(c, 'UnitPromotions_UnitCombatMods')!;
    // The row it keeps from Formation I is in place, with Change and Remove (the one list field).
    const kept = Array.from(box.querySelectorAll('li')).find((li) => /\+33% against Mounted/.test(li.textContent ?? ''));
    expect(kept?.querySelector('button[aria-label^="Remove"]')).toBeTruthy();
    await click(buttonByText(box, /^Add a combat type/)!);
    const p = await saved(saveProject);
    expect(p.lists?.UnitPromotions_UnitCombatMods?.added).toEqual([{ Modifier: 0 }]);
    // The strength group is open on the same tab, above the rows against combat types.
    expect(field(c, 'CombatPercent')).not.toBeNull();
    expect(field(c, 'CombatPercent')!.compareDocumentPosition(box) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
  });

  it('says where this mod uses it, with a link', async () => {
    const p = promotion('Hard March', 'PROMOTION_SHOCK_1');
    const u = newUnit('Raider');
    u.lists = { ...u.lists, Unit_FreePromotions: pickEdit('PromotionType', [componentTypeName('promotion', p, normalizeTypePrefix(newProject('Promotions', 'T').properties.typePrefix))]) };
    const { c } = await mount([p, u], 'Hard March');
    const box = field(c, 'usedBy')!;
    expect(box.textContent).toMatch(/Unit: Raider/);
    expect(buttonByText(box, 'Open')).toBeTruthy();
  });
});
