// @vitest-environment jsdom
/**
 * The building editor: six goal tabs, the
 * national-wonder choice, the child tables a beginner needs as boxes (percent
 * yields, experience for new units, unit-type production, per-citizen yields,
 * every-city prerequisites, strategic resources), the wonder quote. The
 * generated rows on the real game database, and the validation, are in
 * tests/building-core.test.ts.
 */
import { describe, it, expect, vi } from 'vitest';
import { act } from 'react';
import { newBuilding, newCivilization, newProject, newWonder } from '../src/core/factory';
import { generateMod } from '../src/core/generate';
import { validateProject } from '../src/core/validate';
import { FIELD_LABELS } from '../src/core/schema/fieldLabels';
import { keyedAmounts, keyedAmountsEdit } from '../src/core/schema/childTables/buildings';
import { bannedIn } from '../src/core/vocabulary';
import type { BuildingComponent, ModComponent, ModProject } from '../src/core/types';
import { boxName, buttonByText, chooseOption, click, mountApp, typeInto, wait } from './support/renderer';
import { textOf } from '../src/core/types';

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

const building = (name: string, base: string): BuildingComponent => {
  const b = newBuilding(name);
  b.row = { ...b.row, new: base };
  return b;
};
const projectOf = (...components: ModComponent[]): ModProject => {
  const p = newProject('Buildings', 'T');
  p.components.push(...components);
  return p;
};

async function mount(components: ModComponent[], open: string) {
  const saveProject = vi.fn<(dir: string, p: ModProject) => Promise<void>>(() => Promise.resolve());
  const c = await mountApp(projectOf(...components), { saveProject });
  await click(buttonByText(c.querySelector('.fc-side')!, new RegExp(open))!);
  return { c, saveProject };
}
async function saved(saveProject: ReturnType<typeof vi.fn>): Promise<BuildingComponent> {
  await act(async () => {
    window.dispatchEvent(new KeyboardEvent('keydown', { key: 's', ctrlKey: true, bubbles: true }));
    await new Promise((r) => setTimeout(r, 20));
  });
  return (saveProject.mock.calls.at(-1)![1] as ModProject).components[0] as BuildingComponent;
}
const tabs = (c: HTMLElement) => Array.from(c.querySelectorAll<HTMLElement>('.editor [role=tab]'));
const tab = async (c: HTMLElement, name: string) => {
  const t = tabs(c).find((x) => x.textContent === name || x.textContent?.startsWith(name + ' '));
  expect(t, `tab ${name}`).toBeTruthy();
  await click(t!);
};
const selectedTab = (c: HTMLElement) => c.querySelector('.editor [role=tab][aria-selected=true]')?.textContent ?? '';
const field = (c: Element, name: string) =>
  Array.from(c.querySelectorAll('.rj-field')).find((f) => boxName(f) === name) as HTMLElement | undefined;
const anchorInput = (c: Element, key: string) => c.querySelector<HTMLElement>(`[data-field="${key}"]`)?.querySelector('input') ?? null;
const keepLine = (c: HTMLElement, text: string) =>
  Array.from(c.querySelectorAll<HTMLElement>('.fc-keeps li')).find((li) => li.textContent?.includes(text));
async function openFold(c: HTMLElement, title: string) {
  const d = Array.from(c.querySelectorAll('details')).find((x) => x.querySelector('summary')?.textContent?.startsWith(title));
  expect(d, `fold ${title}`).toBeTruthy();
  if (!d!.open) {
    await act(async () => {
      d!.open = true;
      d!.dispatchEvent(new Event('toggle'));
    });
  }
  return d!;
}
const set = async (input: HTMLInputElement, text: string) => {
  await typeInto(input, text);
  await act(async () => {
    input.dispatchEvent(new FocusEvent('blur', { bubbles: true }));
    input.dispatchEvent(new FocusEvent('focusout', { bubbles: true }));
  });
};

