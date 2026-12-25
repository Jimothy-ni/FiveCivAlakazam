// @vitest-environment jsdom
/**
 * The list field's presentations (ChildTableSpec `present`): a
 * change's lists of add-ons keep simple controls
 * and edit the list itself, so a change can remove the
 * game's own rows of them (a game unit's own free promotion). What each
 * control writes is core (core/schema/childTables/present.ts), checked first.
 */
import { afterEach, describe, expect, it } from 'vitest';
import { act } from 'react';
import { newBuilding, newImprovement, newResource, newTechnology, newTweak, newUnit } from '../src/core/factory';
import { validateProject } from '../src/core/validate';
import { DLC_PACKAGES } from '../src/core/schema/packages';
import { referencesTo } from '../src/core/referenceList';
import { componentTypeName } from '../src/core/ids';
import { generateMod } from '../src/core/generate';
import { childTableSpec } from '../src/core/schema/childTables';
import { editFromGrid, editFromWeights, editPicking, editWithAdded, gridRemoved, gridValues, pickedEnds, weightKept, weightRemoved, weightValues } from '../src/core/schema/childTables/present';
import type { ModComponent, ModProject, TweakComponent } from '../src/core/types';
import { field, mountOn, pickOption, savedComponent, tab } from './support/clonedEditor';
import { editRemovingRow, editUndoingRemove } from '../src/renderer/src/editors/shared/ListField';
import { loadProject } from '../src/core/migrate';
import { newProject } from '../src/core/factory';
import { click, typeInto, unmountAll } from './support/renderer';

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
afterEach(() => unmountAll());

const change = (name: string, target: TweakComponent['area'], targetType: string): TweakComponent => ({ ...newTweak(name), area: target, row: { existing: targetType } });
const spec = (table: string) => childTableSpec(table)!;

describe('what a presentation reads and writes (core)', () => {
  it('a yield grid: a number adds, 0 removes, blank neither; read back the same', () => {
    const s = spec('Building_YieldChanges');
    const edit = editFromGrid(s, undefined, { YIELD_GOLD: 3, YIELD_SCIENCE: 0, YIELD_FOOD: undefined });
    expect(edit).toEqual({ added: [{ YieldType: 'YIELD_GOLD', Yield: 3 }], removed: [{ YieldType: 'YIELD_SCIENCE' }] });
    // A removed yield's box is blank ("Removed"), as on a new item; it stays removed until a number is typed.
    expect(gridValues(s, edit)).toEqual({ YIELD_GOLD: 3 });
    expect(gridRemoved(edit)).toEqual(['YIELD_SCIENCE']);
    expect(editFromGrid(s, edit, {})).toEqual({ removed: [{ YieldType: 'YIELD_SCIENCE' }] });
    expect(editFromGrid(s, edit, { YIELD_SCIENCE: 2 })).toEqual({ added: [{ YieldType: 'YIELD_SCIENCE', Yield: 2 }] });
  });

  it('a pick list: dropping a kept name removes it, picking it again takes the removal back, other names are added', () => {
    const s = spec('Unit_FreePromotions');
    const kept = [{ PromotionType: 'PROMOTION_WOODSMAN' }];
    const dropped = editPicking(s, undefined, kept, 'PROMOTION_WOODSMAN', false);
    expect(dropped).toEqual({ removed: [{ PromotionType: 'PROMOTION_WOODSMAN' }] });
    expect(pickedEnds(s, dropped, kept)).toEqual([]);
    const both = editPicking(s, dropped, kept, 'PROMOTION_DRILL_1', true);
    expect(pickedEnds(s, both, kept)).toEqual(['PROMOTION_DRILL_1']);
    expect(editPicking(s, both, kept, 'PROMOTION_WOODSMAN', true)).toEqual({ added: [{ PromotionType: 'PROMOTION_DRILL_1' }] });
    expect(editWithAdded(s, both, kept, [])).toEqual({ removed: [{ PromotionType: 'PROMOTION_WOODSMAN' }] });
  });

  it('flavours: each weight typed is a row (0 included), a blank box keeps, a removed goal comes back when a weight is typed', () => {
    const s = spec('Unit_Flavors');
    const kept = [{ FlavorType: 'FLAVOR_OFFENSE', Flavor: 8 }];
    expect(weightKept(s, kept)).toEqual({ FLAVOR_OFFENSE: 8 });
    const edit = editFromWeights(s, { removed: [{ FlavorType: 'FLAVOR_DEFENSE' }] }, { FLAVOR_OFFENSE: 0, FLAVOR_RANGED: 9 });
    expect(edit).toEqual({ added: [{ FlavorType: 'FLAVOR_OFFENSE', Flavor: 0 }, { FlavorType: 'FLAVOR_RANGED', Flavor: 9 }], removed: [{ FlavorType: 'FLAVOR_DEFENSE' }] });
    expect(weightValues(s, edit)).toEqual({ FLAVOR_OFFENSE: 0, FLAVOR_RANGED: 9 });
    expect(weightRemoved(s, edit)).toEqual(['FLAVOR_DEFENSE']);
    expect(editFromWeights(s, edit, { FLAVOR_DEFENSE: 4 })).toEqual({ added: [{ FlavorType: 'FLAVOR_DEFENSE', Flavor: 4 }] });
  });
});

