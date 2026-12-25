// @vitest-environment jsdom
/**
 * The editor controls for tri-state building placement, improvement features /
 * worked resources / hills, the leader-flavour note, the era's "current
 * era" group, and the project's own units and buildings in the reference
 * pickers.
 */
import { describe, it, expect, vi } from 'vitest';
import { act } from 'react';
import { newBuilding, newCivilization, newEra, newImprovement, newProject, newResource, newUnit } from '../src/core/factory';
import { LEADER_FLAVOR_GUIDANCE } from '../src/core/schema/civ5data';
import type { BuildingComponent, ImprovementComponent, ModProject } from '../src/core/types';
import { TABLE_FIELDS } from '../src/renderer/src/editors/tableFields';
import { boxName, chooseOption, click, mountApp, typeInto } from './support/renderer';

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

/** Mount the app on `project`, open the component named `open`, and capture saves. */
async function mount(project: ModProject, open: string) {
  const saveProject = vi.fn<(dir: string, p: ModProject) => Promise<void>>(() => Promise.resolve());
  const c = await mountApp(project, { saveProject });
  const row = Array.from(c.querySelectorAll('.fc-side button')).find((b) => b.textContent?.includes(open));
  expect(row, `side row ${open}`).toBeTruthy();
  await click(row!);
  return { c, saveProject };
}
const tab = async (c: HTMLElement, name: string) => {
  const t = Array.from(c.querySelectorAll('.editor [role=tab]')).find((x) => x.textContent === name || x.textContent?.startsWith(name + ' '));
  expect(t, `tab ${name}`).toBeTruthy();
  await click(t!);
};
const field = (c: Element, name: string) =>
  Array.from(c.querySelectorAll('.rj-field')).find((f) => boxName(f) === name) as HTMLElement | undefined;
/** Save now (Ctrl+S) and return the project last written. */
async function saved(saveProject: ReturnType<typeof vi.fn>): Promise<ModProject> {
  await act(async () => {
    window.dispatchEvent(new KeyboardEvent('keydown', { key: 's', ctrlKey: true, bubbles: true }));
    await new Promise((r) => setTimeout(r, 20));
  });
  expect(saveProject).toHaveBeenCalled();
  return saveProject.mock.calls.at(-1)![1] as ModProject;
}
/** The labels a searchable picker offers for `query`. */
async function offered(picker: Element, query: string): Promise<string[]> {
  const input = picker.querySelector('.fc-combobox input') as HTMLInputElement;
  expect(input, 'searchable picker').toBeTruthy();
  await typeInto(input, query);
  return Array.from(picker.querySelectorAll('.fc-picker-list .rj-item')).map((o) => o.textContent ?? '');
}

describe('building placement is three-way', () => {
  it('reads its Water column as Require, and Keep really keeps once changed (placement rules are columns, format 9)', async () => {
    const p = newProject('Mod', 'Me');
    const b = newBuilding('Harbour Hall');
    b.columns = { ...b.columns, Water: 1 };
    p.components.push(b);
    const { c, saveProject } = await mount(p, 'Harbour Hall');
    await tab(c, 'Where and when');

    const group = c.querySelector('[data-field="placementRules"]') as HTMLElement;
    expect(group, 'Go to finds placementRules').toBeTruthy();
    const coastal = field(group, 'Coastal')!.querySelector('select') as HTMLSelectElement;
    expect(coastal.value).toBe('require');
    const river = field(group, 'On a river')!.querySelector('select') as HTMLSelectElement;
    expect(river.value).toBe('');
    expect(Array.from(river.options).map((o) => o.textContent)).toEqual(['Keep (Not required)', 'Require', 'Not required']);

    await chooseOption(river, 'clear');
    await chooseOption(coastal, '');
    const out = (await saved(saveProject)).components.find((x) => x.id === b.id) as BuildingComponent;
    expect(out.columns).toEqual({ River: 0 });
  });

  it('words the two mountain rules apart and holds Mountain/Hill/Flat here, not in More settings', async () => {
    const p = newProject('Mod', 'Me');
    p.components.push(newBuilding('Peak House'));
    const { c } = await mount(p, 'Peak House');
    await tab(c, 'Where and when');
    expect(field(c, 'Mountain within 2 tiles (Machu Picchu)')).toBeTruthy();
    expect(field(c, 'Next to a mountain (Observatory)')?.dataset.field).toBe('Mountain');
    expect(field(c, 'City on a hill')?.dataset.field).toBe('Hill');
    expect(field(c, 'City on flat ground')?.dataset.field).toBe('Flat');
    const grouped = TABLE_FIELDS.Buildings!.groups.flatMap((g) => (g.flags ?? []).map((f) => f.column));
    for (const col of ['Mountain', 'Hill', 'Flat', 'Water', 'River', 'FreshWater', 'NearbyMountainRequired']) expect(grouped).not.toContain(col);
  });
});

