// @vitest-environment jsdom
import { act } from 'react';
import { describe, expect, it } from 'vitest';
import { newBelief, newBuilding, newCivilization, newImprovement, newPolicy, newProject, newPromotion, newResource, newTweak, newUnit } from '../src/core/factory';
import { generateMod } from '../src/core/generate';
import { loadProject } from '../src/core/migrate';
import { itemView, viewContext } from '../src/core/itemView';
import { componentTypeName } from '../src/core/ids';
import { allChildTableSpecs, childTableSpec } from '../src/core/schema/childTables';
import { validateProject } from '../src/core/validate';
import { planBulkRows, unitsByCombat } from '../src/renderer/src/editors/shared/bulkRows';
import { withChildEdit } from '../src/renderer/src/editors/shared/ChildRowsEditor';
import { mountOn, savedComponent, tab } from './support/clonedEditor';
import { chooseOption, click, mountApp, typeInto } from './support/renderer';

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
const resources = 'Building_ResourceYieldChanges';
const grants = 'Trait_FreePromotionUnitCombats';
const metals = ['GOLD', 'SILVER', 'COPPER'];
const yieldRows = (types: string[], amount = 2, yieldName = 'GOLD') => types.map((type) => ({
  row: { ResourceType: 'RESOURCE_' + type, YieldType: 'YIELD_' + yieldName, Yield: amount },
}));
const pairs = (types: string[], promotion = 'PROMOTION_AMPHIBIOUS') => types.map((type) => ({
  row: { UnitCombatType: 'UNITCOMBAT_' + type, PromotionType: promotion },
}));
const resourceSpec = childTableSpec(resources)!;
const grantSpec = childTableSpec(grants)!;

describe('Batch tools are data on the list specs', () => {
  it('the lists with a batch tool are named by their specs, each fitting its kind', () => {
    const tools = Object.fromEntries(allChildTableSpecs().filter((s) => s.bulk).map((s) => [s.table, s.bulk!.kind === 'amounts' ? `${s.bulk!.target} ${s.bulk!.amount}` : s.bulk!.kind]));
    expect(tools).toEqual({
      Building_ResourceYieldChanges: 'ResourceType Yield',
      Trait_ImprovementYieldChanges: 'ImprovementType Yield',
      Belief_ImprovementYieldChanges: 'ImprovementType Yield',
      Policy_ImprovementYieldChanges: 'ImprovementType Yield',
      Improvement_ResourceType_Yields: 'ImprovementType Yield',
      Policy_ImprovementCultureChanges: 'ImprovementType CultureChange',
      Trait_FreePromotionUnitCombats: 'byUnitCombat',
    });
    // A list without one is refused by the planner, as before.
    expect(() => planBulkRows(childTableSpec('Building_YieldChanges')!, [], undefined, [])).toThrow('Unsupported list');
  });
});

