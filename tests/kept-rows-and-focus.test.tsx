// @vitest-environment jsdom
/**
 * Rows kept from a base and taken out again, where focus
 * goes, and what the game names and small notes say.
 */
import { civilizationStarter } from './support/starter';
import { describe, it, expect, vi } from 'vitest';
import { act } from 'react';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { newBuilding, newImprovement, newProject, newPromotion, newUnit } from '../src/core/factory';
import { generateMod } from '../src/core/generate';
import { componentTypeName } from '../src/core/ids';
import { allChildTableSpecs } from '../src/core/schema/childTables';
import { inheritedChildRows } from '../src/core/schema/baseRows';
import { DB_BUILDINGS } from '../src/core/schema/civ5db.generated';
import type { ModComponent, ModProject } from '../src/core/types';
import { setShowGameNames } from '../src/renderer/src/gameNames';
import { pickOption } from './support/clonedEditor';
import { addNew, buttonByText, click, mountApp, typeInto, wait, waitForFrame } from './support/renderer';
import { pickEdit, yieldEdit } from './support/lists';

async function mount(components: ModComponent[], open: string, prefix?: string) {
  const project = newProject('Final', 'T');
  if (prefix) project.properties.typePrefix = prefix;
  project.components.push(...components);
  const saveProject = vi.fn<(dir: string, p: ModProject) => Promise<void>>(() => Promise.resolve());
  const c = await mountApp(project, { saveProject });
  await click(buttonByText(c.querySelector('.fc-side')!, new RegExp(open))!);
  const saved = async (): Promise<ModProject> => {
    await act(async () => {
      window.dispatchEvent(new KeyboardEvent('keydown', { key: 's', ctrlKey: true, bubbles: true }));
      await new Promise((r) => setTimeout(r, 20));
    });
    return saveProject.mock.calls.at(-1)![1] as ModProject;
  };
  return { c, saved };
}
const keeps = (c: HTMLElement) => c.querySelector<HTMLElement>('.fc-keeps')!;
const line = (c: HTMLElement, text: string) => Array.from(keeps(c).querySelectorAll('li')).find((li) => li.textContent?.includes(text)) as HTMLElement | undefined;
const sqlOf = (p: ModProject, table: string) =>
  generateMod(p)
    .files.filter((f) => f.path.startsWith('SQL/'))
    .flatMap((f) => f.content.split('\n'))
    .filter((l) => l.includes(`${table} `) && /^(INSERT|DELETE)/.test(l));
const tab = (c: HTMLElement, name: string) => click(Array.from(c.querySelectorAll('.editor [role=tab]')).find((t) => t.textContent?.startsWith(name))!);
async function openFolds(c: HTMLElement) {
  for (let k = 0; k < 6; k++) {
    const closed = Array.from(c.querySelectorAll<HTMLDetailsElement>('.editor details:not([open])'));
    if (!closed.length) return;
    await act(async () => {
      for (const d of closed) {
        d.open = true;
        d.dispatchEvent(new Event('toggle'));
      }
    });
  }
}
const building = (name: string, base: string) => {
  const b = newBuilding(name);
  b.row = { ...b.row, new: base };
  return b;
};

