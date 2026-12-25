// @vitest-environment jsdom
/**
 * Boxes of a new item's own row, and columns that hold a class.
 *
 * - Every own box of every new-item kind, set, never adds "More settings" or its "no box" notice (the one list,
 *   ownBoxColumns, is what each editor and the settings index read).
 * - A class column (a building's free building, an ability's free unit) keeps this mod's item by the class it has
 *   while everyone's; while it is unique the game gets its base's kind, in generation, validation, ItemView and the
 *   box's words alike, and making it everyone's again follows it back. A building's own kind is never offered.
 */
import { describe, expect, it, vi } from 'vitest';
import { act } from 'react';
import { newBuilding, newCivilization, newEra, newImprovement, newProject, newResource, newTechnology, newUnit, newWonder } from '../src/core/factory';
import { columnWords, ownBoxColumns } from '../src/core/schema/tableFields';
import type { ModComponent, ModProject } from '../src/core/types';
import { generateMod } from '../src/core/generate';
import { validateProject } from '../src/core/validate';
import { itemView, viewContext } from '../src/core/itemView';
import { buttonByText, click, mountApp, typeInto, unmountAll } from './support/renderer';
import { afterEach } from 'vitest';
import { isNew } from '../src/core/types';

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
afterEach(async () => unmountAll());

const editorTabs = (c: HTMLElement) => Array.from(c.querySelectorAll<HTMLElement>('.editor [role=tab]'));
const tabNames = (c: HTMLElement) => editorTabs(c).map((t) => (t.textContent ?? '').replace(/ ?\d+ (?:(?:warning|error|problem)s?|to do)$/, ''));
const tab = async (c: HTMLElement, name: string) => click(editorTabs(c).find((t) => t.textContent?.startsWith(name))!);
const field = (c: ParentNode, key: string) => c.querySelector<HTMLElement>(`.editor [data-field="${key}"]`);
const NO_BOX = 'have no box in this editor';

async function mount(components: ModComponent[], open: string) {
  const project = newProject('Review', 'T');
  project.components.push(...components);
  const saveProject = vi.fn<(dir: string, p: ModProject) => Promise<void>>(() => Promise.resolve());
  const c = await mountApp(project, { saveProject });
  await click(buttonByText(c.querySelector('.fc-side')!, new RegExp(`^${open}`))!);
  return { c, saveProject };
}
async function saved(saveProject: ReturnType<typeof vi.fn>, id: string): Promise<ModComponent> {
  await act(async () => {
    window.dispatchEvent(new KeyboardEvent('keydown', { key: 's', ctrlKey: true, bubbles: true }));
    await new Promise((r) => setTimeout(r, 20));
  });
  const p = saveProject.mock.calls.at(-1)![1] as ModProject;
  return p.components.find((x) => x.id === id)!;
}

/** Its errors, but a new civilization's empty list of city names (not what these tests are about). */
const errorsOf = (p: ModProject) => validateProject(p).filter((i) => i.severity === 'error' && i.field !== 'Civilization_CityNames');

/** A value its box takes: a number, Yes, the first choice, else a technology. */
function sample(table: string, column: string): string | number {
  const w = columnWords(table, column);
  if (w?.box === 'number') {
    const min = (w.spec as { min?: number }).min;
    return typeof min === 'number' && min > 1 ? min : 1;
  }
  if (w?.box === 'flag') return 1;
  const options = (w?.spec as { choices?: { options?: { value: string }[] } } | undefined)?.choices?.options;
  return options?.[0]?.value ?? 'TECH_POTTERY';
}

/** Each new-item kind with its own row's table and a fresh item of it. */
const KINDS: { what: string; table: string; make: () => ModComponent }[] = [
  { what: 'unit', table: 'Units', make: () => newUnit('Own Unit') },
  { what: 'building', table: 'Buildings', make: () => newBuilding('Own Building') },
  { what: 'wonder', table: 'Buildings', make: () => newWonder('Own Wonder') },
  { what: 'resource', table: 'Resources', make: () => newResource('Own Resource') },
  { what: 'era', table: 'Eras', make: () => newEra('Own Era') },
  { what: 'improvement', table: 'Improvements', make: () => newImprovement('Own Improvement') },
  { what: 'technology', table: 'Technologies', make: () => newTechnology('Own Technology') },
];

