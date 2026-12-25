// @vitest-environment jsdom
/**
 * "Change something already in the game" (the tweak editor). The editor reuses
 * the goal tabs of the area's table within the six-tab rule, words a game row's
 * child rows, writes a new description, pre-fills a picked global rule and
 * takes city strength in whole points; the preview says "Combat strength 8 →
 * 12".
 */
import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import { setShowGameNames } from '../src/renderer/src/gameNames';
import { act } from 'react';
import { newProject, newTweak } from '../src/core/factory';
import { TWEAK_TARGETS, autoTweakName, tweakTargetInfo } from '../src/core/schema/tweaks';
import { generateMod } from '../src/core/generate';
import { validateProject } from '../src/core/validate';
import type { ModProject, TweakComponent, TweakTarget } from '../src/core/types';
import { boxName, buttonByText, click, mountApp } from './support/renderer';
import { inAnySection } from './support/editorSections';

const tabNames = (c: HTMLElement) => Array.from(c.querySelectorAll('.editor [role=tab]')).map((t) => t.textContent?.replace(/\s*\d+$/, '').trim() ?? '');
const field = (c: Element, name: string) =>
  Array.from(c.querySelectorAll('.rj-field')).find((f) => boxName(f) === name) as HTMLElement | undefined;
const setVal = (el: HTMLInputElement | HTMLTextAreaElement, v: string) =>
  act(async () => {
    const proto = el instanceof HTMLTextAreaElement ? HTMLTextAreaElement.prototype : HTMLInputElement.prototype;
    Object.getOwnPropertyDescriptor(proto, 'value')!.set!.call(el, v);
    el.dispatchEvent(new Event('input', { bubbles: true }));
  });
const commit = (el: HTMLElement) =>
  act(async () => {
    el.dispatchEvent(new FocusEvent('focusout', { bubbles: true }));
    el.dispatchEvent(new FocusEvent('blur'));
  });

async function pickOption(input: HTMLInputElement, label: string | RegExp) {
  await act(async () => {
    input.focus(); input.click();
  });
  const opt = Array.from(input.closest('.fc-combobox')!.querySelectorAll('[role=option]')).find((o) => (typeof label === 'string' ? o.textContent === label : label.test(o.textContent ?? '')))!;
  expect(opt, `option ${label}`).toBeTruthy();
  await act(async () => {
    opt.dispatchEvent(new MouseEvent('click', { bubbles: true, cancelable: true }));
  });
}
/** Wait out the app's save debounce, so the last save holds the edit. */
const settle = () =>
  act(async () => {
    await new Promise((r) => setTimeout(r, 1200));
  });

function tweak(target: TweakTarget, targetType: string, patch: Partial<TweakComponent> = {}): TweakComponent {
  return { ...newTweak('My change'), area: target, row: { existing: targetType }, ...patch };
}
function projectWith(...components: TweakComponent[]): ModProject {
  const p = newProject('Tweaks', 'T');
  p.components.push(...components);
  return p;
}
async function open(t: TweakComponent) {
  const c = await mountApp(projectWith(t));
  const row = Array.from(c.querySelectorAll('.fc-side button')).find((b) => b.textContent?.includes(t.name))!;
  expect(row).toBeTruthy();
  await click(row);
  return c;
}
/** The project as the app holds it after edits, read back from the last save. */
function savedTweak(saves: ModProject[]): TweakComponent {
  return saves.at(-1)!.components[0] as TweakComponent;
}

