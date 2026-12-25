// @vitest-environment jsdom
/**
 * "What it keeps from <base>" and the switch "Start with no copied effects", in
 * the real app: the child rows a new item starts with, in words, each with
 * Change and Remove; Remove writes `removed` (and the generated SQL deletes the
 * row), Undo clears it; Change goes to the typed field that edits the table, or
 * copies the row into the item's own rows; a base that is this mod's own item
 * is a link.
 */
import { describe, it, expect, vi } from 'vitest';
import { act } from 'react';
import { newBuilding, newProject, newPromotion, newUnit } from '../src/core/factory';
import { generateMod } from '../src/core/generate';
import { componentTypeName } from '../src/core/ids';
import { inheritedChildRows } from '../src/core/schema/baseRows';
import { DB_BUILDINGS } from '../src/core/schema/civ5db.generated';
import type { BuildingComponent, ModComponent, ModProject } from '../src/core/types';
import { buttonByText, click, mountApp, wait } from './support/renderer';
import { yieldEdit } from './support/lists';

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

async function mount(components: ModComponent[], open: string) {
  const project = newProject('Keeps', 'T');
  project.components.push(...components);
  const saveProject = vi.fn<(dir: string, p: ModProject) => Promise<void>>(() => Promise.resolve());
  const c = await mountApp(project, { saveProject });
  await click(buttonByText(c.querySelector('.fc-side')!, new RegExp(open))!);
  return { c, saveProject };
}
async function saved(saveProject: ReturnType<typeof vi.fn>): Promise<ModProject> {
  await act(async () => {
    window.dispatchEvent(new KeyboardEvent('keydown', { key: 's', ctrlKey: true, bubbles: true }));
    await new Promise((r) => setTimeout(r, 20));
  });
  return saveProject.mock.calls.at(-1)![1] as ModProject;
}
const keeps = (c: HTMLElement) => c.querySelector<HTMLElement>('.fc-keeps')!;
const line = (c: HTMLElement, text: string) => Array.from(keeps(c).querySelectorAll('li')).find((li) => li.textContent?.includes(text)) as HTMLElement | undefined;
const building = (name: string, base: string): BuildingComponent => {
  const b = newBuilding(name);
  b.row = { ...b.row, new: base };
  return b;
};