describe('Worked resources in one edit', () => {
  it('inherits two Mint bonuses, adds Copper once and preserves Iron science and flat production', () => {
    const b = newBuilding();
    b.row.new = 'BUILDING_MINT';
    const flat = { added: [{ YieldType: 'YIELD_PRODUCTION', Yield: 2 }] };
    const science = yieldRows(['IRON'], 1, 'SCIENCE')[0]!.row;
    b.lists = { Building_YieldChanges: flat, [resources]: { added: [science] } };
    const kept = itemView(b, viewContext(undefined, '')).keptRows(resources);
    for (let i = 0; i < 2; i++) {
      const plan = planBulkRows(resourceSpec, kept, b.lists?.[resources], yieldRows(metals));
      expect(plan.preview.map((p) => p.action)).toEqual(['Kept', 'Kept', i ? 'Unchanged' : 'Add']);
      b.lists = withChildEdit(b.lists, resources, plan.edit);
      expect(b.lists?.[resources]?.added).toEqual([science, yieldRows(['COPPER'])[0]!.row]);
      expect(b.lists?.Building_YieldChanges).toBe(flat);
      expect(itemView(b, viewContext(undefined, '')).rows(resources).filter((r) => r.YieldType === 'YIELD_GOLD')).toHaveLength(3);
    }
    expect(() => planBulkRows(resourceSpec, kept, undefined, [{ row: flat.added[0]! }])).toThrow();
    expect(() => planBulkRows(childTableSpec('Building_YieldChanges')!, [], undefined, yieldRows(metals))).toThrow();
  });

  it('uses the Mint as an earlier game change leaves it', () => {
    const project = newProject('Earlier changes', 'Author');
    const change = newTweak();
    change.area = 'building';
    change.row.existing = 'BUILDING_MINT';
    change.lists = { [resources]: { added: yieldRows(['GOLD', 'COPPER'], 3).map((r) => r.row) } };
    const b = newBuilding();
    b.row.new = 'BUILDING_MINT';
    project.components = [change, b];
    const kept = itemView(b, viewContext(project, '')).keptRows(resources);
    const plan = planBulkRows(resourceSpec, kept, undefined, yieldRows(metals));
    expect(plan.preview.map((p) => p.action)).toEqual(['Replace', 'Kept', 'Replace']);
    expect(plan.preview[0]?.before?.Yield).toBe(3);
  });

  it('sets livestock production, replaces a bonus and can return to inheritance after removal', () => {
    const livestock = yieldRows(['HORSE', 'SHEEP', 'COW'], 1, 'PRODUCTION');
    const kept = [livestock[0]!.row];
    const first = planBulkRows(resourceSpec, kept, { removed: [{ ResourceType: 'RESOURCE_HORSE', YieldType: 'YIELD_PRODUCTION' }] }, livestock);
    expect(first.edit).toEqual({ added: livestock.slice(1).map((t) => t.row) });
    const changed = planBulkRows(resourceSpec, kept, first.edit, yieldRows(['SHEEP'], 3, 'PRODUCTION'));
    expect(changed.preview[0]?.action).toBe('Replace');
    expect(changed.edit.added?.map((r) => r.Yield)).toEqual([1, 3]);
  });
});

describe('Starting promotion matrix', () => {
  it('keeps seven pairs after reapplication and removes one inherited grant without disturbing a second', () => {
    const seven = pairs(['ARCHER', 'MELEE', 'MOUNTED', 'RECON', 'GUN', 'SIEGE', 'ARMOR']);
    const first = planBulkRows(grantSpec, [], undefined, seven);
    expect(planBulkRows(grantSpec, [], first.edit, seven).edit.added).toEqual(seven.map((p) => p.row));
    const split = [...pairs(['MELEE', 'NAVALMELEE']), ...pairs(['ARCHER', 'NAVALRANGED', 'MELEE'], 'PROMOTION_DRILL_1')];
    const kept = [split[0]!.row];
    const next = planBulkRows(grantSpec, kept, undefined, split);
    const result = planBulkRows(grantSpec, kept, next.edit, [{ row: kept[0]!, remove: true }]);
    expect(result.edit).toEqual({ added: split.slice(1).map((p) => p.row), removed: kept });
    expect(planBulkRows(grantSpec, kept, result.edit, split).edit).toEqual(next.edit);
  });

  it('previews project units and catches a deleted promotion in the usual validator', () => {
    const project = newProject('Preview', 'Author');
    const civ = newCivilization();
    const unit = newUnit('River Watch');
    unit.columns.CombatClass = 'UNITCOMBAT_ARCHER';
    unit.ext.availability = { mode: 'unique', civilizationComponentId: civ.id };
    const promotion = newPromotion('River Crossing');
    project.components = [civ, unit, promotion];
    const units = unitsByCombat(itemView(civ, viewContext(project, '')));
    expect(units.get('UNITCOMBAT_ARCHER')).toContain('River Watch (this mod)');
    expect(units.get('UNITCOMBAT_MELEE')).toContain('Warrior');
    expect(units.get('UNITCOMBAT_MELEE')).not.toContain('Swordsman');
    const ref = componentTypeName('promotion', promotion, '');
    civ.lists = { ...civ.lists, [grants]: planBulkRows(grantSpec, [], undefined, pairs(['ARCHER'], ref)).edit };
    const errors = () => validateProject(project).filter((i) => i.field === grants && i.severity === 'error');
    expect(errors()).toEqual([]);
    const reloaded = loadProject(JSON.parse(JSON.stringify(project)));
    const sql = generateMod(reloaded).files.filter((file) => file.path.endsWith('.sql')).map((file) => file.content).join('\n');
    const inserts = sql.split('\n').filter((line) => line.includes('INSERT INTO Trait_FreePromotionUnitCombats'));
    expect(inserts).toHaveLength(1);
    expect(inserts[0]).toContain(`'UNITCOMBAT_ARCHER', '${ref}'`);
    project.components.pop();
    expect(errors().some((i) => i.message.includes(ref))).toBe(true);
  });
});