describe('tabs', () => {
  it('a unit change has the unit editor’s goal tabs, Basics first, and no Text and art tab', async () => {
    const c = await open(tweak('unit', 'UNIT_WARRIOR'));
    expect(tabNames(c)).toEqual(['Basics', 'Abilities', 'Building and buying', 'Type and role', 'More settings']);
  });

  it('a building change keeps within six tabs', async () => {
    const c = await open(tweak('building', 'BUILDING_WALLS'));
    expect(tabNames(c)).toEqual(['Basics', 'What it gives', 'Military and defence', 'Where and when', 'Empire and one-time effects', 'More settings']);
  });

  // One test an area: each mounts the whole app, and all of them together outran one test's time on a busy computer.
  it.each(TWEAK_TARGETS.map((info) => info.target))('%s, with its first row, has at most six tabs, each named once', async (target) => {
    const info = TWEAK_TARGETS.find((t) => t.target === target)!;
    const type = target === 'defines' ? '' : info.groups[0]!.options[0]!.value;
    const c = await open(tweak(target, type, { name: `Change ${target}` }));
    const names = tabNames(c);
    expect(names.length).toBeLessThanOrEqual(6);
    expect(new Set(names).size, names.join(', ')).toBe(names.length);
    expect(names.length).not.toBe(1);
    expect(names[0] ?? c.querySelector('h2.fc-only-section')?.textContent?.split(' ')[0]).toBe(target === 'defines' ? 'Rules' : 'Basics');
  });

  it('a unique ability has its goal groups and no raw column list', async () => {
    const c = await open(tweak('trait', 'TRAIT_CAPITAL_BUILDINGS_CHEAPER'));
    expect(tabNames(c)).toContain('Unique ability');
    expect(c.textContent).not.toMatch(/Advanced columns|Add a column/);
  });

  it('a leader has every personality box on Basics and its priorities on their own tab', async () => {
    const c = await open(tweak('leader', 'LEADER_MONTEZUMA'));
    // Its lines, by situation, on a tab of their own.
    expect(tabNames(c)).toEqual(['Basics', 'Goals and attitudes', 'Speech']);
    expect(field(c, 'Willingness to befriend')).toBeTruthy();
    expect(field(c, 'Meanness')).toBeTruthy();
    expect(c.textContent).not.toMatch(/Advanced columns/);
  });
});

describe('Basics', () => {
  it('the Warrior’s boxes say Keep (8) and the technology boxes are pickers with the unit editor’s words', async () => {
    const c = await open(tweak('unit', 'UNIT_WARRIOR'));
    expect(field(c, 'Combat strength')!.querySelector('input')!.placeholder).toBe('Keep (8)');
    expect(field(c, 'Unlocked by technology')?.querySelector('input[role=combobox], select')).toBeTruthy();
    expect(field(c, 'Goes out of date with')).toBeTruthy();
    // Identity and art columns are not offered.
    expect(c.textContent).not.toMatch(/Unit flag icon offset|Icon atlas|\(text key\)/);
  });

  it('an empty change says so in a line, not as a problem', async () => {
    const c = await open(tweak('unit', 'UNIT_WARRIOR'));
    expect(c.textContent).toContain('This change does nothing yet: set a value below.');
  });

  it('New description writes a text key into the area’s Help column', () => {
    const t = tweak('building', 'BUILDING_WALLS', { texts: { Help: 'Walls now give +8 defence.' } });
    const out = generateMod(projectWith(t));
    const sql = out.files.find((f) => f.path.startsWith('SQL/Tweak_'))!.content;
    expect(sql).toMatch(/UPDATE Buildings SET Help = 'TXT_KEY_BUILDING_WALLS_[A-Z0-9_]+_5CAM_HELP' WHERE Type = 'BUILDING_WALLS'/);
    expect(out.files.some((f) => f.content.includes('Walls now give +8 defence.'))).toBe(true);
    expect(out.explain.flatMap((e) => e.details).join(' ')).toContain('new description: “Walls now give +8 defence.”');
  });

  it('a belief’s description goes to its Description column (its name is ShortDescription)', () => {
    expect(tweakTargetInfo('belief').helpColumn).toBe('Description');
    expect(tweakTargetInfo('trait').helpColumn).toBe('Description');
    expect(tweakTargetInfo('leader').helpColumn).toBeNull();
  });

  it('the name follows the row until the user names it', async () => {
    const saves: ModProject[] = [];
    const t = { ...newTweak(), id: 't1' };
    expect(t.name).toBe('Warrior changes');
    const c = await mountApp(projectWith(t), { saveProject: (_d, p) => (saves.push(structuredClone(p)), Promise.resolve()) });
    await click(Array.from(c.querySelectorAll('.fc-side button')).find((b) => b.textContent?.includes('Warrior changes'))!);
    await pickOption(field(c, 'Which unit?')!.querySelector('input')!, 'Archer');
    expect((field(c, 'Name of this change')!.querySelector('input') as HTMLInputElement).value).toBe('Archer changes');
    await setVal(field(c, 'Name of this change')!.querySelector('input')!, 'Better archers');
    await setVal(field(c, 'Which unit?')!.querySelector('input')!, 'Spear');
    await pickOption(field(c, 'Which unit?')!.querySelector('input')!, 'Spearman');
    expect((field(c, 'Which unit?')!.querySelector('input') as HTMLInputElement).value).toBe('Spearman');
    expect((field(c, 'Name of this change')!.querySelector('input') as HTMLInputElement).value).toBe('Better archers');
    expect(autoTweakName('defines', '')).toBe('Game rules');
  });
});