describe('a new item\'s lists, drawn as the controls beginners know (lists since format 8)', () => {
  it('a new unit\'s AI wishes: a box per goal it keeps ("Keep (N)"), a weight typed is written, "Add a goal" adds one', async () => {
    const u = { ...newUnit('Raider'), row: { new: 'UNIT_WARRIOR' } };
    const { c, saveProject } = await mountOn([u], 'Raider');
    await tab(c, 'Type and role');
    const box = field(c, 'Unit_Flavors')!;
    const offence = box.querySelector<HTMLInputElement>('input[aria-label^="Offense, in "], input[aria-label^="Offence, in "]')!;
    expect(offence.placeholder).toMatch(/^Keep \(\d+\)$/);
    await typeInto(offence, '12');
    const saved = await savedComponent(saveProject, 'Raider');
    expect(saved.lists?.Unit_Flavors?.added).toEqual([{ FlavorType: 'FLAVOR_OFFENSE', Flavor: 12 }]);
    // Every box names its list, so no two controls of the tab share a name.
    const names = Array.from(box.querySelectorAll('input, select')).map((e) => e.getAttribute('aria-label'));
    expect(names.every((n) => n && / in /.test(n))).toBe(true);
  });

  const gridLabels = (box: Element) => Array.from(box.querySelectorAll('input[type=number]')).map((i) => i.getAttribute('aria-label')!.split(',')[0]);

  it('a yield the game ignores has no box', async () => {
    const { c } = await mountOn([newUnit('Raider')], 'Raider');
    await tab(c, 'Abilities');
    expect(gridLabels(field(c, 'Unit_YieldFromKills')!)).toEqual(['Gold', 'Science', 'Culture', 'Faith']);
  });

  it('a number the project holds for a yield the game ignores can be seen and cleared', async () => {
    const old = { ...newUnit('Raider'), lists: { Unit_YieldFromKills: { added: [{ YieldType: 'YIELD_FOOD', Yield: 50 }] } } };
    const { c, saveProject } = await mountOn([old], 'Raider');
    await tab(c, 'Abilities');
    const box = field(c, 'Unit_YieldFromKills')!;
    // Said in a line with Remove: a box would invite another number.
    expect(gridLabels(box)).toEqual(['Gold', 'Science', 'Culture', 'Faith']);
    const line = box.querySelector('[data-field="Unit_YieldFromKills.YIELD_FOOD"]')!;
    expect(line.textContent).toMatch(/Food \(not offered here\)/);
    await click(line.querySelector('button')!);
    expect((await savedComponent(saveProject, 'Raider')).lists?.Unit_YieldFromKills?.added ?? []).toEqual([]);
  });

  it('a new technology\'s Requires: a tick per technology (never itself), with a search; ticks are what it needs', async () => {
    const t = newTechnology('Sky Lore');
    const { c, saveProject } = await mountOn([t], 'Sky Lore');
    const box = field(c, 'Technology_PrereqTechs')!;
    const ticked = Array.from(box.querySelectorAll<HTMLInputElement>('input[type=checkbox]')).filter((i) => i.checked);
    expect(ticked).toHaveLength(1);
    expect(Array.from(box.querySelectorAll('input[type=checkbox]')).some((i) => /^Sky Lore/.test(i.getAttribute('aria-label') ?? ''))).toBe(false);
    const pottery = box.querySelector<HTMLInputElement>('input[type=checkbox][aria-label^="Pottery, in "]')!;
    await click(pottery);
    await click(ticked[0]!);
    const saved = await savedComponent(saveProject, 'Sky Lore');
    expect(saved.lists?.Technology_PrereqTechs).toEqual({ added: [{ PrereqTech: 'TECH_POTTERY' }] });
    // The search narrows the ticks.
    await typeInto(box.querySelector<HTMLInputElement>('input[type=search]')!, 'potter');
    expect(Array.from(box.querySelectorAll('input[type=checkbox]')).map((i) => i.getAttribute('aria-label'))).toEqual(['Pottery, in Requires']);
  });

  it('a new improvement\'s terrains as a pick list and its yields as a grid that keeps none of the Farm’s', async () => {
    const i = newImprovement('Terrace');
    const { c, saveProject } = await mountOn([i], 'Terrace');
    const terrains = field(c, 'Improvement_ValidTerrains')!;
    expect(Array.from(terrains.querySelectorAll('button')).map((b) => b.getAttribute('aria-label'))).toContain('Remove Grassland from Can be built on');
    await tab(c, 'What it gives');
    const yields = field(c, 'Improvement_Yields')!;
    expect(yields.querySelector<HTMLInputElement>('input[aria-label^="Food, in "]')!.placeholder).toBe('None yet');
    await typeInto(yields.querySelector<HTMLInputElement>('input[aria-label^="Gold, in "]')!, '2');
    const saved = await savedComponent(saveProject, 'Terrace');
    expect(saved.lists?.Improvement_Yields).toEqual({ added: [{ YieldType: 'YIELD_GOLD', Yield: 2 }] });
    expect(saved.lists?.Improvement_ValidTerrains?.added).toHaveLength(3);
  });

  it('a new resource\'s tile yields as a grid: Keep (N) from the resource it is based on', async () => {
    const r = newResource('Amber');
    const { c } = await mountOn([r], 'Amber');
    await tab(c, 'What it gives');
    const box = field(c, 'Resource_YieldChanges')!;
    // Wheat: +1 Food.
    expect(box.querySelector<HTMLInputElement>('input[aria-label^="Food, in "]')!.placeholder).toBe('Keep (1)');
  });
});