async function openFold(root: Element, name: string) {
  const fold = Array.from(root.querySelectorAll('details')).find((d) => d.querySelector('summary')?.textContent?.startsWith(name))!;
  expect(fold, name).toBeTruthy();
  await act(async () => { fold.open = true; fold.dispatchEvent(new Event('toggle')); });
  return fold;
}

it('shows the unit preview before applying and expands ordinary editable promotion rows', async () => {
  const project = newProject('Test', 'Author');
  project.components = [newCivilization('New Isles')];
  const root = await mountApp(project);
  await click(Array.from(root.querySelectorAll('.fc-side button')).find((b) => b.textContent?.includes('New Isles'))!);
  await click(Array.from(root.querySelectorAll('.editor [role=tab]')).find((t) => t.textContent?.startsWith('Unique ability'))!);
  const military = await openFold(root, 'Military');
  const grid = await openFold(military, 'Set starting promotions');
  await typeInto(grid.querySelector('.fc-combobox input')!, 'PROMOTION_AMPHIBIOUS');
  await click(grid.querySelector('.fc-picker-list .rj-item')!);
  await click(grid.querySelector('button[aria-label^="Select all categories"]')!);
  await click(grid.querySelector('input[aria-label^="Archers:"]')!);
  expect(grid.querySelector<HTMLInputElement>('input[aria-label^="Archers:"]')!.checked).toBe(false);
  expect(grid.textContent).toContain('Warrior');
  const row = () => military.querySelector(`[data-field="${grants}#0"]`);
  expect(row()).toBeNull();
  await click(grid.querySelector('button.rj-btn:not(.rj-secondary)')!);
  expect(row()).toBeTruthy();
  expect(grid.querySelector<HTMLInputElement>('input[aria-label^="Archers:"]')!.checked).toBe(false);
  expect(grid.querySelector<HTMLInputElement>('input[aria-label^="Melee:"]')!.checked).toBe(true);
});