describe('the preview', () => {
  it('says "Combat strength 8 → 12", old value from the game, label from the box', () => {
    const out = generateMod(projectWith(tweak('unit', 'UNIT_WARRIOR', { columns: { Combat: 12 } })));
    expect(out.explain.flatMap((e) => e.details).join(' ')).toContain('Combat strength 8 → 12');
  });

  it('shows a scaled column in the box’s units (city defence 5 → 8) and a rule in whole points', () => {
    const out = generateMod(
      projectWith(
        tweak('building', 'BUILDING_WALLS', { columns: { Defense: 800 } }),
        tweak('defines', '', { name: 'Rules', columns: { CITY_STRENGTH_DEFAULT: 1000 } })
      )
    );
    const text = out.explain.flatMap((e) => e.details).join(' ');
    expect(text).toContain('City defence strength 5 → 8');
    expect(text).toContain('Base city strength 8 → 10');
  });
});

describe('child rows of the game row', () => {
  it('"Swordsmen no longer need Iron": removing the game’s row deletes it, and validation is clean', () => {
    const t = tweak('unit', 'UNIT_SWORDSMAN', { lists: { Unit_ResourceQuantityRequirements: { removed: [{ ResourceType: 'RESOURCE_IRON' }] } } });
    const p = projectWith(t);
    const sql = generateMod(p).files.find((f) => f.path.startsWith('SQL/Tweak_'))!.content;
    expect(sql).toMatch(/DELETE FROM Unit_ResourceQuantityRequirements WHERE UnitType = 'UNIT_SWORDSMAN' AND ResourceType = 'RESOURCE_IRON';/);
    expect(validateProject(p).filter((i) => i.componentId === t.id && i.severity === 'error')).toEqual([]);
  });

  it('"Farms give +1 Gold": an added Improvement_Yields row', () => {
    const t = tweak('improvement', 'IMPROVEMENT_FARM', { lists: { Improvement_Yields: { added: [{ YieldType: 'YIELD_GOLD', Yield: 1 }] } } });
    const p = projectWith(t);
    const sql = generateMod(p).files.find((f) => f.path.startsWith('SQL/Tweak_'))!.content;
    expect(sql).toContain("INSERT INTO Improvement_Yields (ImprovementType, YieldType, Yield) VALUES ('IMPROVEMENT_FARM', 'YIELD_GOLD', 1);");
    expect(validateProject(p).filter((i) => i.componentId === t.id && i.severity === 'error')).toEqual([]);
  });

  it('a table of another area is a warning that it is not written, and is not written', () => {
    const t = tweak('unit', 'UNIT_WARRIOR', { lists: { Improvement_Yields: { added: [{ YieldType: 'YIELD_GOLD', Yield: 1 }] } } });
    const p = projectWith(t);
    // Listed with Remove on the change's Basics tab, where Go to lands.
    expect(validateProject(p).some((i) => i.componentId === t.id && i.severity === 'warning' && i.field === 'strayLists' && /Improvement_Yields.*not written/.test(i.message))).toBe(true);
    // Nothing else is set, so the change writes no file at all.
    expect(generateMod(p).files.filter((f) => f.path.startsWith('SQL/'))).toEqual([]);
  });

  it('removing a row the game’s row does not have warns', () => {
    const t = tweak('unit', 'UNIT_WARRIOR', { lists: { Unit_ResourceQuantityRequirements: { removed: [{ ResourceType: 'RESOURCE_IRON' }] } } });
    expect(validateProject(projectWith(t)).some((i) => i.componentId === t.id && i.severity === 'warning' && /nothing to remove/.test(i.message))).toBe(true);
  });

  it('the editor lists the Swordsman’s Iron with Remove; Remove then Undo round-trips', async () => {
    const saves: ModProject[] = [];
    const t = tweak('unit', 'UNIT_SWORDSMAN');
    const c = await mountApp(projectWith(t), { saveProject: (_d, p) => (saves.push(structuredClone(p)), Promise.resolve()) });
    await click(Array.from(c.querySelectorAll('.fc-side button')).find((b) => b.textContent?.includes('My change'))!);
    const needs = field(c, 'Needs a resource')!;
    expect(needs.textContent).toContain('Needs 1 Iron');
    await click(buttonByText(needs, 'Remove')!);
    expect(field(c, 'Needs a resource')!.querySelector('s')?.textContent).toContain('Needs 1 Iron');
    await click(buttonByText(field(c, 'Needs a resource')!, 'Undo')!);
    expect(field(c, 'Needs a resource')!.querySelector('s')).toBeNull();
  });

  it('tables only a change writes list the game’s rows too: Grassland’s 2 Food, the Farm’s +1 Food, Montezuma’s priorities, Bronze Working’s Mining', async () => {
    const grass = await open(tweak('terrain', 'TERRAIN_GRASS'));
    expect((await inAnySection(grass, 'Terrain_Yields'))!.querySelector('.fc-game-rows')!.textContent).toContain('2 Food');
    const farm = await open(tweak('improvement', 'IMPROVEMENT_FARM'));
    // A yield grid since format 8: the Farm's Food box keeps 1.
    expect(Array.from((await inAnySection(farm, 'Improvement_Yields'))!.querySelectorAll('input')).map((i) => i.placeholder)).toContain('Keep (1)');
    const monty = await open(tweak('leader', 'LEADER_MONTEZUMA'));
    expect((await inAnySection(monty, 'Leader_Flavors'))!.querySelector('.fc-game-rows')!.textContent).toMatch(/Offence 9/);
    const bronze = await open(tweak('technology', 'TECH_BRONZE_WORKING'));
    // Ticks since format 8: Mining is ticked.
    const mining = Array.from((await inAnySection(bronze, 'Technology_PrereqTechs'))!.querySelectorAll<HTMLInputElement>('input[type=checkbox]')).find((i) => i.getAttribute('aria-label')?.startsWith('Mining,'));
    expect(mining?.checked).toBe(true);
  });

  it('new areas: a Merchant, Grassland and the Forest', () => {
    const p = projectWith(
      tweak('specialist', 'SPECIALIST_MERCHANT', { name: 'A', lists: { SpecialistYields: { added: [{ YieldType: 'YIELD_GOLD', Yield: 3 }] } } }),
      tweak('terrain', 'TERRAIN_GRASS', { name: 'B', lists: { Terrain_Yields: { added: [{ YieldType: 'YIELD_FOOD', Yield: 3 }] } } }),
      tweak('feature', 'FEATURE_FOREST', { name: 'C', columns: { Movement: 1 } })
    );
    expect(validateProject(p).filter((i) => i.severity === 'error')).toEqual([]);
    const sql = generateMod(p).files.filter((f) => f.path.startsWith('SQL/Tweak_')).map((f) => f.content).join('\n');
    expect(sql).toContain("INSERT INTO SpecialistYields (SpecialistType, YieldType, Yield) VALUES ('SPECIALIST_MERCHANT', 'YIELD_GOLD', 3);");
    expect(sql).toContain("INSERT INTO Terrain_Yields (TerrainType, YieldType, Yield) VALUES ('TERRAIN_GRASS', 'YIELD_FOOD', 3);");
    expect(sql).toContain("UPDATE Features SET Movement = 1 WHERE Type = 'FEATURE_FOREST';");
  });
});