describe('a change to a game building names this mod’s own (closed in format 7)', () => {
  it('gives a unit of this mod for free and needs a building of this mod, with no problem', () => {
    const kite = { ...newUnit('Kite Rider'), row: { new: 'UNIT_SCOUT' } };
    const hall = { ...newBuilding('Hall'), row: { new: 'BUILDING_MONUMENT' } };
    const t = {
      ...change('Granary change', 'building', 'BUILDING_GRANARY'),
      lists: {
        Building_FreeUnits: { added: [{ UnitType: componentTypeName('unit', kite, ''), NumUnits: 1 }] },
        Building_ClassesNeededInCity: { added: [{ BuildingClassType: componentTypeName('buildingClass', hall, '') }] },
      },
    };
    const issues = validateProject({ ...newProject('M', 'A'), components: [kite, hall, t] }).filter((i) => i.componentId === t.id);
    expect(issues).toEqual([]);
  });
});

// Such a row makes the mod require its pack (Automatic); it warns when the pack is chosen as
// not required, so these turn every pack off.
describe('a game unit, building or class of a DLC in a list warns, on a change and a new item alike (shared check)', () => {
  const allOff = Object.fromEntries(DLC_PACKAGES.map((x) => [x.id, 'dontRequire' as const]));
  const warned = (c: ModComponent, others: ModComponent[] = []) =>
    validateProject({ ...newProject('M', 'A'), properties: { ...newProject('M', 'A').properties, packages: allOff }, components: [...others, c] })
      .filter((i) => i.componentId === c.id && /comes with/.test(i.message))
      .map((i) => i.message);
  it('the Mausoleum’s class needed in a game building’s city, and a Khan given free', () => {
    const t = {
      ...change('Granary change', 'building', 'BUILDING_GRANARY'),
      lists: {
        Building_ClassesNeededInCity: { added: [{ BuildingClassType: 'BUILDINGCLASS_MAUSOLEUM_HALICARNASSUS' }] },
        Building_FreeUnits: { added: [{ UnitType: 'UNIT_MONGOLIAN_KHAN', NumUnits: 1 }] },
      },
    };
    const w = warned(t);
    expect(w.some((m) => /Mausoleum of Halicarnassus comes with Wonders of the Ancient World, which you chose not to require/.test(m))).toBe(true);
    expect(w.some((m) => /Khan comes with Mongolia/.test(m))).toBe(true);
  });
  it('the same list on a new building warns too; a class of the base game does not', () => {
    const b = { ...newBuilding('Hall'), row: { new: 'BUILDING_MONUMENT' }, lists: { Building_ClassesNeededInCity: { added: [{ BuildingClassType: 'BUILDINGCLASS_MAUSOLEUM_HALICARNASSUS' }] } } };
    expect(warned(b).length).toBe(1);
    const plain = { ...change('Granary change', 'building', 'BUILDING_GRANARY'), lists: { Building_ClassesNeededInCity: { added: [{ BuildingClassType: 'BUILDINGCLASS_MARKET' }] } } };
    expect(warned(plain)).toEqual([]);
  });
});