describe('every own box, set, stays an own box (no "More settings" leftovers)', () => {
  it('the one list names a building’s own box columns', () => {
    expect(ownBoxColumns('Buildings')).toEqual(
      expect.arrayContaining(['Cost', 'GoldMaintenance', 'PrereqTech', 'SpecialistType', 'SpecialistCount', 'GreatWorkSlotType', 'GreatWorkCount', 'EnhancedYieldTech', 'FreeBuilding', 'Water', 'River', 'FreshWater', 'NearbyMountainRequired'])
    );
  });

  for (const k of KINDS) {
    it(`a ${k.what}: each own box set adds no tab and no “no box” notice, and each has its box`, async () => {
      const blank = k.make();
      const { c: before } = await mount([blank], blank.name);
      const tabsBefore = tabNames(before);
      await unmountAll();
      const item = k.make();
      const columns = ownBoxColumns(k.table);
      expect(columns.length).toBeGreaterThan(0);
      item.columns = { ...item.columns, ...Object.fromEntries(columns.map((col) => [col, sample(k.table, col)])) };
      const { c } = await mount([item], item.name);
      expect(tabNames(c)).toEqual(tabsBefore);
      const unboxed = new Set(columns);
      for (const name of tabNames(c)) {
        await tab(c, name);
        expect(c.querySelector('.editor')!.textContent, `${k.what}: ${name}`).not.toContain(NO_BOX);
        for (const col of [...unboxed]) if (field(c, col)) unboxed.delete(col);
      }
      // A column with a control over several (an improvement's whose land) is found by the control's key.
      expect([...unboxed].filter((col) => !(['OutsideBorders', 'InAdjacentFriendly', 'OnlyCityStateTerritory', 'IgnoreOwnership'].includes(col) && field(c, 'whoseLand')))).toEqual([]);
    });
  }

  it('a civilization: its ability’s own boxes and its leader’s, set, are never "settings with no box"', async () => {
    const civ = newCivilization('Atlantis');
    civ.ext.ability.columns = { FreeBuilding: 'BUILDING_GRANARY', FreeUnit: 'UNITCLASS_WORKER', FreeUnitPrereqTech: 'TECH_POTTERY' };
    civ.ext.leader.columns = { Boldness: 9 };
    const { c } = await mount([civ], 'Atlantis');
    for (const name of tabNames(c)) {
      await tab(c, name);
      for (const d of Array.from(c.querySelectorAll<HTMLDetailsElement>('.editor details'))) d.open = true;
      await act(async () => new Promise((r) => setTimeout(r, 0)));
      const text = c.querySelector('.editor')!.textContent ?? '';
      expect(text, name).not.toContain('have no box above');
      expect(text, name).not.toContain('Other settings');
    }
  });

  it('a new building given a cost and a specialist shows no "More settings"', async () => {
    const b = newBuilding('Gate');
    b.columns = { Cost: -5, SpecialistType: 'SPECIALIST_MERCHANT' };
    const { c } = await mount([b], 'Gate');
    expect(tabNames(c)).not.toContain('More settings');
  });
});