describe('global rules', () => {
  // The optional picker lists game names. The same control uses a plain label in every view.
  beforeEach(() => setShowGameNames(true));
  afterEach(async () => {
    await act(async () => setShowGameNames(false));
  });

  it('with game names hidden, says how to reach the other rules instead of listing them', async () => {
    setShowGameNames(false);
    const c = await open(tweak('defines', '', { name: 'Rules' }));
    expect(c.textContent).not.toMatch(/Any other rule/);
    expect(c.textContent).toMatch(/turn on “Show game names”/);
  });

  it('shows the common rules as labelled boxes under headings, the rest folded', async () => {
    const c = await open(tweak('defines', '', { name: 'Rules' }));
    expect(tabNames(c)).toEqual([]);
    expect(c.querySelector('h2.fc-only-section')?.textContent).toMatch(/^Rules/);
    expect(Array.from(c.querySelectorAll('h2')).map((x) => x.textContent)).toContain('A few to start with');
    for (const h of ['Cities', 'Growth and happiness', 'Units and combat', 'Culture, science and faith']) expect(Array.from(c.querySelectorAll('h3')).map((x) => x.textContent)).toContain(h);
    expect(field(c, 'Golden age length')!.querySelector('input')!.placeholder).toBe('Keep (10)');
    expect(c.textContent).toMatch(/Any other rule \(about 1,\d00, by their game names\)/);
  });

  it('city strength takes whole points: typing 10 stores 1000', async () => {
    const saves: ModProject[] = [];
    const t = tweak('defines', '', { name: 'Rules' });
    const c = await mountApp(projectWith(t), { saveProject: (_d, p) => (saves.push(structuredClone(p)), Promise.resolve()) });
    await click(Array.from(c.querySelectorAll('.fc-side button')).find((b) => b.textContent?.includes('Rules'))!);
    const box = field(c, 'Base city strength')!.querySelector('input')!;
    expect(box.placeholder).toBe('Keep (8)');
    await setVal(box, '10');
    await commit(box);
    expect(field(c, 'Base city strength')!.querySelector('input')!.value).toBe('10');
    await settle();
    expect(savedTweak(saves).columns.CITY_STRENGTH_DEFAULT).toBe(1000);
    const generated = generateMod(projectWith({ ...t, columns: { CITY_STRENGTH_DEFAULT: 1000 } })).files.find((f) => f.path.startsWith('SQL/Tweak_'))!.content;
    expect(generated).toContain("UPDATE Defines SET Value = 1000 WHERE Name = 'CITY_STRENGTH_DEFAULT';");
  });

  it('a rule picked from the fold starts at the game’s value, so no error appears', async () => {
    const saves: ModProject[] = [];
    const t = tweak('defines', '', { name: 'Rules' });
    const c = await mountApp(projectWith(t), { saveProject: (_d, p) => (saves.push(structuredClone(p)), Promise.resolve()) });
    await click(Array.from(c.querySelectorAll('.fc-side button')).find((b) => b.textContent?.includes('Rules'))!);
    const fold = Array.from(c.querySelectorAll('details')).find((d) => d.querySelector('summary')?.textContent?.startsWith('Any other rule'))!;
    await act(async () => {
      fold.open = true;
      fold.dispatchEvent(new Event('toggle'));
    });
    await pickOption(field(c, 'Add a rule')!.querySelector('input')!, /^MAX_CITY_DEFENSE_DAMAGE /);
    const box = c.querySelector('[data-field="MAX_CITY_DEFENSE_DAMAGE"]')!.querySelector('input')!;
    expect(box.value).not.toBe('');
    await settle();
    const saved = savedTweak(saves);
    expect(typeof saved.columns.MAX_CITY_DEFENSE_DAMAGE).toBe('number');
    expect(validateProject(saves.at(-1)!).filter((i) => i.severity === 'error')).toEqual([]);
  });
});