describe('the Delete dialog does not count a row kept only for Undo (`replaced`)', () => {
  it('a unit of this mod named only in `replaced` is not a use; named in `added` it is', () => {
    const kite = { ...newUnit('Kite Rider'), row: { new: 'UNIT_SCOUT' } };
    const type = componentTypeName('unit', kite, '');
    const held = { ...change('Granary change', 'building', 'BUILDING_GRANARY'), lists: { Building_FreeUnits: { removed: [{ UnitType: type }], replaced: [{ UnitType: type, NumUnits: 2 }] } } };
    expect(referencesTo({ ...newProject('M', 'A'), components: [kite, held] }, kite).map((r) => r.where)).toEqual(['Free units when finished']);
    const only = { ...held, lists: { Building_FreeUnits: { replaced: [{ UnitType: type, NumUnits: 2 }] } } };
    expect(referencesTo({ ...newProject('M', 'A'), components: [kite, only] }, kite)).toEqual([]);
    const used = { ...held, lists: { Building_FreeUnits: { added: [{ UnitType: type, NumUnits: 2 }] } } };
    expect(referencesTo({ ...newProject('M', 'A'), components: [kite, used] }, kite)).toHaveLength(1);
  });
});

describe('Undo after Remove puts back the item’s changed row, after a save and a load too', () => {
  it('Remove keeps the changed row in the edit (`replaced`), Undo after loading the saved file puts it back', () => {
    const s = spec('Resource_YieldChanges');
    const t = { ...change('Wheat change', 'resource', 'RESOURCE_WHEAT'), lists: { Resource_YieldChanges: { added: [{ YieldType: 'YIELD_FOOD', Yield: 4 }] } } };
    const removed = { ...t, lists: { Resource_YieldChanges: editRemovingRow(t, s, { YieldType: 'YIELD_FOOD', Yield: 1 }) } };
    expect(removed.lists.Resource_YieldChanges).toEqual({ removed: [{ YieldType: 'YIELD_FOOD' }], replaced: [{ YieldType: 'YIELD_FOOD', Yield: 4 }] });
    const p = { ...newProject('M', 'A'), components: [removed] };
    const loaded = loadProject(JSON.parse(JSON.stringify(p))).components[0]!;
    expect(editUndoingRemove(loaded, s, { YieldType: 'YIELD_FOOD', Yield: 1 })).toEqual({ added: [{ YieldType: 'YIELD_FOOD', Yield: 4 }] });
    // Never written to the mod: the same files as the edit without it.
    const plain = { ...removed, lists: { Resource_YieldChanges: { removed: [{ YieldType: 'YIELD_FOOD' }] } } };
    const files = (c: TweakComponent) => generateMod({ ...newProject('M', 'A'), components: [c] }).files.map((f) => f.content);
    expect(files(removed as TweakComponent)).toEqual(files(plain as TweakComponent));
  });
});

