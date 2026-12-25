// @vitest-environment jsdom
/**
 * The editor of the rows a component adds to one child table (ChildRowsEditor),
 * in the real app: shown under its table in "What it keeps" once the item has
 * rows of its own there; a row's cells change, Add adds a row, Remove takes
 * one out (keeping the removed keys); and a problem about the table leads to it
 * ("Go to").
 */
import { describe, it, expect, vi } from 'vitest';
import { act } from 'react';
import { newBuilding, newProject } from '../src/core/factory';
import type { BuildingComponent, ModProject } from '../src/core/types';
import { buttonByText, chooseOption, click, mountApp, typeInto, wait } from './support/renderer';

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

function market(childRows: BuildingComponent['lists']): BuildingComponent {
  const b = newBuilding('Grand Bazaar');
  b.row = { ...b.row, new: 'BUILDING_MARKET' };
  b.lists = childRows;
  return b;
}
async function mount(b: BuildingComponent) {
  const project = newProject('Rows', 'T');
  project.components.push(b);
  const saveProject = vi.fn<(dir: string, p: ModProject) => Promise<void>>(() => Promise.resolve());
  const c = await mountApp(project, { saveProject });
  await click(buttonByText(c.querySelector('.fc-side')!, /Grand Bazaar/)!);
  return { c, saveProject };
}
async function saved(saveProject: ReturnType<typeof vi.fn>): Promise<BuildingComponent> {
  await act(async () => {
    window.dispatchEvent(new KeyboardEvent('keydown', { key: 's', ctrlKey: true, bubbles: true }));
    await new Promise((r) => setTimeout(r, 20));
  });
  return (saveProject.mock.calls.at(-1)![1] as ModProject).components[0] as BuildingComponent;
}
const editor = (c: HTMLElement) => c.querySelector<HTMLElement>('[data-child-table="Building_GlobalYieldModifiers"]')!;

describe('ChildRowsEditor', () => {
  it('changes a cell, adds a row and removes one, keeping the removed keys', async () => {
    const { c, saveProject } = await mount(
      market({ Building_GlobalYieldModifiers: { added: [{ YieldType: 'YIELD_GOLD', Yield: 30 }], removed: [{ YieldType: 'YIELD_SCIENCE' }] } })
    );
    expect(editor(c)).toBeTruthy();
    // One row, its column names once above it.
    expect(editor(c).querySelectorAll('.rj-repeat-item')).toHaveLength(1);
    // Every column has a name of its own: the amount beside the Yield picker is named for what it is, a percent
    // bonus, in its hand-written words.
    expect(editor(c).querySelector('.rj-cols')!.textContent).toBe('YieldPercent');

    await typeInto(editor(c).querySelector<HTMLInputElement>('input[type=number]')!, '40');
    expect((await saved(saveProject)).lists!.Building_GlobalYieldModifiers!.added).toEqual([{ YieldType: 'YIELD_GOLD', Yield: 40 }]);

    await click(buttonByText(editor(c), /Add/)!);
    const second = editor(c).querySelectorAll<HTMLElement>('.rj-repeat-item')[1]!;
    await chooseOption(second.querySelector('select')!, 'YIELD_FOOD');
    await typeInto(second.querySelector<HTMLInputElement>('input[type=number]')!, '10');
    expect((await saved(saveProject)).lists!.Building_GlobalYieldModifiers).toEqual({
      added: [
        { YieldType: 'YIELD_GOLD', Yield: 40 },
        { YieldType: 'YIELD_FOOD', Yield: 10 },
      ],
      removed: [{ YieldType: 'YIELD_SCIENCE' }],
    });

    await click(editor(c).querySelector('.rj-repeat-item button[aria-label^="Remove"]')!);
    expect((await saved(saveProject)).lists!.Building_GlobalYieldModifiers).toEqual({
      added: [{ YieldType: 'YIELD_FOOD', Yield: 10 }],
      removed: [{ YieldType: 'YIELD_SCIENCE' }],
    });
  });

  it('removing the last row leaves no edit for the table', async () => {
    const { c, saveProject } = await mount(market({ Building_GlobalYieldModifiers: { added: [{ YieldType: 'YIELD_GOLD', Yield: 30 }] } }));
    await click(editor(c).querySelector('.rj-repeat-item button[aria-label^="Remove"]')!);
    expect((await saved(saveProject)).lists).toBeUndefined();
  });

  it('a problem about the table leads to its rows (Go to)', async () => {
    const { c } = await mount(market({ Building_GlobalYieldModifiers: { added: [{ YieldType: 'YIELD_NOPE', Yield: 30 }] } }));
    // Leave the Basics tab, so Go to has to come back to it.
    await click(Array.from(c.querySelectorAll<HTMLElement>('.editor [role=tab]'))[1]!);
    const problems = c.querySelector('.fc-problems')!;
    expect(problems.textContent).toMatch(/Percent bonus to yields in every city: “Yield” is set to “YIELD_NOPE”, which neither the game nor this mod has/);
    await click(buttonByText(problems, 'Go to')!);
    await wait(120);
    expect(editor(c).contains(document.activeElement)).toBe(true);
  });
});