describe('a promotion’s "Needs one of these first" (one list, as in the promotion editor)', () => {
  const list = (c: HTMLElement) => c.querySelector<HTMLElement>('.editor [data-field="PromotionPrereqOr1"]')!.closest<HTMLElement>('.rj-field')!;
  const entries = (box: HTMLElement) => Array.from(box.querySelectorAll('.change-row')).map((r) => r.querySelector('span')?.textContent);
  async function openShock2() {
    const saves: ModProject[] = [];
    const t = tweak('promotion', 'PROMOTION_SHOCK_2');
    const c = await mountApp(projectWith(t), { saveProject: (_d, p) => (saves.push(structuredClone(p)), Promise.resolve()) });
    await click(Array.from(c.querySelectorAll('.fc-side button')).find((b) => b.textContent?.includes('My change'))!);
    return { c, saves };
  }
  async function add(box: HTMLElement, label: string) {
    const input = box.querySelector<HTMLInputElement>('input[role=combobox]');
    if (input) await pickOption(input, label);
    else {
      const select = box.querySelector('select')!;
      const value = Array.from(select.options).find((o) => o.textContent === label)!.value;
      await act(async () => {
        Object.getOwnPropertyDescriptor(HTMLSelectElement.prototype, 'value')!.set!.call(select, value);
        select.dispatchEvent(new Event('change', { bubbles: true }));
      });
    }
  }

  it('Shock II shows the game’s Shock I on Basics, and no numbered boxes anywhere', async () => {
    const { c } = await openShock2();
    const box = list(c);
    expect(entries(box)).toEqual(['Shock I']);
    expect(box.textContent).toMatch(/Keep \(Shock I\)/);
    expect(box.textContent).toMatch(/These are from the game’s Shock II/);
    // The slots are in no group fold (a fold's data-fields lists its columns even while closed): only the list holds them.
    for (const t of Array.from(c.querySelectorAll<HTMLElement>('.editor [role=tab]'))) {
      await click(t);
      const holders = Array.from(c.querySelectorAll('.editor [data-fields]')).filter((e) => e.getAttribute('data-fields')!.split(' ').includes('PromotionPrereqOr2'));
      expect(holders.length, t.textContent ?? '').toBe(t.textContent?.startsWith('Basics') ? 1 : 0);
    }
    // The other level-up rules keep their boxes.
    expect(c.querySelector('.editor [data-fields~="PromotionPrereq"]') ?? c.querySelector('.editor [data-fields*="TechPrereq"]')).toBeTruthy();
  });

  it('adding writes the whole list; removing one writes the shorter list', async () => {
    const { c, saves } = await openShock2();
    await add(list(c), 'Drill I');
    expect(entries(list(c))).toEqual(['Shock I', 'Drill I']);
    await settle();
    expect(savedTweak(saves).columns).toEqual({ PromotionPrereqOr1: 'PROMOTION_SHOCK_1', PromotionPrereqOr2: 'PROMOTION_DRILL_1' });
    await click(list(c).querySelector('button[aria-label="Remove Shock I"]')!);
    expect(entries(list(c))).toEqual(['Drill I']);
    await settle();
    expect(savedTweak(saves).columns).toEqual({ PromotionPrereqOr1: 'PROMOTION_DRILL_1' });
    expect(savedTweak(saves).ext.noPrereqOr).toBeUndefined();
    // Back to the game's own list: nothing is written.
    await click(list(c).querySelector('button[aria-label="Remove Drill I"]')!);
    await add(list(c), 'Shock I');
    await settle();
    expect(savedTweak(saves).columns).toEqual({});
    expect(savedTweak(saves).ext.noPrereqOr).toBeUndefined();
  }, 300_000);

  it('emptying it makes Shock II need none', async () => {
    const { c, saves } = await openShock2();
    await click(list(c).querySelector('button[aria-label="Remove Shock I"]')!);
    expect(entries(list(c))).toEqual([]);
    expect(list(c).textContent).toMatch(/Needs none, unlike the game’s Shock II/);
    await settle();
    expect(savedTweak(saves).columns).toEqual({});
    expect(savedTweak(saves).ext.noPrereqOr).toBe(true);
    expect(c.textContent).not.toContain('This change does nothing yet');
    const out = generateMod(saves.at(-1)!);
    expect(out.explain.flatMap((e) => e.details).join(' ')).toContain('Needs one of these first: Shock I → none');
    // Adding one again sets a list of its own and drops "needs none".
    await add(list(c), 'Drill I');
    await settle();
    expect(savedTweak(saves).columns).toEqual({ PromotionPrereqOr1: 'PROMOTION_DRILL_1' });
    expect(savedTweak(saves).ext.noPrereqOr).toBeUndefined();
  }, 300_000);

  it('a problem about a slot names the list’s row of that slot', () => {
    const t = tweak('promotion', 'PROMOTION_SHOCK_2', { columns: { PromotionPrereqOr1: 'PROMOTION_SHOCK_1', PromotionPrereqOr3: 'PROMOTION_NOT_REAL' } });
    expect(validateProject(projectWith(t))).toContainEqual(expect.objectContaining({ componentId: t.id, severity: 'error', field: 'PromotionPrereqOr3' }));
  });

  it('a row with a gap keys each entry by the slot it is in', async () => {
    const t = tweak('promotion', 'PROMOTION_SHOCK_2', { columns: { PromotionPrereqOr1: 'PROMOTION_SHOCK_1', PromotionPrereqOr3: 'PROMOTION_DRILL_1' } });
    const c = await open(t);
    expect(c.querySelector('.editor [data-field="PromotionPrereqOr3"]')?.textContent).toContain('Drill I');
    expect(c.querySelector('.editor [data-field="PromotionPrereqOr2"]')).toBeNull();
  });

  it('"needs none" on another area is a warning that it is not written', () => {
    const t = tweak('unit', 'UNIT_WARRIOR', { columns: { Combat: 9 }, ext: { noPrereqOr: true } });
    const p = projectWith(t);
    expect(validateProject(p).some((i) => i.componentId === t.id && i.severity === 'warning' && /needs no promotion first/.test(i.message))).toBe(true);
    expect(generateMod(p).files.find((f) => f.path.startsWith('SQL/Tweak_'))!.content).not.toContain('PromotionPrereqOr');
  });
});