describe('six goal tabs', () => {
  it('Basics, What it gives, Military and defence, Where and when, Empire and one-time effects, Text, art and sound', async () => {
    const { c } = await mount([building('Forge Hall', 'BUILDING_FORGE')], 'Forge Hall');
    expect(tabs(c).map((t) => t.textContent?.replace(/ \d+ (errors?|warnings?|to do)$/, ''))).toEqual([
      'Basics',
      'What it gives',
      'Military and defence',
      'Where and when',
      'Empire and one-time effects',
      'Text, art and sound',
    ]);
  });

  it('labels from fieldLabels use the one vocabulary', () => {
    const bad = Object.values(FIELD_LABELS.building ?? {}).flatMap((l) => [l.label, l.hint ?? ''].filter((t) => bannedIn(t).length > 0));
    expect(bad).toEqual([]);
  });
});

it('keeps Coral Observatory searchable and identifies only its committed availability in the list and selected preview', async () => {
  const wonder = newWonder('Island Monument');
  const others = Array.from({ length: 6 }, (_, i) => newBuilding(`Hall ${i + 1}`));
  const { c } = await mount([newCivilization('Atlantis'), ...others, wonder], wonder.name);
  const name = 'Coral Observatory';
  await set(c.querySelector<HTMLInputElement>('.editor [data-field="name"] input')!, name);
  const search = c.querySelector<HTMLInputElement>('.fc-side input[aria-label="Find in your mod"]')!;
  const previewSearch = c.querySelector<HTMLInputElement>('#preview input[placeholder="Find a part"]')!;
  const active = () => c.querySelector('.fc-side .fc-nav[aria-current="true"]');
  const identify = (label: string) => {
    expect(active()?.querySelector('.fc-nav-name')?.textContent).toBe(name);
    expect(active()?.querySelector('.fc-nav-badges .rj-neutral')?.textContent).toBe(label);
    const selected = c.querySelector('.fc-explain-group[aria-current="true"]');
    expect(selected?.id).toBe('explain-' + wonder.id);
    expect(selected?.querySelector('h3')?.textContent).toBe(`${label}: ${name} (this item)`);
  };
  const find = async (label: string, stale: string) => {
    for (const query of new Set(['building', label.toLowerCase()])) {
      await act(async () => search.focus());
      await typeInto(search, query);
      await typeInto(previewSearch, query);
      identify(label);
    }
    await typeInto(previewSearch, '');
    await act(async () => search.focus());
    await typeInto(search, stale);
    expect(active()).toBeNull();
    await typeInto(search, '');
    identify(label);
  };
  const choose = (mode: string) => chooseOption(field(c, 'Who can build it?')!.querySelector('select')!, mode);
  const press = (label: string) => click(buttonByText(c.querySelector('.editor')!, label)!);

  identify('World wonder');
  await find('World wonder', 'national wonder');
  await choose('everyone');
  identify('World wonder');
  await press('Cancel');
  identify('World wonder');
  await choose('everyone');
  await press('Apply change');
  await find('Building', 'world wonder');

  // Everyone → National is an immediate edit. Leaving a special mode needs Apply.
  await choose('national');
  await find('National wonder', 'world wonder');
  for (const [mode, previous, next] of [
    ['freeOnly', 'National wonder', 'Free building'],
    ['unique', 'Free building', 'Unique building'],
    ['wonder', 'Unique building', 'World wonder'],
  ] as const) {
    await choose(mode);
    identify(previous);
    await press('Cancel');
    identify(previous);
    await choose(mode);
    await press('Apply change');
    await find(next, previous.toLowerCase());
  }
});

