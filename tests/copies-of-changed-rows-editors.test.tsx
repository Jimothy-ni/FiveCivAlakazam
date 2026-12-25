// @vitest-environment jsdom
/**
 * In the real app: a copy's editor shows what this mod's change to its base gives it (the
 * section in "What it keeps", the boxes' Keep, "Upgrades to"), and a building made "Only given free" by hand says
 * which of its base's effects it keeps, at the choice, with a button that leaves them out.
 */
import { describe, it, expect, vi } from 'vitest';
import { act } from 'react';
import { newBuilding, newProject, newTweak, newUnit } from '../src/core/factory';
import { componentTypeName } from '../src/core/ids';
import type { BuildingComponent, ModComponent, ModProject } from '../src/core/types';
import { buttonByText, click, mountApp } from './support/renderer';

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

async function mount(components: ModComponent[], open: string) {
  const project = newProject('Copies', 'T');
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

describe('a copy of a game row this mod changes', () => {
  const orbital = () => {
    const trooper = newUnit('Orbital Trooper');
    trooper.row = { new: 'UNIT_MECHANIZED_INFANTRY' };
    const change = newTweak('Mechanized Infantry upgrades');
    change.row = { existing: 'UNIT_MECHANIZED_INFANTRY' };
    change.columns = { Combat: 95 };
    change.lists = { Unit_ClassUpgrades: { added: [{ UnitClassType: componentTypeName('unitClass', trooper, '') }] } };
    return [trooper, change];
  };

  it('says what the change gives it, in words, with a button that opens the change', async () => {
    const { c } = await mount(orbital(), 'Orbital Trooper');
    const keeps = c.querySelector<HTMLElement>('.fc-keeps')!;
    expect(keeps.textContent).toMatch(/What this mod changes in Mechanized Infantry/);
    expect(keeps.textContent).toMatch(/Other items of this mod change Mechanized Infantry, and those changes are made before this unit is based on it, so it starts with them too/);
    expect(keeps.textContent).toMatch(/Combat strength: 95 \(the game’s: 90\) \(from “Mechanized Infantry upgrades”\)/);
    // Its box's Keep is the changed value.
    expect(c.querySelector('.editor [data-field="Combat"] input')!.getAttribute('placeholder')).toMatch(/95/);
    expect(keeps.textContent).toMatch(/Upgrades to: Orbital Trooper \(from “Mechanized Infantry upgrades”\)/);
    expect(keeps.textContent).not.toMatch(/UNITCLASS_/);
    // "Upgrades to" keeps the changed upgrade, not the game's.
    expect(c.querySelector('.editor [data-field="Unit_ClassUpgrades"]')!.textContent).toMatch(/Keep \(Orbital Trooper/);
    await click(buttonByText(keeps, /Open Mechanized Infantry upgrades/)!);
    expect(c.querySelector('.editor h1, .editor h2')!.textContent).toMatch(/Mechanized Infantry/);
  });
});

describe('a building made "Only given free" by hand', () => {
  const countingRoom = () => {
    const b: BuildingComponent = newBuilding('Counting Room');
    b.row = { new: 'BUILDING_MONUMENT' };
    return b;
  };
  const freeNote = (c: HTMLElement) => Array.from(c.querySelectorAll<HTMLElement>('.editor .rj-note')).find((n) => /in every city it is given to/.test(n.textContent ?? ''))?.parentElement ?? undefined;

  it('choosing it sets the upkeep to 0, and says which effects it keeps in every city', async () => {
    const { c, saveProject } = await mount([countingRoom()], 'Counting Room');
    const picker = c.querySelector<HTMLSelectElement>('.editor [data-field="ext.availability"] select')!;
    await act(async () => {
      picker.value = 'freeOnly';
      picker.dispatchEvent(new Event('change', { bubbles: true }));
    });
    // Leaving "Everyone" for "Only given free" asks to apply (the picker's draft).
    await click(buttonByText(c.querySelector('.editor')!, 'Apply change')!);
    const p = await saved(saveProject);
    expect((p.components[0] as BuildingComponent).columns).toEqual({ GoldMaintenance: 0 });
    expect(freeNote(c)?.textContent).toMatch(/It keeps Monument['’]s effects in every city it is given to: Yields added to the city: \+2 Culture in this city\./);
  });

  it('“Start with none of them” leaves them out', async () => {
    const b = countingRoom();
    b.ext.availability = { mode: 'freeOnly' };
    const { c, saveProject } = await mount([b], 'Counting Room');
    await click(buttonByText(freeNote(c)!, 'Start with none of them')!);
    const p = await saved(saveProject);
    expect((p.components[0] as BuildingComponent).row).toEqual({ new: 'BUILDING_MONUMENT', noCopiedEffects: true });
    expect(freeNote(c)).toBeUndefined();
  });

  it('“Keep them in every city” keeps them on purpose, as rows of its own', async () => {
    const b = countingRoom();
    b.ext.availability = { mode: 'freeOnly' };
    const { c, saveProject } = await mount([b], 'Counting Room');
    await click(buttonByText(freeNote(c)!, 'Keep them in every city')!);
    const p = await saved(saveProject);
    expect((p.components[0] as BuildingComponent).lists).toEqual({ Building_YieldChanges: { added: [{ YieldType: 'YIELD_CULTURE', Yield: 2 }] } });
    expect(freeNote(c)).toBeUndefined();
  });
});