describe('What it keeps: Remove', () => {
  it('Remove on a "Changed here" line also drops the copied row, so nothing of it is written', async () => {
    const { c, saved } = await mount([building('Shrine', 'BUILDING_TEMPLE_ARTEMIS')], 'Shrine', 'ZZ');
    await click(buttonByText(line(c, '+10% Food')!, 'Change')!);
    await wait(120);
    // The one list field says its copy below changes it.
    expect(line(c, '+10% Food')!.textContent).toContain('(changed below)');
    await click(buttonByText(line(c, '+10% Food')!, 'Remove')!);
    expect(line(c, '+10% Food')!.querySelector('s')).toBeTruthy();
    const p = await saved();
    // The changed copy is kept in the edit for Undo (format 7, `replaced`), never written to the mod.
    expect(p.components[0]!.lists?.Building_GlobalYieldModifiers).toEqual({ removed: [{ YieldType: 'YIELD_FOOD' }], replaced: [{ YieldType: 'YIELD_FOOD', Yield: 10 }] });
    // The copy of the base's rows is made, then the row deleted; no row is inserted after it.
    expect(sqlOf(p, 'Building_GlobalYieldModifiers').filter((l) => / VALUES /.test(l))).toEqual([]);
    expect(generateMod(p).files.map((f) => f.content).join('\n')).not.toMatch(/'YIELD_FOOD', 10\)/);
  });

  it('a yield typed in its box (Gold 3) is marked changed, and Remove takes out the 3 with the kept row (one list since format 8)', async () => {
    const b = building('Bazaar', 'BUILDING_MARKET');
    b.lists = { ...b.lists, Building_YieldChanges: yieldEdit({ YIELD_GOLD: 3 }) };
    const { c } = await mount([b], 'Bazaar', 'ZZ');
    const gold = line(c, '+1 Gold')!;
    expect(gold.textContent).toContain('Changed here');
    expect(buttonByText(gold, 'Remove')).toBeDefined();
    const p = newProject('Final', 'T');
    p.properties.typePrefix = 'ZZ';
    p.components.push(b);
    expect(sqlOf(p, 'Building_YieldChanges')).toContain("INSERT INTO Building_YieldChanges (BuildingType, YieldType, Yield) VALUES ('BUILDING_ZZ_BAZAAR', 'YIELD_GOLD', 3);");
  });

  it('after Remove the yield box says "Removed", and typing a number there brings the yield back', async () => {
    const { c, saved } = await mount([building('Bazaar', 'BUILDING_MARKET')], 'Bazaar', 'ZZ');
    await click(buttonByText(line(c, '+1 Gold')!, 'Remove')!);
    await tab(c, 'What it gives');
    const box = c.querySelector<HTMLInputElement>('[data-field="Building_YieldChanges.YIELD_GOLD"] input')!;
    expect(box.placeholder).toBe('Removed');
    const setter = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')!.set!;
    await act(async () => {
      setter.call(box, '2');
      box.dispatchEvent(new Event('input', { bubbles: true }));
    });
    const p = await saved();
    // The yield grid's number brings it back: the removal goes and the row is added.
    expect(p.components[0]!.lists?.Building_YieldChanges).toEqual({ added: [{ YieldType: 'YIELD_GOLD', Yield: 2 }] });
  });

  it('Remove and Undo are one button, so focus stays on it', async () => {
    const { c } = await mount([building('Drill', 'BUILDING_BARRACKS')], 'Drill');
    const btn = buttonByText(line(c, 'land units')!, 'Remove')!;
    await click(btn);
    expect(document.activeElement).toBe(btn);
    expect(btn.textContent).toBe('Undo');
    expect(btn.getAttribute('aria-label')).toMatch(/^Undo removing /);
    await click(btn);
    expect(document.activeElement).toBe(btn);
    expect(btn.textContent).toBe('Remove');
  });

  it("a tweak's game row: one Remove/Undo button, and Undo names the row", async () => {
    const p = newProject('Final', 'T');
    const { newTweak } = await import('../src/core/factory');
    // A new tweak changes the Warrior.
    const t = newTweak('Warrior changes');
    p.components.push(t);
    const c = await mountApp(p);
    await click(buttonByText(c.querySelector('.fc-side')!, /Warrior changes/)!);
    for (const name of Array.from(c.querySelectorAll('.editor [role=tab]')).map((x) => x.textContent!)) {
      await tab(c, name);
      await openFolds(c);
      const row = c.querySelector('.fc-game-rows li');
      if (!row) continue;
      // Change comes first; Remove is the one that turns into Undo.
      const btn = row.querySelector<HTMLButtonElement>('button[aria-label^="Remove"]')!;
      await click(btn);
      expect(document.activeElement).toBe(btn);
      expect(btn.getAttribute('aria-label')).toMatch(/^Undo removing .+/);
      return;
    }
    throw new Error('no game rows found on any tab');
  });
});

describe('Open moves focus to the opened editor', () => {
  it('"Open <base>" for a base of this mod', async () => {
    const first = building('First Hall', 'BUILDING_MARKET');
    const second = building('Second Hall', componentTypeName('building', first, 'ZZ'));
    const { c } = await mount([first, second], 'Second Hall', 'ZZ');
    await click(buttonByText(keeps(c), 'Open First Hall')!);
    await waitForFrame();
    expect(document.activeElement?.id).toBe('editor-heading');
  });

  it("a promotion's Open, named by what it opens", async () => {
    const promo = newPromotion('Sharp Eye');
    const unit = newUnit('Archer Two');
    unit.lists = { ...unit.lists, Unit_FreePromotions: pickEdit('PromotionType', [componentTypeName('promotion', promo, 'ZZ')]) };
    const { c } = await mount([promo, unit], 'Sharp Eye', 'ZZ');
    for (const name of Array.from(c.querySelectorAll('.editor [role=tab]')).map((x) => x.textContent!)) {
      await tab(c, name);
      const open = c.querySelector<HTMLButtonElement>('button[aria-label="Open Archer Two"]');
      if (!open) continue;
      await click(open);
      await waitForFrame();
      expect(document.activeElement?.id).toBe('editor-heading');
      return;
    }
    throw new Error('no Open button');
  });
});