describe('National wonder', () => {
  it('is a fourth choice; it caps the class at one per civilization', async () => {
    const { c, saveProject } = await mount([building('Hall of Heroes', 'BUILDING_BARRACKS')], 'Hall of Heroes');
    const who = field(c, 'Who can build it?')!.querySelector('select') as HTMLSelectElement;
    expect(Array.from(who.options).map((o) => o.textContent)).toContain('National wonder (one per civilization)');
    await chooseOption(who, 'national');
    expect(field(c, 'Who can build it?')!.textContent).toMatch(/Each player can build one/);
    const b = await saved(saveProject);
    expect(b.ext.availability).toEqual({ mode: 'national' });

    const p = projectOf(b);
    const sql = generateMod(p).files.find((f) => f.path.startsWith('SQL/Building_'))!.content as string;
    expect(sql).toMatch(/one per civilization: a National Wonder/);
    expect(generateMod(p).explain.find((e) => e.title.includes('Hall of Heroes'))!.details).toContain('National wonder: each civilization can build one.');
  });

  it.each(['BUILDING_HEROIC_EPIC', 'BUILDING_PYRAMID'])('Everyone drops the inherited cap on %s', async (base) => {
    const { c } = await mount([building('Epic Two', base)], 'Epic Two');
    expect(field(c, 'Who can build it?')!.textContent).toContain('no world, team or player limit');
  });

  it('previews a change from a world wonder to a replacement and lets the author cancel', async () => {
    const b = building('Otter Dam', 'BUILDING_WATERMILL');
    b.ext.availability = { mode: 'wonder' };
    b.columns.River = 1;
    b.assets.wonderSplash = 'river';
    b.assets.wonderAudio = 'speech';
    const civ = newCivilization('Cloudland');
    const { c, saveProject } = await mount([b, civ], b.name);
    const who = field(c, 'Who can build it?')!.querySelector('select')!;
    await chooseOption(who, 'unique');
    expect(c.querySelector('.editor')!.textContent).toMatch(/Cloudland.*Water Mill/);
    expect(c.querySelector('.editor')!.textContent).toContain('recording stays attached and blocks export');
    expect(c.querySelector('.editor')!.textContent).toContain('picture stays attached');
    // A clean project stays clean even when a save is explicitly requested during the preview.
    await act(async () => {
      window.dispatchEvent(new KeyboardEvent('keydown', { key: 's', ctrlKey: true, bubbles: true }));
      await new Promise((r) => setTimeout(r, 20));
    });
    expect(saveProject).not.toHaveBeenCalled();
    await click(buttonByText(c.querySelector('.editor')!, /^Cancel$/)!);
    expect(who.value).toBe('wonder');
    await chooseOption(who, 'unique');
    await click(buttonByText(c, /^Apply change$/)!);
    expect(await saved(saveProject)).toMatchObject({ id: b.id, columns: { River: 1 }, assets: b.assets, ext: { availability: { mode: 'unique', civilizationComponentId: civ.id } } });
  });

  it('names both owners and prevents a duplicate replacement before moving', async () => {
    const old = newCivilization('Mora');
    const next = newCivilization('Mora Reed');
    const market = building('Exchange', 'BUILDING_MARKET');
    const rival = building('Trading Post', 'BUILDING_MARKET');
    market.ext.availability = { mode: 'unique', civilizationComponentId: old.id };
    rival.ext.availability = { mode: 'unique', civilizationComponentId: next.id };
    const { c } = await mount([market, old, next, rival], market.name);
    await chooseOption(field(c, 'Civilization')!.querySelector('select')!, next.id);
    const editor = c.querySelector('.editor')!;
    expect(editor.textContent).toContain('For Mora, it replaces Market');
    expect(editor.textContent).toContain('For Mora Reed, it replaces Market');
    expect(editor.textContent).toContain('“Trading Post” already replaces');
    expect(buttonByText(editor, 'Apply change')!.disabled).toBe(true);
    await click(buttonByText(editor, 'Cancel')!);
    expect(field(c, 'Civilization')!.querySelector('select')!.value).toBe(old.id);
  });

  it('a validation error names a mode the app does not know', () => {
    const b = building('Odd', 'BUILDING_MONUMENT');
    (b.ext as unknown as { availability: { mode: string } }).availability = { mode: 'galactic' };
    expect(validateProject(projectOf(b)).some((i) => i.field === 'ext.availability' && /National wonder/.test(i.message))).toBe(true);
  });
});