it('previews a Mint batch without writes, clears the draft and applies only the extra metal', async () => {
  const project = newProject('Test', 'Author');
  const building = newBuilding('Coin House');
  building.row.new = 'BUILDING_MINT';
  project.components = [building];
  const root = await mountApp(project);
  await click(Array.from(root.querySelectorAll('.fc-side button')).find((b) => b.textContent?.includes('Coin House'))!);
  await click(Array.from(root.querySelectorAll('.editor [role=tab]')).find((t) => t.textContent?.startsWith('What it gives'))!);
  const tiles = await openFold(root, 'Yields from worked tiles');
  const batch = await openFold(tiles, 'Set a yield for several resources');
  await typeInto(batch.querySelector('input[type=number]')!, '2');
  const choose = async () => {
    for (const name of ['Gold', 'Silver', 'Copper']) {
      const label = Array.from(batch.querySelectorAll('label.rj-check')).find((l) => l.textContent === name)!;
      await click(label.querySelector('input')!);
    }
  };
  await choose();
  expect(batch.textContent).toContain('Gold: Kept 2 Gold');
  expect(batch.textContent).toContain('Copper: Add 2 Gold');
  const rows = () => tiles.querySelectorAll(`[data-field^="${resources}#"]`);
  await click(batch.querySelector('button.rj-secondary')!);
  expect(batch.querySelector('input:checked')).toBeNull();
  expect(rows()).toHaveLength(0);
  await choose();
  const apply = () => batch.querySelector<HTMLButtonElement>('button.rj-btn')!;
  expect(apply().textContent).toBe('Apply 1 change');
  await click(apply());
  expect(rows()).toHaveLength(1);
  expect(apply().disabled).toBe(true);
});

const improvements = 'Trait_ImprovementYieldChanges';
const improvementRows = (names: string[], yieldName: string, amount: number) => names.map((name) => ({
  row: { ImprovementType: 'IMPROVEMENT_' + name, YieldType: 'YIELD_' + yieldName, Yield: amount },
}));