describe('a change’s lists, drawn as the controls beginners know', () => {
  it('the Jaguar’s own Woodsman is removed (Remove on the kept line) and Drill I ticked: saved, and written', async () => {
    const { c, saveProject } = await mountOn([change('Jaguar change', 'unit', 'UNIT_AZTEC_JAGUAR')], 'Jaguar change');
    await tab(c, 'Abilities');
    const box = field(c, 'Unit_FreePromotions')!;
    // The game's own promotion is one tick, above the catalogue and not in it.
    const woodsman = box.querySelectorAll<HTMLInputElement>('input[type=checkbox][aria-label^="Woodsman"]');
    expect(woodsman).toHaveLength(1);
    expect(woodsman[0]!.getAttribute('aria-label')).toMatch(/^Woodsman \(it has it\), in /);
    expect(woodsman[0]!.checked).toBe(true);
    expect(box.querySelector('.fc-game-rows')).toBeNull();
    await click(woodsman[0]!);
    expect(box.querySelector<HTMLInputElement>('input[aria-label^="Woodsman"]')!.checked).toBe(false);
    const drill = box.querySelector<HTMLInputElement>('input[type=checkbox][aria-label^="Drill I (+rough terrain combat), in "]')!;
    await click(drill);
    const saved = await savedComponent<TweakComponent>(saveProject, 'Jaguar change');
    expect(saved.lists).toEqual({ Unit_FreePromotions: { added: [{ PromotionType: 'PROMOTION_DRILL_1' }], removed: [{ PromotionType: 'PROMOTION_WOODSMAN' }] } });
    const p = saveProject.mock.calls.at(-1)![1] as ModProject;
    const sql = generateMod(p).files.map((f) => f.content).join('\n');
    expect(sql).toContain("DELETE FROM Unit_FreePromotions WHERE UnitType = 'UNIT_AZTEC_JAGUAR' AND PromotionType = 'PROMOTION_WOODSMAN';");
  });

  it('the Monument’s yields as a box per yield: Keep (N) from the game, a number adds, 0 removes', async () => {
    const { c, saveProject } = await mountOn([change('Monument change', 'building', 'BUILDING_MONUMENT')], 'Monument change');
    await tab(c, 'What it gives');
    const box = field(c, 'Building_YieldChanges')!;
    const culture = box.querySelector<HTMLInputElement>('input[aria-label^="Culture, in "]')!;
    expect(culture.placeholder).toMatch(/2/);
    await typeInto(culture, '0');
    expect(box.textContent).toMatch(/Culture: 0 removes its culture/);
    // The box says "Removed", as a new building's does after Remove.
    expect(box.querySelector<HTMLInputElement>('input[aria-label^="Culture, in "]')!.placeholder).toBe('Removed');
    // A yield the Monument has none of: the note and validation both say there is nothing to remove.
    await typeInto(box.querySelector<HTMLInputElement>('input[aria-label^="Faith, in "]')!, '0');
    expect(box.textContent).toMatch(/Faith: it has no faith here, so there is nothing to remove/);
    await typeInto(box.querySelector<HTMLInputElement>('input[aria-label^="Gold, in "]')!, '1');
    const saved = await savedComponent<TweakComponent>(saveProject, 'Monument change');
    expect(saved.lists).toEqual({ Building_YieldChanges: { added: [{ YieldType: 'YIELD_GOLD', Yield: 1 }], removed: [{ YieldType: 'YIELD_CULTURE' }, { YieldType: 'YIELD_FAITH' }] } });
    const p = saveProject.mock.calls.at(-1)![1] as ModProject;
    expect(validateProject(p).some((i) => /no Faith here, so there is nothing to remove/.test(i.message))).toBe(true);
  });

  it('the Armory’s required buildings as a pick list: the Barracks kept with Remove, a Market added by its class', async () => {
    const { c, saveProject } = await mountOn([change('Armory change', 'building', 'BUILDING_ARMORY')], 'Armory change');
    await tab(c, 'Where and when');
    const box = field(c, 'Building_ClassesNeededInCity')!;
    expect(Array.from(box.querySelectorAll('.fc-game-rows li')).some((li) => /Barracks/.test(li.textContent ?? ''))).toBe(true);
    const adder = box.querySelector<HTMLInputElement>('.fc-combobox input')!;
    await pickOption(adder, 'Market');
    const saved = await savedComponent<TweakComponent>(saveProject, 'Armory change');
    expect(saved.lists).toEqual({ Building_ClassesNeededInCity: { added: [{ BuildingClassType: 'BUILDINGCLASS_MARKET' }] } });
  });

  it('a game building’s free units offer this mod’s units (format 7: the add-on offered the game’s only)', async () => {
    const kite = { ...newUnit('Kite Rider'), row: { new: 'UNIT_SCOUT' } };
    const { c } = await mountOn([kite, change('Shrine change', 'building', 'BUILDING_SHRINE')], 'Shrine change');
    await tab(c, 'Empire');
    const box = field(c, 'Building_FreeUnits')!;
    await click(box.querySelector<HTMLButtonElement>('button.rj-add')!);
    const input = box.querySelector<HTMLInputElement>('[data-field="Building_FreeUnits#0"] .fc-combobox input')!;
    await act(async () => { input.focus(); input.click(); });
    const options = Array.from(box.querySelectorAll('[role=option]')).map((o) => o.textContent);
    expect(options).toContain('Kite Rider (this mod)');
  });
});