describe('percent bonus to the city’s yields (Market +25% Gold)', () => {
  it('the keeps list shows it; Remove deletes the row in the game database', async () => {
    const { c, saveProject } = await mount([building('Grand Bazaar', 'BUILDING_MARKET')], 'Grand Bazaar');
    expect(keepLine(c, '+25% Gold in this city')).toBeTruthy();
    await click(buttonByText(keepLine(c, '+25% Gold in this city')!, 'Remove')!);
    const b = await saved(saveProject);
    expect(b.lists).toEqual({ Building_YieldModifiers: { removed: [{ YieldType: 'YIELD_GOLD' }] } });
  });

  it('Change opens What it gives on the Gold box, which says Keep (25); typing 30 replaces the row', async () => {
    const { c, saveProject } = await mount([building('Grand Bazaar', 'BUILDING_MARKET')], 'Grand Bazaar');
    await click(buttonByText(keepLine(c, '+25% Gold in this city')!, 'Change')!);
    await wait(150);
    expect(selectedTab(c)).toMatch(/^What it gives/);
    const gold = anchorInput(c, 'Building_YieldModifiers.YIELD_GOLD') as HTMLInputElement;
    expect(gold.placeholder).toBe('Keep (25)');
    expect(document.activeElement).toBe(gold);
    await set(gold, '30');
    const b = await saved(saveProject);
    expect(b.lists?.Building_YieldModifiers).toEqual({ added: [{ YieldType: 'YIELD_GOLD', Yield: 30 }] });
  });

  it('keyedAmounts and keyedAmountsEdit are inverses (0 removes, blank leaves)', () => {
    const edit = keyedAmountsEdit({ YIELD_GOLD: 30, YIELD_SCIENCE: 0, YIELD_FOOD: null }, 'YieldType', 'Yield');
    expect(edit).toEqual({ added: [{ YieldType: 'YIELD_GOLD', Yield: 30 }], removed: [{ YieldType: 'YIELD_SCIENCE' }] });
    expect(keyedAmounts(edit, 'YieldType', 'Yield')).toEqual({ YIELD_GOLD: 30, YIELD_SCIENCE: 0 });
    expect(keyedAmountsEdit({}, 'YieldType', 'Yield')).toBeUndefined();
  });
});

describe('Military and defence', () => {
  it('Barracks: the Land box says Keep (15); 20 replaces it, 0 on Sea removes it', async () => {
    const { c, saveProject } = await mount([building('Drill Yard', 'BUILDING_BARRACKS')], 'Drill Yard');
    await tab(c, 'Military and defence');
    const land = anchorInput(c, 'Building_DomainFreeExperiences.DOMAIN_LAND') as HTMLInputElement;
    expect(land.placeholder).toBe('Keep (15)');
    await set(land, '20');
    await set(anchorInput(c, 'Building_DomainFreeExperiences.DOMAIN_SEA') as HTMLInputElement, '0');
    expect(c.textContent).toMatch(/0 removes Barracks’ amount for sea units\./);
    const b = await saved(saveProject);
    expect(b.lists?.Building_DomainFreeExperiences).toEqual({ added: [{ DomainType: 'DOMAIN_LAND', Experience: 20 }], removed: [{ DomainType: 'DOMAIN_SEA' }] });
  });

  it('Stable: Change on "Builds Mounted units 15% faster" copies the row and opens Military and defence', async () => {
    const { c, saveProject } = await mount([building('Horse Yard', 'BUILDING_STABLE')], 'Horse Yard');
    // Seven lines: the list starts folded.
    await openFold(c, 'What it keeps from Stable');
    await click(buttonByText(keepLine(c, 'Builds Mounted units 15% faster')!, 'Change')!);
    await wait(150);
    expect(selectedTab(c)).toMatch(/^Military and defence/);
    expect(c.querySelector('[data-field="Building_UnitCombatProductionModifiers#0"]')).toBeTruthy();
    const b = await saved(saveProject);
    expect(b.lists?.Building_UnitCombatProductionModifiers).toEqual({ added: [{ UnitCombatType: 'UNITCOMBAT_MOUNTED', Modifier: 15 }] });
  });
});