describe('a class column keeps this mod’s item, and gives its base’s kind while it is unique', () => {
  function walrus(unique: boolean) {
    const civ = newCivilization('Atlantis');
    const hall = newBuilding('Walrus Hall');
    hall.row = { ...hall.row, new: 'BUILDING_LIBRARY' };
    if (unique) hall.ext.availability = { mode: 'unique', civilizationComponentId: civ.id };
    const gate = newBuilding('Gate');
    gate.columns = { FreeBuilding: 'BUILDINGCLASS_WALRUS_HALL' };
    const project = newProject('M', 'T');
    project.components.push(civ, hall, gate);
    return { project, civ, hall, gate };
  }
  const sqlOf = (p: ModProject, name: string) => String(generateMod(p).files.find((f) => f.path.includes(name) && f.path.endsWith('.sql'))?.content ?? '');

  it('while it is everyone’s: the item’s own class', () => {
    const { project, gate } = walrus(false);
    expect(itemView(gate, viewContext(project, '')).get('FreeBuilding')).toBe('BUILDINGCLASS_WALRUS_HALL');
    expect(errorsOf(project)).toEqual([]);
  });

  it('while it is unique: stored as is, written as the Library’s kind, valid, worded', () => {
    const { project, gate } = walrus(true);
    expect(gate.columns.FreeBuilding).toBe('BUILDINGCLASS_WALRUS_HALL');
    expect(itemView(gate, viewContext(project, '')).get('FreeBuilding')).toBe('BUILDINGCLASS_LIBRARY');
    expect(errorsOf(project)).toEqual([]);
    const sql = sqlOf(project, 'Gate');
    expect(sql).toContain("'BUILDINGCLASS_LIBRARY'");
    expect(sql).not.toContain('BUILDINGCLASS_WALRUS_HALL');
    const words = generateMod(project).explain.map((e) => e.details.join(' ')).join(' ');
    expect(words).toContain('Walrus Hall is unique to Atlantis now');
  });

  it('made everyone’s again, it follows the item back', () => {
    const { project, hall, gate } = walrus(true);
    hall.ext.availability = { mode: 'everyone' };
    expect(itemView(gate, viewContext(project, '')).get('FreeBuilding')).toBe('BUILDINGCLASS_WALRUS_HALL');
  });

  it('an ability’s free unit naming this mod’s unique unit gives the base’s kind, and stays valid', () => {
    const civ = newCivilization('Atlantis');
    const u = newUnit('Sky Raider');
    u.ext.availability = { mode: 'unique', civilizationComponentId: civ.id };
    civ.ext.ability.columns = { FreeUnit: 'UNITCLASS_SKY_RAIDER', FreeUnitPrereqTech: 'TECH_POTTERY' };
    const project = newProject('M', 'T');
    project.components.push(civ, u);
    expect(errorsOf(project)).toEqual([]);
    const sql = generateMod(project).files.map((f) => String(f.content)).join('\n');
    expect(sql).toContain(`FreeUnit = '${String(u.row.new).replace('UNIT_', 'UNITCLASS_')}'`);
    expect(sql).not.toContain("FreeUnit = 'UNITCLASS_SKY_RAIDER'");
  });

  it('the box names the item and its hint says what the game gives; the picker offers unique items, never the building itself', async () => {
    const { civ, hall, gate } = walrus(true);
    const { c } = await mount([civ, hall, gate], 'Gate');
    await tab(c, 'Empire and one-time effects');
    const box = field(c, 'FreeBuilding')!;
    expect(box.querySelector<HTMLInputElement>('input')!.value).toBe('Walrus Hall (this mod)');
    expect(box.textContent).toContain('Walrus Hall is unique to Atlantis now');
    const input = box.querySelector<HTMLInputElement>('.fc-combobox input')!;
    await typeInto(input, 'gate');
    expect(Array.from(box.querySelectorAll('.fc-picker-list .rj-item')).map((o) => o.textContent)).not.toContain('Gate (this mod)');
    await typeInto(input, 'walrus');
    expect(Array.from(box.querySelectorAll('.fc-picker-list .rj-item')).map((o) => o.textContent)).toContain('Walrus Hall (this mod)');
  });

  it('a unique building is never offered its base’s kind (it would grant itself)', async () => {
    const civ = newCivilization('Atlantis');
    const b = newBuilding('Walrus Hall');
    b.row = { ...b.row, new: 'BUILDING_LIBRARY' };
    b.ext.availability = { mode: 'unique', civilizationComponentId: civ.id };
    const { c } = await mount([civ, b], 'Walrus Hall');
    await tab(c, 'Empire and one-time effects');
    const box = field(c, 'FreeBuilding')!;
    await typeInto(box.querySelector<HTMLInputElement>('.fc-combobox input')!, 'library');
    expect(Array.from(box.querySelectorAll('.fc-picker-list .rj-item')).map((o) => o.textContent)).not.toContain('Library');
  });

  it('the ability’s free-unit box names this mod’s unique unit and says what the game gives', async () => {
    const civ = newCivilization('Atlantis');
    const u = newUnit('Sky Raider');
    u.ext.availability = { mode: 'unique', civilizationComponentId: civ.id };
    civ.ext.ability.columns = { FreeUnit: 'UNITCLASS_SKY_RAIDER', FreeUnitPrereqTech: 'TECH_POTTERY' };
    const { c } = await mount([civ, u], 'Atlantis');
    await tab(c, 'Unique ability');
    const box = field(c, 'FreeUnit')!;
    expect(box.querySelector<HTMLInputElement>('input')!.value).toBe('Sky Raider (this mod)');
    expect(box.textContent).toContain('Sky Raider is unique to Atlantis now');
  });

  it('a building picked from the picker, then made unique, still exports', async () => {
    const civ = newCivilization('Atlantis');
    const hall = newBuilding('Walrus Hall');
    const g = newBuilding('Gate');
    const { c, saveProject } = await mount([civ, hall, g], 'Gate');
    await tab(c, 'Empire and one-time effects');
    const box = field(c, 'FreeBuilding')!;
    const input = box.querySelector<HTMLInputElement>('.fc-combobox input')!;
    await typeInto(input, 'walrus');
    const opt = Array.from(box.querySelectorAll('[role=option]')).find((o) => /Walrus/.test(o.textContent ?? ''))!;
    await act(async () => {
      opt.dispatchEvent(new MouseEvent('click', { bubbles: true, cancelable: true }));
    });
    const gate = await saved(saveProject, g.id);
    expect(gate.columns.FreeBuilding).toBe('BUILDINGCLASS_WALRUS_HALL');
    const project = saveProject.mock.calls.at(-1)![1] as ModProject;
    const h = project.components.find((x) => x.id === hall.id)!;
    if (isNew(h, 'building')) h.ext.availability = { mode: 'unique', civilizationComponentId: civ.id };
    expect(errorsOf(project)).toEqual([]);
  });
});
