// @vitest-environment jsdom
/**
 * The one option resolver: every picker that
 * offers the game's promotions or resources offers this mod's own too, in a
 * box (ColumnSelectField) and in a list cell (ChildRowsEditor), on a new item
 * and on a change. Both read `useOwnChoiceOptions`, which merges `own` with
 * the older `project*` flags.
 */
import { describe, it, expect } from 'vitest';
import { act } from 'react';
import { newBelief, newBuilding, newCivilization, newGameProject, newImprovement, newPolicy, newPromotion, newResource, newTweak, newWonder } from '../src/core/factory';
import { ownChoiceSources } from '../src/core/schema/tableFields/types';
import { BUILDINGS, IMPROVEMENTS, PROMOTIONS, RESOURCES } from '../src/core/schema/tableFields/choices';
import { field, mountOn, tab } from './support/clonedEditor';

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

/** Every choice a picker inside `el` offers: a native select's options, or a searchable picker's once focused. */
async function choicesIn(el: Element): Promise<string[]> {
  const select = el.querySelector('select');
  if (select) return Array.from(select.options).map((o) => o.textContent ?? '');
  const input = el.querySelector('.fc-combobox input') as HTMLInputElement | null;
  expect(input, 'a picker').toBeTruthy();
  await act(async () => {
    input!.focus(); input!.click();
  });
  return Array.from(input!.closest('.fc-combobox')!.querySelectorAll('[role=option]')).map((o) => o.textContent ?? '');
}

/** Open every fold of the editor, so boxes in a "when set" or "rarely used" fold mount. */
async function openFolds(c: HTMLElement) {
  for (const d of Array.from(c.querySelectorAll<HTMLDetailsElement>('.editor details'))) {
    await act(async () => {
      d.open = true;
      d.dispatchEvent(new Event('toggle'));
    });
  }
}

describe('the own sources of a picker', () => {
  it('merge `own` with the older flags', () => {
    expect(ownChoiceSources(PROMOTIONS)).toEqual(['promotion']);
    expect(ownChoiceSources(RESOURCES)).toEqual(['resource']);
    expect(ownChoiceSources({ projectUnits: true, own: ['resource'] })).toEqual(['unitClass', 'resource']);
    expect(ownChoiceSources(undefined)).toEqual([]);
  });
});

describe("this mod's promotions in a promotion box", () => {
  it('a new building’s free promotion offers them', async () => {
    const b = newBuilding('Drill Hall');
    const { c } = await mountOn([b, newPromotion('Stubborn')], 'Drill Hall');
    await tab(c, 'Military and defence');
    await openFolds(c);
    expect(await choicesIn(field(c, 'TrainedFreePromotion')!)).toContain('Stubborn (this mod)');
  });

  it('a change to a game building’s free promotion offers them', async () => {
    const t = newTweak('Barracks changes');
    t.area = 'building';
    t.row = { existing: 'BUILDING_BARRACKS' };
    const { c } = await mountOn([t, newPromotion('Stubborn')], 'Barracks changes');
    await tab(c, 'Military and defence');
    await openFolds(c);
    expect(await choicesIn(field(c, 'TrainedFreePromotion')!)).toContain('Stubborn (this mod)');
  });
});

describe("this mod's promotions in a promotion's own picker", () => {
  it('a new promotion’s "Also needs" offers them', async () => {
    const { c } = await mountOn([newPromotion('Iron Will'), newPromotion('Stubborn')], 'Iron Will');
    await openFolds(c);
    const offered = await choicesIn(field(c, 'PromotionPrereq')!);
    expect(offered).toContain('Stubborn (this mod)');
    // Never the open item itself.
    expect(offered).not.toContain('Iron Will (this mod)');
  });
});

describe("this mod's resources in a resource picker", () => {
  it('a belief’s "Shows a resource" box offers them', async () => {
    const { c } = await mountOn([newBelief('Starwatch'), newResource('Starfruit')], 'Starwatch');
    await tab(c, 'What it gives');
    await openFolds(c);
    expect(await choicesIn(field(c, 'ResourceRevealed')!)).toContain('Starfruit (this mod)');
  });

  it('a project’s "Resources it uses up" list row offers them', async () => {
    const p = newGameProject('Star Gate');
    p.lists = { Project_ResourceQuantityRequirements: { added: [{ ResourceType: 'RESOURCE_IRON', Quantity: 1 }] } };
    const { c } = await mountOn([p, newResource('Starfruit')], 'Star Gate');
    await tab(c, 'Who can build it');
    const list = field(c, 'Project_ResourceQuantityRequirements')!;
    expect(await choicesIn(list)).toContain('Starfruit (this mod)');
  });
});

/** Switch to each tab in turn, opening its folds, until the box keyed `key` is there. */
async function findAcrossTabs(c: HTMLElement, key: string): Promise<HTMLElement> {
  for (const t of Array.from(c.querySelectorAll<HTMLElement>('.editor [role=tab]'))) {
    await tab(c, t.textContent ?? '');
    await openFolds(c);
    const found = field(c, key);
    if (found) return found;
  }
  throw new Error(`no box ${key}`);
}

// Improvement and building pickers offer this mod's own too (validation and the
// generators already accepted them; only the pickers did not offer them).
describe("this mod's improvements and buildings in their pickers", () => {
  it('the sources', () => {
    expect(ownChoiceSources(IMPROVEMENTS)).toEqual(['improvement']);
    expect(ownChoiceSources(BUILDINGS)).toEqual(['building']);
  });

  it('a belief’s "Yields from improvements" row offers this mod’s improvements', async () => {
    const b = newBelief('Windwatch');
    b.lists = { Belief_ImprovementYieldChanges: { added: [{ ImprovementType: 'IMPROVEMENT_FARM', YieldType: 'YIELD_FAITH', Yield: 1 }] } };
    const { c } = await mountOn([b, newImprovement('Wind Turbine')], 'Windwatch');
    const list = await findAcrossTabs(c, 'Belief_ImprovementYieldChanges');
    // The improvement cell's picker (the row also has a yield picker).
    const input = list.querySelector<HTMLInputElement>('.fc-combobox input')!;
    await act(async () => {
      input.focus(); input.click();
    });
    const offered = Array.from(input.closest('.fc-combobox')!.querySelectorAll('[role=option]')).map((o) => o.textContent ?? '');
    expect(offered).toContain('Wind Turbine (this mod)');
  });

  it('a civilization’s "Improvement that gives the combat bonus" offers this mod’s improvements', async () => {
    const { c } = await mountOn([newCivilization('Atlantis'), newImprovement('Wind Turbine')], 'Atlantis');
    const box = await findAcrossTabs(c, 'CombatBonusImprovement');
    expect(await choicesIn(box)).toContain('Wind Turbine (this mod)');
  });

  it('a policy’s "Free building in conquered cities" offers this mod’s buildings, a wonder too', async () => {
    const { c } = await mountOn([newPolicy('Iron Gate'), newBuilding('Gatehouse'), newWonder('Great Gate')], 'Iron Gate');
    const offered = await choicesIn(await findAcrossTabs(c, 'FreeBuildingOnConquest'));
    expect(offered).toContain('Gatehouse (this mod)');
    expect(offered).toContain('Great Gate (this mod)');
  });
});