describe('improvement features, worked resources and hills', () => {
  it('offers features and resources (the project’s own included) and sets Hills three ways', async () => {
    const p = newProject('Mod', 'Me');
    const imp = newImprovement('Grove Camp');
    imp.columns = { ...imp.columns, HillsMakesValid: 1 };
    const res = newResource('Starfruit');
    p.components.push(imp, res);
    const { c, saveProject } = await mount(p, 'Grove Camp');

    // A list since format 8, keyed by its table, drawn as a pick list.
    const features = c.querySelector('[data-field="Improvement_ValidFeatures"]')!;
    expect(features.querySelector('.rj-name')?.textContent).toBe('Built on these features without removing them');
    const featureSelect = features.querySelector<HTMLInputElement>('[role=combobox]')!;
    await act(async () => { featureSelect.focus(); featureSelect.click(); });
    const featureLabels = Array.from(features.querySelectorAll('[role=option]'), o => o.textContent);
    expect(featureLabels).toContain('Forest');
    expect(featureLabels.some((l) => /Everest|Krakatoa|Fuji/.test(l ?? ''))).toBe(false);
    await click(Array.from(features.querySelectorAll('[role=option]')).find(o => o.textContent === 'Forest')!);

    const resources = c.querySelector('[data-field="ext.resourceTypes"]')!;
    expect(resources.querySelector('.rj-name')?.textContent).toBe('Resources it connects');
    expect(await offered(resources, 'starfruit')).toEqual(['Starfruit (this mod)']);
    await act(async () => resources.querySelector('.fc-picker-list .rj-item')!.dispatchEvent(new MouseEvent('click', { bubbles: true })));

    // Its HillsMakesValid column (format 9) is this box.
    const hills = field(c, 'Also on hills')!;
    expect(hills.dataset.field).toBe('HillsMakesValid');
    const hillsSelect = hills.querySelector('select') as HTMLSelectElement;
    expect(hillsSelect.value).toBe('1');
    await chooseOption(hillsSelect, '0');

    const out = (await saved(saveProject)).components.find((x) => x.id === imp.id) as ImprovementComponent;
    expect(out.lists?.Improvement_ValidFeatures).toEqual({ added: [{ FeatureType: 'FEATURE_FOREST' }] });
    expect(out.ext.resourceTypes).toHaveLength(1);
    expect(out.ext.resourceTypes![0]).toMatch(/STARFRUIT$/);
    expect(out.columns.HillsMakesValid).toBe(0);
    expect(TABLE_FIELDS.Improvements!.groups.flatMap((g) => (g.flags ?? []).map((f) => f.column))).not.toContain('HillsMakesValid');
  });
});

describe('the leader-flavour note', () => {
  it('says a blank flavour is written as 5, from the shared constant', async () => {
    const p = newProject('Mod', 'Me');
    p.components.push(newCivilization('Avalon'));
    const { c } = await mount(p, 'Avalon');
    await tab(c, 'Computer player');
    expect(c.textContent).toContain(LEADER_FLAVOR_GUIDANCE);
    expect(c.textContent).not.toContain("the game’s default is kept");
  });
});