describe('the list', () => {
  it('a Barracks copy lists "+15 experience for new land units" under its heading', async () => {
    const { c } = await mount([building('Drill Yard', 'BUILDING_BARRACKS')], 'Drill Yard');
    expect(keeps(c).textContent).toMatch(/What it keeps from Barracks/);
    expect(keeps(c).textContent).toMatch(/Experience for new units/);
    expect(line(c, '+15 experience for new land units')).toBeTruthy();
    // AI wishes are counted, not listed (the Barracks has one flavour).
    expect(keeps(c).textContent).toMatch(/And 1 setting for how much computer players want it, kept as it is\./);
  });

  it('Remove writes the key, strikes the line through and the SQL deletes the row; Undo clears it', async () => {
    const b = building('Drill Yard', 'BUILDING_BARRACKS');
    const { c, saveProject } = await mount([b], 'Drill Yard');
    await click(buttonByText(line(c, 'land units')!, 'Remove')!);
    expect(line(c, 'land units')!.querySelector('s')).toBeTruthy();
    let p = await saved(saveProject);
    const mine = p.components[0]!;
    expect(mine.lists).toEqual({ Building_DomainFreeExperiences: { removed: [{ DomainType: 'DOMAIN_LAND' }] } });
    const sql = generateMod(p).files.find((f) => f.path.startsWith('SQL/Building_'))!.content;
    expect(sql).toContain(`DELETE FROM Building_DomainFreeExperiences WHERE BuildingType = '${componentTypeName('building', mine, '')}' AND DomainType = 'DOMAIN_LAND';`);
    expect(generateMod(p).explain.find((e) => e.title.includes('Drill Yard'))!.details).toContain('Experience for new units, removed: +15 experience for new land units.');

    await click(buttonByText(line(c, 'land units')!, 'Undo')!);
    expect(line(c, 'land units')!.querySelector('s')).toBeNull();
    p = await saved(saveProject);
    expect(p.components[0]!.lists).toBeUndefined();
  });

  it("Change on a Market's Gold yield opens the Yields tab and focuses the Gold box", async () => {
    const { c } = await mount([building('Grand Bazaar', 'BUILDING_MARKET')], 'Grand Bazaar');
    await click(buttonByText(line(c, '+1 Gold in this city')!, 'Change')!);
    await wait(120);
    const gold = c.querySelector<HTMLElement>('[data-field="Building_YieldChanges.YIELD_GOLD"]');
    expect(gold).toBeTruthy();
    expect(document.activeElement).toBe(gold!.querySelector('input'));
  });

  it('Change on a row no box edits copies it into the item’s own rows, focused, and marks the line', async () => {
    // (The Market's +25% Gold has a box of its own: see tests/building-editor.test.tsx.)
    const { c, saveProject } = await mount([building('Grand Shrine', 'BUILDING_TEMPLE_ARTEMIS')], 'Grand Shrine');
    await click(buttonByText(line(c, '+10% Food in every city')!, 'Change')!);
    await wait(120);
    const row = c.querySelector<HTMLElement>('[data-field="Building_GlobalYieldModifiers#0"]');
    expect(row).toBeTruthy();
    expect(row!.contains(document.activeElement)).toBe(true);
    // A list edited here is the one list field: the kept line says its copy below changes it.
    expect(line(c, '+10% Food')!.textContent).toMatch(/\(changed below\)/);
    const p = await saved(saveProject);
    expect(p.components[0]!.lists).toEqual({ Building_GlobalYieldModifiers: { added: [{ YieldType: 'YIELD_FOOD', Yield: 10 }] } });
  });

  it('a line the typed field also sets is marked "Changed here"', async () => {
    const b = building('Grand Bazaar', 'BUILDING_MARKET');
    b.lists = { ...b.lists, Building_YieldChanges: yieldEdit({ YIELD_GOLD: 3 }) };
    const { c } = await mount([b], 'Grand Bazaar');
    expect(line(c, '+1 Gold in this city')!.textContent).toMatch(/Changed here/);
  });

  it('folds when there are more than 6 lines, and says how many', async () => {
    const big = DB_BUILDINGS.find((x) => inheritedChildRows('building', x.type).filter((t) => t.role === 'effect').reduce((n, t) => n + t.rows.length, 0) > 6)!;
    const n = inheritedChildRows('building', big.type).filter((t) => t.role === 'effect').reduce((k, t) => k + t.rows.length, 0);
    const { c } = await mount([building('Big One', big.type)], 'Big One');
    const summary = keeps(c).querySelector('details > summary');
    expect(summary?.textContent).toBe(`What it keeps from ${big.label} (${n})`);
    expect(keeps(c).querySelector('details')!.open).toBe(false);
  });

  it('a base that is this mod’s own item is one line with a button that opens it', async () => {
    const first = building('First Hall', 'BUILDING_MARKET');
    const second = building('Second Hall', componentTypeName('building', first, ''));
    const { c } = await mount([first, second], 'Second Hall');
    expect(keeps(c).textContent).toMatch(/Based on First Hall \(this mod\)/);
    expect(keeps(c).querySelectorAll('li')).toHaveLength(0);
    await click(buttonByText(keeps(c), 'Open First Hall')!);
    expect(c.querySelector('#editor-heading')!.closest('.editor')!.querySelector<HTMLInputElement>('[data-field="name"] input')!.value).toBe('First Hall');
  });
});

describe('Start with no copied effects', () => {
  it('turns on, is saved, and the list says the item starts with none of the base’s effects', async () => {
    const { c, saveProject } = await mount([building('Bare Market', 'BUILDING_MARKET')], 'Bare Market');
    const sw = keeps(c).querySelector<HTMLInputElement>('input[role=switch]')!;
    expect(sw.closest('label')!.textContent).toMatch(/^Start with no copied effects/);
    expect(sw.checked).toBe(false);
    // The line is there before, so its going is the switch's doing.
    expect(line(c, '+25% Gold')).toBeTruthy();
    await click(sw);
    expect(keeps(c).textContent).toMatch(/None: this building starts with no effects of Market\./);
    expect(line(c, '+25% Gold')).toBeUndefined();
    expect((await saved(saveProject)).components[0]).toMatchObject({ row: { noCopiedEffects: true } });
  });

  it('a promotion keeps nothing besides: the switch hint names no kept settings', async () => {
    const promo = newPromotion('Sharp Eye');
    promo.row = { ...promo.row, new: 'PROMOTION_ACCURACY_1' };
    const { c } = await mount([promo], 'Sharp Eye');
    const hint = keeps(c).querySelector<HTMLInputElement>('input[role=switch]')!.closest('label')!.textContent!;
    expect(hint).toMatch(/starts with none of the effects listed here\. Accuracy I’s own values in the boxes are still kept, such as its combat bonuses\.$/);
    expect(hint).not.toMatch(/\. stays?\./);
  });

  it('a unit keeps its sounds and Roles for computer players, counted in one line', async () => {
    const u = newUnit('Quiet Warrior');
    u.row = { ...u.row, new: 'UNIT_WARRIOR' };
    u.row = { ...u.row, noCopiedEffects: true };
    const { c } = await mount([u], 'Quiet Warrior');
    expect(keeps(c).textContent).toMatch(/None: this unit starts with no effects of Warrior\./);
    expect(keeps(c).textContent).toMatch(/And 7 settings for its sounds, its roles for computer players and how much computer players want it, kept as they are\./);
  });
});