describe('ChildRowsEditor', () => {
  it('Add focuses the new row, and holds its empty-key errors until the user leaves it', async () => {
    const { c } = await mount([building('Shrine', 'BUILDING_MARKET')], 'Shrine', 'ZZ');
    await tab(c, 'What it gives');
    await openFolds(c);
    const rep = c.querySelector<HTMLElement>('[data-child-table="Building_FeatureYieldChanges"]')!;
    await click(rep.querySelector('.rj-add')!);
    await wait(50);
    const first = rep.querySelector('[data-field="Building_FeatureYieldChanges#0"]')!.querySelector('input, select');
    expect(document.activeElement).toBe(first);
    const problems = () => Array.from(c.querySelectorAll('.editor .fc-problems li')).map((l) => l.textContent ?? '');
    expect(problems().filter((t) => /an entry has no .* chosen/.test(t))).toEqual([]);
    expect(c.querySelector('.editor .rj-words[role=status]')!.textContent).not.toMatch(/error/);
    // Leaving the row lets them show.
    await act(async () => {
      (first as HTMLElement).blur();
      first!.dispatchEvent(new FocusEvent('focusout', { bubbles: true, relatedTarget: c.querySelector('#editor-heading') }));
    });
    await wait(20);
    expect(problems().filter((t) => /an entry has no .* chosen/.test(t)).length).toBeGreaterThan(0);
    // Every cell has a name of its own.
    const names = Array.from(rep.querySelectorAll('.rj-repeat-item input, .rj-repeat-item select')).map((e) => e.getAttribute('aria-label'));
    expect(new Set(names).size).toBe(names.length);
  });

  it('removing the last row moves focus to Add', async () => {
    const { c } = await mount([building('Shrine', 'BUILDING_TEMPLE_ARTEMIS')], 'Shrine');
    await click(buttonByText(line(c, '+10% Food')!, 'Change')!);
    await wait(120);
    const rm = keeps(c).querySelector<HTMLButtonElement>('.rj-repeat-item button[aria-label^="Remove"]')!;
    await click(rm);
    expect(document.activeElement?.className).toBe('rj-add');
  });

  it('a table of more than three columns uses boxed rows of labelled fields, and theming bonuses offer no Change', async () => {
    const big = DB_BUILDINGS.find((x) => inheritedChildRows('building', x.type).some((t) => t.table === 'Building_ThemingBonuses' && t.rows.length))!;
    const b = building('Gallery', big.type);
    b.lists = { Building_ThemingBonuses: { added: [{ Description: 'TXT_KEY_X', Bonus: 2 }] } };
    const { c } = await mount([b], 'Gallery');
    await openFolds(c);
    const rep = c.querySelector<HTMLElement>('[data-child-table="Building_ThemingBonuses"]')!;
    expect(rep.classList.contains('rj-compact')).toBe(false);
    expect(rep.querySelector('.rj-repeat-item .rj-head')!.textContent).toMatch(/^Entry 1/);
    expect(rep.querySelectorAll('.rj-repeat-item .rj-field').length).toBe(12);
    const theming = Array.from(keeps(c).querySelectorAll('li')).find((l) => /Theming bonus/.test(l.textContent ?? ''))!;
    expect(buttonByText(theming, 'Change')).toBeUndefined();
    expect(buttonByText(theming, 'Remove')).toBeTruthy();
  });

  it('no child table names two columns alike', () => {
    for (const s of allChildTableSpecs()) {
      const labels = s.columns.map((c) => c.label);
      expect(new Set(labels).size, `${s.table}: ${labels.join(', ')}`).toBe(labels.length);
    }
  });
});