describe('era settings for the current era have their own group', () => {
  it('splits "While a player is in this era" from the game-start group', () => {
    const groups = TABLE_FIELDS.Eras!.groups;
    const cols = (id: string) => {
      const g = groups.find((x) => x.id === id)!;
      return [...(g.numbers ?? []), ...(g.flags ?? [])].map((s) => s.column);
    };
    const current = groups.find((g) => g.id === 'current')!;
    expect(current.label).toBe('While a player is in this era');
    expect(cols('current').sort()).toEqual(
      ['EmbarkedUnitDefense', 'FaithCostMultiplier', 'WarmongerPercent', 'LaterEraBuildingConstructMod', 'ResearchAgreementCost', 'SpiesGrantedForEveryone', 'SpiesGrantedForPlayer', 'TradeRouteFoodBonusTimes100', 'TradeRouteProductionBonusTimes100'].sort()
    );
    for (const col of cols('current')) {
      expect(cols('gifts')).not.toContain(col);
      expect(cols('costs')).not.toContain(col);
    }
    expect(cols('gifts')).toContain('StartingGold');
    expect(cols('gifts')).toContain('NoGoodies');
  });

  it('shows the group in the Era editor', async () => {
    const p = newProject('Mod', 'Me');
    p.components.push(newEra('Steam Age'));
    const { c } = await mount(p, 'Steam Age');
    // Each group has a goal tab of its own.
    await tab(c, 'While players are in it');
    const summaries = () => Array.from(c.querySelectorAll('.editor summary')).map((s) => s.textContent);
    expect(summaries()).toContain('While a player is in this era');
    await tab(c, 'Starting a game here');
    expect(summaries()).toContain('What each player starts with');
  });
});

describe("the project’s own units and buildings in the reference pickers", () => {
  it('offers them in a building\'s prerequisites, free building and free units, never the building itself', async () => {
    const p = newProject('Mod', 'Me');
    const self = newBuilding('Zephyr Forge');
    p.components.push(self, newBuilding('Walrus Hall'), newUnit('Badger Rider'));
    const { c } = await mount(p, 'Zephyr Forge');
    await tab(c, 'Where and when');
    // Lists since format 8: the needed buildings by class (a building of this mod with a class of its own), the free units as rows.
    const requires = c.querySelector('[data-field="Building_ClassesNeededInCity"]')!;
    expect(await offered(requires, 'walrus')).toEqual(['Walrus Hall (this mod)']);
    expect(await offered(requires, 'zephyr')).toEqual([]);
    await tab(c, 'Empire and one-time effects');
    const grants = field(c, 'Free building in every city')!;
    expect(await offered(grants, 'walrus')).toEqual(['Walrus Hall (this mod)']);
    await click(c.querySelector<HTMLElement>('[data-field="Building_FreeUnits"] button[aria-label^="Add a unit"]')!);
    const freeUnits = c.querySelector('[data-field="Building_FreeUnits#0"]')!;
    expect(await offered(freeUnits, 'badger')).toEqual(['Badger Rider (this mod)']);
  });

  it("offers them in an improvement's builders and a civilization's free unit and building", async () => {
    const p = newProject('Mod', 'Me');
    p.components.push(newImprovement('Duck Pond'), newCivilization('Avalon'), newBuilding('Walrus Hall'), newUnit('Badger Rider'));
    const first = await mount(p, 'Duck Pond');
    await tab(first.c, 'How it is built');
    const builders = first.c.querySelector('[data-field="ext.builderUnits"]')!;
    expect(await offered(builders, 'badger')).toEqual(['Badger Rider (this mod)']);

    const row = Array.from(first.c.querySelectorAll('.fc-side button')).find((b) => b.textContent?.includes('Avalon'))!;
    await click(row);
    await tab(first.c, 'Unique ability');
    // Both sit in goal folds that mount their body when opened.
    for (const summary of ['Free units', 'Wonders, buildings, policies and religion']) {
      const d = Array.from(first.c.querySelectorAll('.editor details')).find((x) => x.querySelector('summary')?.textContent?.startsWith(summary)) as HTMLDetailsElement;
      await act(async () => {
        d.open = true;
        d.dispatchEvent(new Event('toggle'));
      });
    }
    const freeUnit = field(first.c, 'Free unit')!;
    expect(await offered(freeUnit, 'badger')).toEqual(['Badger Rider (this mod)']);
    const freeBuilding = first.c.querySelector('[data-field="FreeBuilding"]')!;
    expect(await offered(freeBuilding, 'walrus')).toEqual(['Walrus Hall (this mod)']);
  });
});