describe('Where and when', () => {
  it('Factory: "Uses 1 Coal" is listed; Change edits it under Uses a strategic resource', async () => {
    const { c, saveProject } = await mount([building('Steam Mill', 'BUILDING_FACTORY')], 'Steam Mill');
    await click(buttonByText(keepLine(c, 'Uses 1 Coal')!, 'Change')!);
    await wait(150);
    expect(selectedTab(c)).toMatch(/^Where and when/);
    const row = c.querySelector('[data-field="Building_ResourceQuantityRequirements#0"]')!;
    const inputs = row.querySelectorAll('input');
    await set(inputs[inputs.length - 1] as HTMLInputElement, '2');
    const b = await saved(saveProject);
    expect(b.lists?.Building_ResourceQuantityRequirements).toEqual({ added: [{ ResourceType: 'RESOURCE_COAL', Cost: 2 }] });
  });

  it('Needs this building in every city writes -1, the only number the game uses', async () => {
    const { c, saveProject } = await mount([building('Grand Archive', 'BUILDING_MONUMENT')], 'Grand Archive');
    await tab(c, 'Where and when');
    const box = c.querySelector('[data-field="Building_PrereqBuildingClasses"]')!;
    const input = box.querySelector('.fc-combobox input') as HTMLInputElement;
    await typeInto(input, 'Library');
    const item = Array.from(box.querySelectorAll<HTMLElement>('.fc-picker-list .rj-item')).find((o) => o.textContent === 'Library')!;
    expect(item).toBeTruthy();
    await act(async () => {
      item.dispatchEvent(new MouseEvent('click', { bubbles: true }));
      item.dispatchEvent(new MouseEvent('click', { bubbles: true }));
    });
    expect(box.textContent).toMatch(/Library in every city/);
    const b = await saved(saveProject);
    expect(b.lists?.Building_PrereqBuildingClasses).toEqual({ added: [{ BuildingClassType: 'BUILDINGCLASS_LIBRARY', NumBuildingNeeded: -1 }] });
    expect(generateMod(projectOf(b)).explain.find((e) => e.title.includes('Grand Archive'))!.details.join(' ')).toMatch(/Needs this building in every city: a Library/);
  });

  it('a world wonder says beside its gold price that wonders cannot be bought', async () => {
    const w = newWonder('Sky Garden');
    const { c } = await mount([w], 'Sky Garden');
    await tab(c, 'Where and when');
    const fold = await openFold(c, 'Buying it');
    expect(fold.textContent).toMatch(/World wonders cannot be bought with gold/);
  });
});

describe('What it gives: per-citizen yields', () => {
  it('Library: the Science box says Keep (2); 3 citizens stores 33 hundredths', async () => {
    const { c, saveProject } = await mount([building('Reading Room', 'BUILDING_LIBRARY')], 'Reading Room');
    await tab(c, 'What it gives');
    await openFold(c, 'More yields');
    const sci = anchorInput(c, 'Building_YieldChangesPerPop.YIELD_SCIENCE') as HTMLInputElement;
    expect(sci.placeholder).toBe('Keep (2)');
    await set(sci, '3');
    const b = await saved(saveProject);
    expect(b.lists?.Building_YieldChangesPerPop).toEqual({ added: [{ YieldType: 'YIELD_SCIENCE', Yield: 33 }] });
  });
});

describe('Wonder quote', () => {
  it('is shown for wonders and written as its own text key', async () => {
    const { c, saveProject } = await mount([newWonder('Sky Garden')], 'Sky Garden');
    await tab(c, 'Text, art and sound');
    const box = field(c, 'Wonder quote')!.querySelector('textarea') as HTMLTextAreaElement;
    await act(async () => {
      Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype, 'value')!.set!.call(box, '“Gardens in the sky.”');
      box.dispatchEvent(new Event('input', { bubbles: true }));
    });
    const b = await saved(saveProject);
    expect(textOf(b, 'Quote')).toBe('“Gardens in the sky.”');
    const mod = generateMod(projectOf(b));
    const sql = mod.files.find((f) => f.path.startsWith('SQL/Building_'))!.content as string;
    expect(sql).toMatch(/Quote/);
    expect(mod.files.some((f) => typeof f.content === 'string' && f.content.includes('Gardens in the sky.'))).toBe(true);
  });

  it('is not offered on an ordinary building', async () => {
    const { c } = await mount([building('Shed', 'BUILDING_MONUMENT')], 'Shed');
    await tab(c, 'Text, art and sound');
    expect(field(c, 'Wonder quote')).toBeUndefined();
  });
});