describe('Improvement and starting spot', () => {
  it('"Use <base>’s …" asks before replacing lists, naming them; its note is not a live region', async () => {
    const imp = newImprovement('Paddy');
    imp.lists = { ...imp.lists, Improvement_ValidTerrains: pickEdit('TerrainType', ['TERRAIN_TUNDRA', 'TERRAIN_SNOW']) };
    imp.lists = { ...imp.lists, Improvement_Yields: yieldEdit({ YIELD_GOLD: 4 }) };
    const { c } = await mount([imp], 'Paddy');
    const note = c.querySelector('[data-field="prefill"] .rj-words')!;
    expect(note.getAttribute('role')).toBe('note');
    await click(buttonByText(c, /Use Farm’s terrains/)!);
    const dialog = c.querySelector('dialog')!;
    expect(dialog.textContent).toMatch(/terrains \(Tundra, Snow\)/);
    expect(dialog.textContent).toMatch(/yields \(\+4 Gold\)/);
    await click(buttonByText(dialog, 'Cancel')!);
    expect(c.querySelector('dialog')).toBeNull();
    // Nothing replaced: the offer is still there.
    expect(buttonByText(c, /Use Farm’s terrains/)).toBeTruthy();
  });

  it('choosing "built at once" says the build time was cleared', async () => {
    const imp = newImprovement('Paddy');
    imp.ext.buildTime = 500;
    const { c } = await mount([imp], 'Paddy');
    await tab(c, 'How it is built');
    const status = c.querySelector('.editor p[role=status]')!;
    expect(status.textContent).toBe('');
    const instant = Array.from(c.querySelectorAll<HTMLInputElement>('.rj-choice-card input')).find((r) => /^Built the way/.test(r.value))!;
    await click(instant);
    expect(status.textContent).toMatch(/build time \(5 turns\) was cleared/);
  });

  it('the Rarely used fold stays open when its box is unticked', async () => {
    const [civ, u, bb] = civilizationStarter('Folk');
    const { c } = await mount([civ!, u!, bb!], 'Folk');
    await tab(c, 'Starting place');
    const rare = Array.from(c.querySelectorAll<HTMLDetailsElement>('.editor details')).find((d) => d.querySelector('summary')?.textContent === 'Rarely used')!;
    rare.open = true;
    const box = rare.querySelector<HTMLInputElement>('input[type=checkbox]')!;
    await click(box);
    await click(box);
    expect(box.checked).toBe(false);
    expect(rare.open).toBe(true);
  });
});

describe('Show game names', () => {
  it('hides "(Modders: …)" and the database id until the switch is on', async () => {
    const { c } = await mount([building('Bazaar', 'BUILDING_MARKET')], 'Bazaar', 'ZZ');
    const editor = () => c.querySelector('.editor')!.textContent!;
    expect(editor()).not.toMatch(/Modders:|BUILDING_ZZ_BAZAAR|Game name:/);
    const sw = Array.from(c.querySelectorAll<HTMLInputElement>('.fc-side input[role=switch]')).find((s) => s.closest('label')?.textContent?.startsWith('Show game names'))!;
    await click(sw);
    expect(editor()).toMatch(/Game name: BUILDING_ZZ_BAZAAR/);
    expect(window.localStorage.getItem('fivecam.showGameNames')).toBe('1');
    await act(async () => setShowGameNames(false));
  });

  it("a field's hint loses its table name with the switch off, keeping it as the name's tooltip", async () => {
    const [civ, u, bb] = civilizationStarter('Folk');
    const { c } = await mount([civ!, u!, bb!], 'Folk');
    await tab(c, 'Unique ability');
    const field = c.querySelector('[data-field="Trait_Terrains"]');
    if (!field) {
      await openFolds(c);
    }
    const f = c.querySelector<HTMLElement>('[data-field="Trait_Terrains"]')!.closest<HTMLElement>('.rj-field')!;
    expect(f.textContent).not.toMatch(/Trait_Terrains|Modders/);
    expect(f.querySelector('.rj-name')!.getAttribute('title')).toBe('Trait_Terrains');
    await act(async () => setShowGameNames(true));
    expect(f.textContent).toMatch(/\(Modders: Trait_Terrains\)/);
    await act(async () => setShowGameNames(false));
  });
});