describe('Worked improvements in one edit', () => {
  const common = ['ACADEMY', 'CUSTOMS_HOUSE', 'MANUFACTORY', 'CITADEL', 'LANDMARK', 'WELL', 'FARM', 'MINE',
    'TRADING_POST', 'LUMBERMILL', 'PASTURE', 'PLANTATION', 'CAMP', 'QUARRY', 'FORT', 'HOLY_SITE', 'FISHING_BOATS'];
  it.each([
    { names: common, yieldName: 'FOOD', amount: 1 },
    { names: common, yieldName: 'SCIENCE', amount: 1 },
    { names: [...common, 'OFFSHORE_PLATFORM'], yieldName: 'CULTURE', amount: 2 },
  ])('round-trips and emits one trait row per improvement for $yieldName', ({ names, yieldName, amount }) => {
    const project = newProject('Trial', 'Author');
    const civ = newCivilization();
    project.components = [civ];
    const spec = childTableSpec(improvements)!;
    const targets = improvementRows(names, yieldName, amount);
    let plan = planBulkRows(spec, [], undefined, targets);
    expect(planBulkRows(spec, [], plan.edit, targets).count).toBe(0);
    if (yieldName === 'SCIENCE') {
      plan = planBulkRows(spec, [], plan.edit, improvementRows(['ACADEMY'], yieldName, 4));
      expect(plan.preview[0]).toMatchObject({ action: 'Replace', before: { Yield: 1 } });
    }
    civ.lists = withChildEdit(undefined, improvements, plan.edit);
    const loaded = loadProject(JSON.parse(JSON.stringify(project)));
    expect(validateProject(loaded).filter((i) => i.field === improvements && i.severity === 'error')).toEqual([]);
    const xml = generateMod(loaded).files.find((file) => file.content.includes(`<${improvements}>`))!.content;
    const rows = new DOMParser().parseFromString(xml, 'application/xml').querySelectorAll(`${improvements} > Row`);
    expect(rows).toHaveLength(names.length);
    for (const name of names) {
      const row = Array.from(rows).find((r) => r.querySelector('ImprovementType')?.textContent === `IMPROVEMENT_${name}`);
      expect(row?.querySelector('YieldType')?.textContent).toBe('YIELD_' + yieldName);
      expect(row?.querySelector('Yield')?.textContent).toBe(String(yieldName === 'SCIENCE' && name === 'ACADEMY' ? 4 : amount));
    }
  });

  it.each([
    ['trait', 'TRAIT_RAZE_AND_HORSES', improvements, 'PASTURE', 'PRODUCTION', 1],
    ['policy', 'POLICY_FREE_THOUGHT', 'Policy_ImprovementYieldChanges', 'TRADING_POST', 'SCIENCE', 1],
    ['belief', 'BELIEF_STONE_CIRCLES', 'Belief_ImprovementYieldChanges', 'QUARRY', 'FAITH', 2],
    ['resource', 'RESOURCE_BANANA', 'Improvement_ResourceType_Yields', 'PLANTATION', 'PRODUCTION', -1],
  ] as const)('previews, replaces and restores a %s bonus without copying it', (area, type, table, name, yieldName, amount) => {
    const change = newTweak();
    change.area = area;
    change.row.existing = type;
    const spec = childTableSpec(table)!;
    const kept = itemView(change, viewContext(undefined, '')).keptRows(table);
    const original = improvementRows([name], yieldName, amount);
    const first = planBulkRows(spec, kept, undefined, original);
    expect(first.preview[0]?.action).toBe('Kept');
    const other = improvementRows([name], 'GOLD', 3);
    const next = planBulkRows(spec, kept, first.edit, [...other, ...improvementRows([name], yieldName, 4)]);
    expect(next.preview[1]).toMatchObject({ action: 'Replace', before: { Yield: amount } });
    const restored = planBulkRows(spec, kept, next.edit, original);
    expect(restored.preview[0]?.action).toBe('Put back');
    expect(restored.edit).toEqual({ added: [other[0]!.row] });
    expect(() => planBulkRows(spec, kept, undefined, improvementRows([name], yieldName, 0))).toThrow();
  });

  it.each([
    { make: newPolicy, base: 'POLICY_FREE_THOUGHT', fold: 'Yields from buildings and tiles', table: 'Policy_ImprovementYieldChanges', tile: 'Trading Post', yieldType: 'YIELD_SCIENCE', amount: 1 },
    { make: newBelief, base: 'BELIEF_STONE_CIRCLES', fold: 'Yields from the map', table: 'Belief_ImprovementYieldChanges', tile: 'Quarry', yieldType: 'YIELD_FAITH', amount: 2 },
    { make: newResource, base: 'RESOURCE_BANANA', fold: '', table: 'Improvement_ResourceType_Yields', tile: 'Plantation', yieldType: 'YIELD_PRODUCTION', amount: -1 },
    { make: newPolicy, base: 'POLICY_NEW_DEAL', fold: '', table: 'Policy_ImprovementCultureChanges', tile: 'Landmark', yieldType: '', amount: 4 },
  ])('saves only the extra row in $table', async ({ make, base, fold, table, tile, yieldType, amount }) => {
    const item = make('Test Copy');
    item.row.new = base;
    const { c, saveProject } = await mountOn([item], item.name);
    if (yieldType) await tab(c, 'What it gives');
    const section = fold ? await openFold(c, fold) : c;
    const batch = await openFold(section, yieldType ? 'Set a yield for several improvements' : 'Set culture for several improvements');
    if (yieldType) await chooseOption(batch.querySelector('select')!, yieldType);
    else expect(batch.querySelector('select')).toBeNull();
    await typeInto(batch.querySelector('input[type=number]')!, String(amount));
    for (const name of [tile, 'Farm']) {
      const label = Array.from(batch.querySelectorAll('label.rj-check')).find((l) => l.textContent === name)!;
      await click(label.querySelector('input')!);
    }
    expect(batch.textContent).toContain(`${tile}: Kept ${amount}`);
    await click(batch.querySelector('button.rj-btn')!);
    const saved = await savedComponent(saveProject, item.name);
    const row = yieldType ? { ImprovementType: 'IMPROVEMENT_FARM', YieldType: yieldType, Yield: amount }
      : { ImprovementType: 'IMPROVEMENT_FARM', CultureChange: amount };
    expect(saved.lists).toEqual({ [table]: { added: [row] } });
  });

  it('previews ordinary and project improvements in the ability editor and applies only once', async () => {
    const garden = newImprovement('Rock Garden');
    const { c, saveProject } = await mountOn([newCivilization('New Isles'), garden], 'New Isles');
    await tab(c, 'Unique ability');
    const yields = await openFold(c, 'Extra yields');
    const batch = await openFold(yields, 'Set a yield for several improvements');
    await chooseOption(batch.querySelector('select')!, 'YIELD_SCIENCE');
    for (const name of ['Academy', 'Rock Garden']) {
      const label = Array.from(batch.querySelectorAll('label.rj-check')).find((l) => l.textContent?.startsWith(name))!;
      await click(label.querySelector('input')!);
    }
    const rows = () => yields.querySelectorAll(`[data-field^="${improvements}#"]`);
    const apply = () => batch.querySelector<HTMLButtonElement>('button.rj-btn')!;
    expect(batch.textContent).toContain('Academy: Add 1 Science');
    expect(rows()).toHaveLength(0);
    expect(apply().textContent).toBe('Apply 2 changes');
    await click(apply());
    expect(rows()).toHaveLength(2);
    expect(apply().disabled).toBe(true);
    const project = newProject('Mixed', 'Author');
    project.components = [await savedComponent(saveProject, 'New Isles'), garden];
    const sql = generateMod(project).files.filter((f) => f.path.endsWith('.sql')).map((f) => f.content).join('\n');
    const inserts = sql.split('\n').filter((line) => line.includes('INSERT INTO Trait_ImprovementYieldChanges'));
    expect(inserts).toHaveLength(1);
    expect(inserts[0]).toContain("'IMPROVEMENT_ROCK_GARDEN', 'YIELD_SCIENCE', 1");
  });

  it('adds both New Deal bonuses without editing the improvement’s base or technology yields', () => {
    const project = newProject('Restaurant', 'Author');
    const restaurant = newImprovement('Restaurant');
    restaurant.lists = {
      ...restaurant.lists,
      Improvement_Yields: { added: [{ YieldType: 'YIELD_SCIENCE', Yield: 2 }, { YieldType: 'YIELD_FOOD', Yield: 6 }] },
      Improvement_TechYieldChanges: { added: [{ TechType: 'TECH_BIOLOGY', YieldType: 'YIELD_FOOD', Yield: 2 }] },
    };
    const policy = newTweak();
    policy.area = 'policy';
    policy.row.existing = 'POLICY_NEW_DEAL';
    project.components = [restaurant, policy];
    const table = 'Policy_ImprovementYieldChanges';
    const spec = childTableSpec(table)!;
    const kept = itemView(policy, viewContext(project, '')).keptRows(table);
    const science = planBulkRows(spec, kept, undefined, improvementRows(['RESTAURANT'], 'SCIENCE', 2));
    const food = planBulkRows(spec, kept, science.edit, improvementRows(['RESTAURANT'], 'FOOD', 6));
    policy.lists = withChildEdit(undefined, table, food.edit);
    const sql = generateMod(project).files.filter((f) => f.path.endsWith('.sql')).map((f) => f.content).join('\n');
    const inserts = sql.split('\n').filter((line) => line.includes('INSERT INTO') && line.includes("'IMPROVEMENT_RESTAURANT'"));
    expect(inserts.filter((line) => line.includes('INTO Improvement_Yields '))).toHaveLength(2);
    expect(inserts.filter((line) => line.includes('INTO Improvement_TechYieldChanges '))).toHaveLength(1);
    const bonuses = inserts.filter((line) => line.includes('INTO Policy_ImprovementYieldChanges '));
    expect(bonuses).toHaveLength(2);
    expect(bonuses.join('\n')).toContain("'POLICY_NEW_DEAL', 'IMPROVEMENT_RESTAURANT', 'YIELD_SCIENCE', 2");
    expect(bonuses.join('\n')).toContain("'POLICY_NEW_DEAL', 'IMPROVEMENT_RESTAURANT', 'YIELD_FOOD', 6");
  });
});
