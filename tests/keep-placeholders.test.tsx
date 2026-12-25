// @vitest-environment jsdom
/**
 * Keep (N) in every box: a blank box of a new item says what it keeps from the
 * base row it is based on, read from src/core/schema/baseRows.generated.ts — a
 * number box "Keep (2)", a Yes/No "Keep (Yes)", a picker "Keep (<name>)", a
 * yield box "Keep (1)" — and a tweak's boxes say the value of the game row it
 * changes. A technology, based on nothing, says "Default"; a base that is this
 * mod's own says "Keep".
 */
import { describe, it, expect } from 'vitest';
import { act } from 'react';
import { newBuilding, newPolicy, newProject, newTechnology, newTweak, newUnit } from '../src/core/factory';
import { componentTypeName } from '../src/core/ids';
import type { ModComponent } from '../src/core/types';
import { buttonByText, click, mountApp } from './support/renderer';

const editorTabs = (c: HTMLElement) => Array.from(c.querySelectorAll<HTMLElement>('.editor [role=tab]'));

/** Open each tab (and every fold in it) until the control keyed `key` is found. */
async function findField(c: HTMLElement, key: string): Promise<HTMLElement> {
  for (let i = 0; i < editorTabs(c).length; i++) {
    await click(editorTabs(c)[i]!);
    for (let pass = 0; pass < 3; pass++) {
      for (const d of Array.from(c.querySelectorAll<HTMLDetailsElement>('.editor-tabpanel details:not([open])'))) {
        await act(async () => {
          d.open = true;
          d.dispatchEvent(new Event('toggle'));
        });
      }
    }
    const found = c.querySelector<HTMLElement>(`.editor [data-field="${key}"]`);
    if (found) return found;
  }
  throw new Error(`no control keyed ${key}`);
}

async function open(components: ModComponent[], name: string): Promise<HTMLElement> {
  const project = newProject('Keep', 'T');
  project.components.push(...components);
  const c = await mountApp(project);
  await click(buttonByText(c.querySelector('.fc-side')!, new RegExp(name))!);
  return c;
}
const placeholder = (field: HTMLElement) => field.querySelector<HTMLInputElement>('input')!.placeholder;
const blankChoice = (field: HTMLElement) => field.querySelector<HTMLSelectElement>('select option[value=""]')?.textContent;

describe('Keep (N) from the base row', () => {
  it('an Archer copy shows Keep (2) in Range', async () => {
    const u = newUnit('Longbow');
    u.row = { ...u.row, new: 'UNIT_ARCHER' };
    const c = await open([u], 'Longbow');
    expect(placeholder(await findField(c, 'Range'))).toBe('Keep (2)');
    // A column where the Archer has the table's most common value says it too.
    expect(placeholder(await findField(c, 'BaseSightRange'))).toBe('Keep (2)');
  });

  it('a Market copy shows Keep (1) in the Gold box of its yields, and Keep (0) where the Market gives none', async () => {
    const b = newBuilding('Bazaar Plus');
    b.row = { ...b.row, new: 'BUILDING_MARKET' };
    const c = await open([b], 'Bazaar Plus');
    // A list since format 8, drawn as a yield grid: its boxes are keyed by the table.
    expect(placeholder(await findField(c, 'Building_YieldChanges.YIELD_GOLD'))).toBe('Keep (1)');
    expect(placeholder(await findField(c, 'Building_YieldChanges.YIELD_FOOD'))).toBe('Keep (0)');
  });

  it('an Aristocracy copy shows Keep (15) in wonder production', async () => {
    const p = newPolicy('Nobility');
    p.row = { ...p.row, new: 'POLICY_ARISTOCRACY' };
    const c = await open([p], 'Nobility');
    expect(placeholder(await findField(c, 'WonderProductionModifier'))).toBe('Keep (15)');
  });

  it("a Missionary copy's spread-religion flag shows Keep (Yes), and a flag it lacks Keep (No)", async () => {
    const u = newUnit('Preacher');
    u.row = { ...u.row, new: 'UNIT_MISSIONARY' };
    const c = await open([u], 'Preacher');
    expect(blankChoice(await findField(c, 'SpreadReligion'))).toBe('Keep (Yes)');
    expect(blankChoice(await findField(c, 'Found'))).toBe('Keep (No)');
  });

  it('a picker says the name of the base value', async () => {
    const u = newUnit('Longbow');
    u.row = { ...u.row, new: 'UNIT_ARCHER' };
    const c = await open([u], 'Longbow');
    const field = await findField(c, 'DefaultUnitAI');
    const text = blankChoice(field) ?? field.querySelector('input')?.placeholder;
    expect(text).toMatch(/^Keep \(.*ranged.*\)$/i);
  });

  it('a tweak of the Warrior shows Keep (8)', async () => {
    const t = newTweak('Stronger Warrior');
    t.area = 'unit';
    t.row = { existing: 'UNIT_WARRIOR' };
    const c = await open([t], 'Stronger Warrior');
    expect(placeholder(await findField(c, 'Combat'))).toBe('Keep (8)');
  });

  it('a tweak of the Walls shows the defence in whole points: Keep (5)', async () => {
    const t = newTweak('Thicker Walls');
    t.area = 'building';
    t.row = { existing: 'BUILDING_WALLS' };
    const c = await open([t], 'Thicker Walls');
    expect(placeholder(await findField(c, 'Defense'))).toBe('Keep (5)');
  });
});

describe('a box of a new item left empty', () => {
  it('a technology, which copies no game row, says Default', async () => {
    const t = newTechnology('Steam Logic');
    const c = await open([t], 'Steam Logic');
    expect(placeholder(await findField(c, 'AIWeight'))).toBe('Default');
  });

  it('a unit based on this mod’s own unit says the value it gets through it', async () => {
    const first = newUnit('Base Raider');
    const second = newUnit('Raider Two');
    second.row = { ...second.row, new: componentTypeName('unit', first, '') };
    const c = await open([first, second], 'Raider Two');
    expect(placeholder(await findField(c, 'Range'))).toBe('Keep (0)');
  });
});