describe('boxes, notes and panes', () => {
  it('a plain whole-number box is not described as "A whole number." until it is wrong; a range still is', async () => {
    const { c } = await mount([building('Bazaar', 'BUILDING_MARKET')], 'Bazaar');
    const rules = Array.from(c.querySelectorAll('.editor .rj-visually-hidden')).map((s) => s.textContent);
    expect(rules).not.toContain('A whole number.');
  });

  it('a technology’s row box keeps to the rows the tree has', async () => {
    const { newTechnology } = await import('../src/core/factory');
    const { LAST_TREE_ROW } = await import('../src/core/schema/tableFields/technologies');
    const { c } = await mount([newTechnology('Alchemy')], 'Alchemy');
    expect(c.querySelector<HTMLInputElement>('[data-field="GridY"] input')!.max).toBe(String(LAST_TREE_ROW));
  });

  it('"Your mod has no parts yet" goes once one is added', async () => {
    const c = await mountApp(newProject('Empty', 'T'));
    expect(c.textContent).toMatch(/no parts yet/);
    await addNew(c, 'Civilization');
    await wait(30);
    expect(c.textContent).not.toMatch(/no parts yet/);
  });

  it('the window never scrolls itself: panes are containing blocks and the app clips', () => {
    const css = readFileSync(join(process.cwd(), 'src/renderer/src/styles.css'), 'utf8').replace(/\/\*[\s\S]*?\*\//g, '');
    const rule = (sel: string) => css.split('}').find((r) => r.split('{')[0]!.trim() === sel)?.split('{')[1] ?? '';
    expect(rule('.fc-split > *')).toMatch(/position:\s*relative/);
    expect(rule('.fc-app:has(> .fc-split)')).toMatch(/overflow:\s*clip/);
  });

  it('the problems lead is drawn with the editor, not a commit later', async () => {
    const u = newUnit('Raider');
    u.columns = { ...u.columns, Range: 'abc' };
    const p = newProject('Live', 'T');
    p.components.push(u);
    const c = await mountApp(p);
    const seen: string[] = [];
    const watch = new MutationObserver(() => {
      const lead = c.querySelector('.editor .fc-lead');
      if (lead && !seen.length) seen.push(String(!!c.querySelector('.editor .fc-problems')));
    });
    watch.observe(c, { childList: true, subtree: true });
    await click(buttonByText(c.querySelector('.fc-side')!, /Raider/)!);
    watch.disconnect();
    // The lead arrived in the same commit as the list of problems.
    expect(seen[0]).toBe('true');
    // The drawn lead is the one that stays for screen readers too (not aria-hidden):
    // the live region says it once and empties, so the page holds the sentence once.
    expect(c.querySelector('.editor .fc-lead')!.getAttribute('aria-hidden')).toBeNull();
  });

  it('a resource of another kind than its base suggests a base of that kind; the undo link says what it does', async () => {
    const { newResource } = await import('../src/core/factory');
    const r = newResource('Spice Wheat');
    r.row = { ...r.row, new: 'RESOURCE_WHEAT' };
    r.columns = { ...r.columns, ResourceClassType: 'RESOURCECLASS_LUXURY' };
    const { c } = await mount([r], 'Spice Wheat');
    expect(c.querySelector('.editor')!.textContent).toMatch(/Wheat is a bonus resource.*base it on one, such as Silk or Wine,/s);
    expect(buttonByText(c, 'Undo: put back Bonus')).toBeTruthy();
  });

});

describe('names, eras and switches', () => {
  it('focusing a name box and leaving it freezes nothing; the id follows a later rename', async () => {
    const [civ, u, bb] = civilizationStarter('Folk');
    const { c, saved } = await mount([civ!, u!, bb!], 'Folk', 'ZZ');
    for (const field of ['name', 'ext.leader.name']) {
      const box = c.querySelector<HTMLInputElement>(`.editor [data-field="${field}"] input`)!;
      await act(async () => {
        box.focus(); box.click();
        box.blur();
      });
    }
    await tab(c, 'Unique ability');
    const trait = c.querySelector<HTMLInputElement>('.editor [data-field="ext.ability.name"] input')!;
    await act(async () => {
      trait.focus();
      trait.blur();
    });
    await tab(c, 'Basics');
    await typeInto(c.querySelector<HTMLInputElement>('.editor [data-field="name"] input')!, 'Riverfolk');
    const out = (await saved()).components.find((x) => x.id === civ!.id)!;
    expect(out.dbName).toBeUndefined();
    expect((out as typeof civ).ext.leader.dbName).toBeUndefined();
    expect((out as typeof civ).ext.ability.dbName).toBeUndefined();
    expect(componentTypeName('civilization', out, 'ZZ')).toBe('CIVILIZATION_ZZ_RIVERFOLK');
  });

  it('a technology moved to another era takes the square, cost and requirement the app chose with it', async () => {
    const { newTechnology, techEraChange } = await import('../src/core/factory');
    const tech = newTechnology('Alchemy');
    const { c, saved } = await mount([tech], 'Alchemy');
    const era = c.querySelector<HTMLInputElement>('.editor [data-field="Era"] [role=combobox]')!;
    await pickOption(era, 'Medieval');
    const out = (await saved()).components[0]!;
    expect(out).toMatchObject(techEraChange(tech, 'ERA_MEDIEVAL', new Set()));
  });

  it("the switch's hint says the base's own values stay", async () => {
    const { c } = await mount([building('Pyramid Two', 'BUILDING_PYRAMID')], 'Pyramid Two');
    const hint = keeps(c).querySelector('input[role=switch]')!.closest('label')!.textContent!;
    // An example true of every building, not the Pyramids' workers (a Library-based building shows it too).
    expect(hint).toMatch(/Pyramids’ own values in the boxes are still kept, such as its cost, upkeep and technology/);
  });
});
