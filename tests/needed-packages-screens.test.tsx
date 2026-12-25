// @vitest-environment jsdom
/**
 * On screen: the None choice on a new unit's out-of-date technology, and the Mod properties
 * "What players need" list.
 */
import { describe, expect, it } from 'vitest';
import { act } from 'react';
import { newBuilding, newCivilization, newImprovement, newProject, newResource, newTweak, newUnit, newWonder } from '../src/core/factory';
import type { ModProject, UnitComponent } from '../src/core/types';
import { buttonByText, click, mountApp } from './support/renderer';
import { field, mountOn, pickOption, savedComponent, tab } from './support/clonedEditor';

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

describe('the app check: a unit can lose its out-of-date technology', () => {
  it('a new unit’s "Goes out of date with" offers None, and choosing it stores nothing (written NULL)', async () => {
    const u = newUnit('Legionary');
    u.row = { new: 'UNIT_SWORDSMAN' };
    const { c, saveProject } = await mountOn([u], 'Legionary');
    const input = field(c, 'ObsoleteTech')!.querySelector<HTMLInputElement>('.fc-combobox input')!;
    await pickOption(input, 'None: never goes out of date');
    const saved = await savedComponent<UnitComponent>(saveProject, 'Legionary');
    expect(saved.columns.ObsoleteTech).toBeNull();
    expect(input.value).toBe('None: never goes out of date');
  });
});

describe('What players need, in Mod properties', () => {
  const openProperties = async (c: HTMLElement) => click(Array.from(c.querySelectorAll('button')).find((b) => b.textContent?.includes('Mod properties'))!);
  const row = (c: HTMLElement, id: string) => c.querySelector<HTMLElement>(`[data-field="packages.${id}"]`);

  it('lists each pack the mod needs with its reasons as links, and the three-way choice', async () => {
    const civ = newCivilization('Atlantis');
    civ.ext.borrowArtFromCiv = 'CIVILIZATION_INCA';
    const p = newProject('Needs', 'T');
    p.components.push(civ);
    const saves: ModProject[] = [];
    const c = await mountApp(p, { saveProject: (_d, project) => (saves.push(structuredClone(project)), Promise.resolve()) });
    await openProperties(c);
    const inca = row(c, 'spainInca')!;
    expect(inca.textContent).toContain('Spain and Inca (civilization pack). Required: 1 thing in this mod needs it.');
    // Brave New World: always required (a new project's choice), the app writing its tables the one reason, in words.
    expect(row(c, 'braveNewWorld')!.textContent).toContain('Always required. 1 thing in this mod needs it. 5CAM is built on Brave New World: keep it required.');
    // One full stop ends it, here and with more reasons after it.
    expect([...row(c, 'braveNewWorld')!.querySelectorAll('li')].map((li) => li.textContent)).toEqual(['Every mod 5CAM makes uses parts of the game that only Brave New World has.']);
    // A pack nobody needs is folded under "Add a requirement".
    expect(row(c, 'korea')).toBeNull();
    expect(buttonByText(c, 'Always require Korea')).toBeTruthy();
    // The choice.
    const select = inca.querySelector('select')!;
    expect(Array.from(select.options).map((o) => o.textContent)).toEqual(['Automatic', 'Always require', "Don’t require"]);
    await act(async () => {
      select.value = 'dontRequire';
      select.dispatchEvent(new Event('change', { bubbles: true }));
    });
    await act(async () => {
      await new Promise((r) => setTimeout(r, 1200));
    });
    expect(saves.at(-1)!.properties.packages).toEqual({ braveNewWorld: 'require', spainInca: 'dontRequire' });
    expect(row(c, 'spainInca')!.textContent).toContain('Not required, though 1 thing in this mod needs it');
    // The reason is a link to the box that names it.
    await click(buttonByText(row(c, 'spainInca')!, 'Atlantis: its looks (Inca)')!);
    await act(async () => {
      await new Promise((r) => setTimeout(r, 300));
    });
    // The civilization's editor is open, with focus in its "Looks like" box.
    expect(document.activeElement?.closest('[data-field="ext.borrowArtFromCiv"]')).toBeTruthy();
  });
});

describe('pickers of this mod’s items', () => {
  async function openFolds(c: HTMLElement) {
    for (const d of Array.from(c.querySelectorAll<HTMLDetailsElement>('.editor details'))) {
      await act(async () => {
        d.open = true;
        d.dispatchEvent(new Event('toggle'));
      });
    }
  }
  async function find(c: HTMLElement, key: string): Promise<HTMLElement> {
    for (const t of Array.from(c.querySelectorAll<HTMLElement>('.editor [role=tab]'))) {
      await tab(c, t.textContent ?? '');
      await openFolds(c);
      const f = field(c, key);
      if (f) return f;
    }
    throw new Error(`no box ${key}`);
  }
  async function offered(input: HTMLInputElement): Promise<string[]> {
    await act(async () => { input.focus(); input.click(); });
    const out = Array.from(input.closest('.fc-combobox')!.querySelectorAll('[role=option]')).map((o) => o.textContent ?? '');
    await act(async () => input.blur());
    return out;
  }

  it('a resource’s "Improvement that connects it" offers this mod’s improvements, and shows a stored one by its name', async () => {
    const r = newResource('Reeds');
    const { c } = await mountOn([r, newImprovement('Reed Hut')], 'Reeds');
    const input = (await find(c, 'Improvement_ResourceTypes')).querySelector<HTMLInputElement>('.fc-combobox input')!;
    expect(await offered(input)).toContain('Reed Hut (this mod)');
    const stored = newResource('Rushes');
    stored.lists = { Improvement_ResourceTypes: { added: [{ ImprovementType: 'IMPROVEMENT_REED_HUT', ResourceMakesValid: 1, ResourceTrade: 1 }] } };
    const m = await mountOn([stored, newImprovement('Reed Hut')], 'Rushes');
    const shown = (await find(m.c, 'Improvement_ResourceTypes')).querySelector<HTMLInputElement>('.fc-combobox input')!;
    expect(shown.value).toBe('Reed Hut (this mod)');
  });

  it('a civilization change’s unique buildings offer only this mod’s unique buildings', async () => {
    const t = newTweak('Arabia change');
    t.area = 'civilization';
    t.row = { existing: 'CIVILIZATION_ARABIA' };
    t.lists = { Civilization_BuildingClassOverrides: { added: [{ BuildingClassType: 'BUILDINGCLASS_MARKET', BuildingType: 'BUILDING_BAZAAR' }] } };
    const civ = newCivilization('Atlantis');
    const tholos = newBuilding('Tholos');
    tholos.row = { new: 'BUILDING_MARKET' };
    tholos.ext.availability = { mode: 'unique', civilizationComponentId: civ.id };
    const { c } = await mountOn([t, civ, tholos, newBuilding('Hall'), newWonder('Great Gate')], 'Arabia change');
    const list = await find(c, 'Civilization_BuildingClassOverrides');
    // These two pickers offer different things. Open them one at a time so
    // moving focus into the second cannot close the first before it is read.
    const choicesFor = async (label: string) => {
      const box = list.querySelector<HTMLInputElement>(`input[role="combobox"][aria-label*="${label}"]`)!;
      return (await offered(box)).filter((o) => o.endsWith('(this mod)'));
    };
    expect(await choicesFor('Instead of')).toEqual(['Hall (this mod)', 'Great Gate (this mod)']);
    expect(await choicesFor('Its building')).toEqual(['Tholos (this mod)']);
  });
});
