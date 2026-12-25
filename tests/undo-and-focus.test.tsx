// @vitest-environment jsdom
/**
 * What a choice takes out: anything of the user's counts (lines to remove, "Remove every entry"), its Undo puts back what
 * was there before the choice, and nothing typed since is overwritten. And a button that goes when pressed leaves the
 * keyboard somewhere useful.
 */
import { afterEach, describe, expect, it, vi } from 'vitest';
import { act } from 'react';
import { newCivilization, newGameSpeed, newGreatWork, newImprovement, newOtherModList, newProject, newResource, newTechnology, newTweak } from '../src/core/factory';
import { exampleParts, EXAMPLE_PROJECTS } from '../src/core/examples';
import { NAME_LETTERS, nameProblem, safeName } from '../src/core/packFiles';
import type { CivilizationComponent, ImprovementComponent, ModComponent, ModProject, OtherModListComponent, TweakComponent, TweakTarget } from '../src/core/types';
import { tweakContents } from '../src/renderer/src/editors/hooks/tweakContents';
import { listHoldsSomething, putBack, stillAsLeft } from '../src/renderer/src/editors/shared/undoing';
import { buttonByText, chooseOption, click, mountApp, typeInto, unmountAll, wait } from './support/renderer';
import { editorTabs, field, mountOn, savedComponent } from './support/clonedEditor';
import { NEEDED_MOD_RULE } from './support/otherMod';

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
afterEach(unmountAll);

const editor = (c: HTMLElement) => c.querySelector<HTMLElement>('.editor')!;
const dialog = () => document.querySelector('dialog');
const undoButton = (c: HTMLElement) => buttonByText(editor(c), /^Undo/);
const change = (area: TweakTarget, existing: string, name: string, more: Partial<TweakComponent> = {}): TweakComponent => ({ ...newTweak(name), area, row: { existing }, ...more });
const press = async (b: HTMLElement) => {
  await act(async () => b.focus());
  await click(b);
  await wait(60);
};
const openTabWith = async (c: HTMLElement, key: string) => {
  for (const t of editorTabs(c)) {
    if (field(c, key)) return;
    await click(t);
  }
  expect(field(c, key), key).not.toBeNull();
};
const pick = async (c: HTMLElement, key: string, re: RegExp) => {
  const input = [...field(c, key)!.querySelectorAll<HTMLInputElement>('[role=combobox]')].at(-1)!;
  await act(async () => input.blur());
  await act(async () => { input.focus(); input.click(); });
  const o = [...input.closest('.fc-combobox')!.querySelectorAll('[role=option]')].find((x) => re.test(x.textContent ?? ''))!;
  await act(async () => void o.dispatchEvent(new MouseEvent('click', { bubbles: true, cancelable: true })));
};
const openTarget = (c: HTMLElement) => click([...c.querySelectorAll('.editor summary')].find((s) => /Change target/.test(s.textContent ?? ''))!);
/** The focus is on a control or heading of the open editor, not on the page. */
const focusKept = (c: HTMLElement) => {
  const el = document.activeElement!;
  expect(el.isConnected && el !== document.body && c.contains(el), el.outerHTML.slice(0, 80)).toBe(true);
};

const SEASONS = {
  ...NEEDED_MOD_RULE, title: 'Seasons',
  learned: {
    version: 1, columns: [], unread: [],
    tables: [
      ...['FixtureOne', 'FixtureTwo'].map((table) => ({ table, columns: [{ table, column: 'Words', kind: 'text' as const }] })),
      { table: 'FixtureSpeeds', columns: [{ table: 'FixtureSpeeds', column: 'GameSpeedType', kind: 'text' as const, references: { table: 'GameSpeeds', column: 'Type' } }, { table: 'FixtureSpeeds', column: 'Words', kind: 'text' as const }] },
    ],
  },
} as never as { id: string };
async function withSeasons(component: ModComponent) {
  const p = newProject('P', 'T');
  p.properties.modRelationships = [SEASONS as never];
  p.components.push(component);
  const saveProject = vi.fn<(dir: string, x: ModProject) => Promise<void>>(() => Promise.resolve());
  const c = await mountApp(p, { saveProject });
  await click(buttonByText(c.querySelector('.fc-side')!, new RegExp(component.name))!);
  return { c, saveProject };
}

describe('the rule every Undo goes by', () => {
  it('lines to remove, “Remove every entry” and an order are the user’s too', () => {
    for (const edit of [{ added: [{ A: 1 }] }, { removed: [{ A: 1 }] }, { removedAll: true as const }, { order: [{ A: 1 }] }]) expect(listHoldsSomething(edit), JSON.stringify(edit)).toBe(true);
    for (const edit of [undefined, {}, { added: [], removed: [] }]) expect(listHoldsSomething(edit)).toBe(false);
    expect(tweakContents(change('unit', 'UNIT_WARRIOR', 'x', { lists: { Fixture: { removedAll: true } } }))).toHaveLength(1);
  });

  it('puts back only what the choice changed and nobody has changed since', () => {
    const was = { a: 1, b: 2, c: 3, gone: 'x' };
    const left = { a: 9, b: 9, c: 3, added: true };
    expect(putBack<Record<string, unknown>>(was, left, { ...left, b: 5, c: 7 })).toEqual({ a: 1, b: 5, c: 7, gone: 'x' });
    expect(stillAsLeft(was, left, { ...left, b: 5 })).toEqual(['a', 'gone', 'added']);
  });
});

describe('Undo puts back what was there before the choice', () => {
  it('a rule emptied key by key comes back as it was when its box was entered', async () => {
    const { c, saveProject } = await mountOn([change('defines', '', 'Game rules', { columns: { GOLDEN_AGE_LENGTH: 25 } })], 'Game rules');
    const box = () => field(c, 'GOLDEN_AGE_LENGTH')!.querySelector('input')!;
    const empty = async (...keys: string[]) => {
      await act(async () => { box().focus(); box().click(); });
      for (const k of keys) await typeInto(box(), k);
      await act(async () => box().blur());
    };
    await empty('2', '');
    expect(c.textContent).toMatch(/is cleared\. It was 25\./);
    // Typing one from blank and emptying it again loses nothing, so the 25 stays on offer.
    await empty('7', '');
    await click(c.querySelector('[aria-label^="Undo clearing"]')!);
    expect((await savedComponent(saveProject, 'Game rules')).columns).toEqual({ GOLDEN_AGE_LENGTH: 25 });
  });

  it('a change that still has the name 0.6.0 gave it is named after its new item; one its author named keeps its name', async () => {
    for (const [name, after] of [["Satrap's Court — Persia's unique Bank changes", 'Granary changes'], ['Cheaper courts', 'Cheaper courts']] as const) {
      const { c, saveProject } = await mountOn([change('building', 'BUILDING_SATRAPS_COURT', name)], name.slice(0, 6));
      await openTarget(c);
      await pick(c, 'row', /^Granary/);
      expect(await savedComponent(saveProject, after)).toMatchObject({ row: { existing: 'BUILDING_GRANARY' }, name: after });
      await unmountAll();
    }
  });

  it('rules cleared one after the other keep one line over the rules, the earlier ones in a fold, each to be undone', async () => {
    const columns = { GOLDEN_AGE_LENGTH: 25, BASE_CITY_GROWTH_THRESHOLD: 20, CITY_GROWTH_MULTIPLIER: 9 };
    const { c, saveProject } = await mountOn([change('defines', '', 'Game rules', { columns })], 'Game rules');
    for (const name of Object.keys(columns)) {
      const box = field(c, name)!.querySelector('input')!;
      await act(async () => { box.focus(); box.click(); });
      await typeInto(box, '');
      await act(async () => box.blur());
    }
    const offers = () => [...c.querySelectorAll<HTMLElement>('[aria-label^="Undo clearing"]')];
    expect(offers()).toHaveLength(1);
    expect(offers()[0]!.closest('p')!.textContent).toMatch(/It was 9\./);
    const fold = [...c.querySelectorAll('details')].find((d) => /^2 rules cleared earlier/.test(d.textContent ?? ''))!;
    expect(fold.open).toBe(false);
    await act(async () => { fold.open = true; fold.dispatchEvent(new Event('toggle')); });
    expect(offers().map((o) => /It was (\d+)/.exec(o.closest('p')!.textContent!)![1])).toEqual(['9', '20', '25']);
    await click(offers()[2]!);
    await click(offers()[0]!);
    expect(offers()).toHaveLength(1);
    expect(c.textContent).not.toContain('cleared earlier');
    expect((await savedComponent(saveProject, 'Game rules')).columns).toMatchObject({ GOLDEN_AGE_LENGTH: 25, CITY_GROWTH_MULTIPLIER: 9 });
  });

  it('another mod’s list with only lines to remove', async () => {
    const list = newOtherModList('Extras') as OtherModListComponent;
    list.ext = { mod: SEASONS.id, table: 'FixtureOne' };
    list.lists = { FixtureOne: { added: [{ Words: 'Spring' }], removed: [{ Words: 'Winter' }, { Words: 'Summer' }] } };
    const { c, saveProject } = await withSeasons(list);
    const select = () => field(c, 'ext.table')!.querySelector('select')!;
    await chooseOption(select(), [...select().options].find((o) => /two/i.test(o.textContent ?? ''))!.value);
    expect(field(c, 'ext.table')!.textContent).toMatch(/The 3 entries you had/);
    await click(undoButton(c)!);
    expect((await savedComponent(saveProject, 'Extras')).lists).toEqual(list.lists);
  });

  it('“Remove every entry” is asked about before the area is changed, and comes back', async () => {
    const lists = { FixtureSpeeds: { removedAll: true as const } };
    const { c, saveProject } = await withSeasons(change('gameSpeed', 'GAMESPEED_QUICK', 'Mine', { lists }));
    await openTarget(c);
    await pick(c, 'area', /uilding/);
    expect(dialog()?.textContent).toMatch(/changes to 1 list/);
    await click(buttonByText(dialog()!, 'Change area')!);
    await click(undoButton(c)!);
    expect(await savedComponent(saveProject, 'Mine')).toMatchObject({ area: 'gameSpeed', lists });
  });

  it('a change moved to another row: a name typed since stays', async () => {
    const { c, saveProject } = await mountOn([change('unit', 'UNIT_WARRIOR', 'Mine', { columns: { Combat: 9 } })], 'Mine');
    await openTarget(c);
    await pick(c, 'row', /^Archer/);
    await click(buttonByText(dialog()!, 'Change target')!);
    await typeInto(field(c, 'name')!.querySelector('input')!, 'Better archers');
    await click(undoButton(c)!);
    expect(await savedComponent(saveProject, 'Better archers')).toMatchObject({ row: { existing: 'UNIT_WARRIOR' }, columns: { Combat: 9 } });
  });

  it('a change moved, emptied and pointed at another area: no way back to a row of the old area', async () => {
    const { c } = await mountOn([change('unit', 'UNIT_WARRIOR', 'Mine', { columns: { Combat: 9 } })], 'Mine');
    await openTarget(c);
    await pick(c, 'row', /^Archer/);
    await click(buttonByText(dialog()!, 'Change target')!);
    expect(undoButton(c)).toBeDefined();
    await openTabWith(c, 'Combat');
    await typeInto(field(c, 'Combat')!.querySelector('input')!, '');
    await pick(c, 'area', /uilding/);
    expect(dialog()).toBeNull();
    expect(undoButton(c)).toBeUndefined();
  });

  it('an improvement’s own lists: one changed since stays, the others come back', async () => {
    const own = {
      Improvement_ValidTerrains: { added: [{ TerrainType: 'TERRAIN_SNOW' }] },
      Improvement_Yields: { added: [{ YieldType: 'YIELD_GOLD', Yield: 4 }] },
    };
    const paddy = { ...newImprovement('Paddy'), row: { new: 'IMPROVEMENT_FARM' }, lists: own, columns: { HillsMakesValid: 0 } } as ImprovementComponent;
    const { c, saveProject } = await mountOn([paddy], 'Paddy');
    await press(buttonByText(editor(c), /^Use .* terrains, features, resources and yields/)!);
    await press(buttonByText(dialog()!, 'Replace lists')!);
    expect(document.activeElement).toBe(undoButton(c));
    await click(editor(c).querySelector('[data-field="Improvement_ValidTerrains"] button[aria-label^="Remove"]')!);
    expect(editor(c).textContent).toMatch(/Replaced its yields/);
    await click(undoButton(c)!);
    const now = await savedComponent<ImprovementComponent>(saveProject, 'Paddy');
    expect(now.lists?.Improvement_Yields).toEqual(own.Improvement_Yields);
    expect(now.lists?.Improvement_ValidTerrains).not.toEqual(own.Improvement_ValidTerrains);
  });

  it('kinds of land picked for a start stay on offer through other choices, and neither pick is lost', async () => {
    const civ = { ...newCivilization('Rome Two'), lists: { Civilization_Start_Region_Priority: { added: [{ RegionType: 'REGION_DESERT' }] } } } as CivilizationComponent;
    const { c, saveProject } = await mountOn([civ], 'Rome Two');
    await openTabWith(c, 'startBias');
    const radio = (value: string) => field(c, 'startBias')!.querySelector<HTMLInputElement>(`input[value="${value}"]`)!;
    for (const v of ['By a river', 'On the coast', 'No preference']) await click(radio(v));
    expect(undoButton(c)!.textContent).toMatch(/prefers a kind of land/);
    await click(radio('Prefers a kind of land'));
    expect((await savedComponent(saveProject, 'Rome Two')).lists?.Civilization_Start_Region_Priority?.added).toEqual([{ RegionType: 'REGION_DESERT' }]);
  });

  it('a great work’s boxes stay on offer through other kinds', async () => {
    const work = { ...newGreatWork('Dig'), columns: { GreatWorkClassType: 'GREAT_WORK_ARTIFACT', EraType: 'ERA_ANCIENT' } } as ModComponent;
    const { c, saveProject } = await mountOn([work], 'Dig');
    await openTabWith(c, 'GreatWorkClassType');
    const card = (label: string) => field(c, 'GreatWorkClassType')!.querySelector<HTMLInputElement>(`input[aria-label="${label}"]`)!;
    const labels = [...field(c, 'GreatWorkClassType')!.querySelectorAll('input')].map((i) => i.getAttribute('aria-label')!);
    for (const l of labels.filter((x) => !/artifact/i.test(x))) await click(card(l));
    await click(undoButton(c)!);
    expect((await savedComponent(saveProject, 'Dig')).columns).toMatchObject({ GreatWorkClassType: 'GREAT_WORK_ARTIFACT', EraType: 'ERA_ANCIENT' });
  });

  it('a build time comes back with worker turns, whichever button brings them back', async () => {
    const paddy = { ...newImprovement('Paddy'), ext: { ...newImprovement('x').ext, buildTime: 700, buildStyle: 'worker', builderUnits: ['UNIT_WORKER'] } } as ImprovementComponent;
    const { c, saveProject } = await mountOn([paddy], 'Paddy');
    await openTabWith(c, 'ext.buildStyle');
    const radio = (value: string) => field(c, 'ext.buildStyle')!.querySelector<HTMLInputElement>(`input[value="${value}"]`)!;
    await click(radio('Built the way the Academy is built'));
    await click(radio('A worker spends turns on it'));
    expect((await savedComponent<ImprovementComponent>(saveProject, 'Paddy')).ext.buildTime).toBe(700);
    await click(radio('Built the way the Academy is built'));
    await click(buttonByText(field(c, 'ext.buildStyle')!, 'Decide from who builds it')!);
    expect((await savedComponent<ImprovementComponent>(saveProject, 'Paddy')).ext).toMatchObject({ buildTime: 700, buildStyle: null });
  });

  it('removing an empty rule about another mod does not take back the offer of the last one', async () => {
    const p = newProject('P', 'T');
    p.properties.modRelationships = [{ relation: 'dependency', target: 'mod', id: 'id-One', title: 'One' }];
    const c = await mountApp(p);
    await click(c.querySelector('[aria-label="Remove rule 1"]')!);
    await click(buttonByText(c, 'Add a rule')!);
    await click(c.querySelector('[aria-label="Remove rule 1"]')!);
    expect(c.textContent).toMatch(/Removed the rule about One\./);
  });
});

describe('a button that goes when pressed leaves focus in the editor', () => {
  it('making a game item need a technology opens it at its heading', async () => {
    const { c } = await mountOn([newTechnology('Lore')], 'Lore');
    await openTabWith(c, 'makeNeed');
    await pick(c, 'makeNeed', /^Warrior/);
    await press(buttonByText(field(c, 'makeNeed')!, 'Make it need this technology')!);
    expect(document.activeElement).toBe(document.getElementById('editor-heading'));
  });

  it('the era’s cost and a free spot', async () => {
    const lore = newTechnology('Lore');
    const { c } = await mountOn([{ ...lore, columns: { ...lore.columns, Cost: 1, GridX: 0, GridY: 5 } } as ModComponent], 'Lore');
    await openTabWith(c, 'Cost');
    await press(buttonByText(field(c, 'Cost')!, /^Use .* cost/)!);
    expect(document.activeElement).toBe(field(c, 'Cost')!.querySelector('input'));
    await openTabWith(c, 'GridX');
    await press(buttonByText(editor(c), 'Move to a free spot')!);
    expect(document.activeElement).toBe(field(c, 'GridX')!.querySelector('input'));
  });

  it('an improvement’s lists taken where nothing of its own was replaced', async () => {
    const { c } = await mountOn([{ ...newImprovement('Paddy'), row: { new: 'IMPROVEMENT_FARM' } } as ModComponent], 'Paddy');
    await press(buttonByText(editor(c), /^Use .* terrains, features, resources and yields/)!);
    focusKept(c);
  });

  it('the last extra improvement of a resource', async () => {
    const lists = { Improvement_ResourceTypes: { added: ['IMPROVEMENT_FARM', 'IMPROVEMENT_CAMP'].map((ImprovementType) => ({ ImprovementType, ResourceMakesValid: 1, ResourceTrade: 1 })) } };
    const { c } = await mountOn([{ ...newResource('Tar'), row: { new: 'RESOURCE_IRON' }, lists } as ModComponent], 'Tar');
    await openTabWith(c, 'connectedBy');
    await press(editor(c).querySelector<HTMLElement>('.change-row > button[aria-label^="Remove"]')!);
    expect(editor(c).querySelector('.change-row > button[aria-label^="Remove"]')).toBeNull();
    focusKept(c);
  });

  it('every step of a calendar, then going back to the base’s', async () => {
    const { c } = await mountOn([newGameSpeed('Brisk')], 'Brisk');
    await openTabWith(c, 'GameSpeed_Turns');
    const removes = () => [...editor(c).querySelectorAll<HTMLElement>('button[aria-label^="Remove step"]')];
    expect(removes().length).toBeGreaterThan(1);
    while (removes().length) {
      await press(removes()[0]!);
      focusKept(c);
    }
    expect(document.activeElement!.textContent).toBe('Add a step');
    await press(buttonByText(editor(c), /^Use the calendar of/)!);
    focusKept(c);
  });

  it('“Remove every entry” and “Keep them after all” hand over to each other', async () => {
    const { c } = await withSeasons(change('gameSpeed', 'GAMESPEED_QUICK', 'Mine'));
    await click(editorTabs(c).find((t) => /^From/.test(t.textContent ?? ''))!);
    await press(buttonByText(editor(c), /^Remove every entry/)!);
    expect(document.activeElement!.textContent).toBe('Keep them after all');
    await press(document.activeElement as HTMLElement);
    expect(document.activeElement!.textContent).toMatch(/^Remove every entry/);
  });
});

describe('“Show all” goes when pressed', () => {
  it('focus lands on the first result it showed', async () => {
    const c = await mountApp(newProject('P', 'T'));
    await click(buttonByText(c.querySelector('.fc-side')!, 'Add to your mod')!);
    await typeInto(c.querySelector<HTMLInputElement>('#main .fc-add-search input[type=search]')!, 'gold');
    const shown = () => [...c.querySelectorAll('#main .fc-add-results button')];
    const before = shown().length;
    await press(buttonByText(c.querySelector('#main')!, /^Show all .* results/)!);
    expect(shown().length).toBeGreaterThan(before);
    expect(document.activeElement).toBe(shown()[before]);
  });
});

describe('a project opened while a folder is being chosen', () => {
  it('an example still puts its parts in the project it made', async () => {
    let offered: (() => void) | undefined;
    let chosen: ((r: { projectDir: string; project: ModProject }) => void) | undefined;
    const initialProject = vi.fn().mockResolvedValueOnce(null).mockResolvedValue({ projectDir: '/other', project: newProject('Other', 'T') });
    let n = 0;
    const saveMedia = vi.fn((_dir: string, name: string) => Promise.resolve({ id: `a${++n}`, fileName: `${n}.png`, originalName: name, width: 256, height: 256 }));
    const c = await mountApp(null, {
      saveMedia,
      initialProject,
      onProjectOffered: (h) => { offered = h; return () => undefined; },
      createProject: () => new Promise((resolve) => { chosen = resolve; }),
    });
    const slug = EXAMPLE_PROJECTS[0]!.slug;
    await click(c.querySelector(`[data-example="${slug}"] button:not(.rj-help)`)!);
    await click(buttonByText(c.querySelector('dialog')!, 'Create project')!);
    await wait(10);
    await act(async () => offered!());
    await wait(30);
    expect(c.querySelector('.fc-project')?.textContent).toBe('Other');
    await act(async () => chosen!({ projectDir: '/new', project: newProject('New', 'T') }));
    const rows = () => c.querySelectorAll('#component-rows .fc-nav').length;
    for (let i = 0; i < 80 && rows() === 0; i++) await wait(50);
    expect(rows()).toBe(exampleParts(slug)!.components.length);
  });
});

it('a file’s name: what is wrong with it is told apart', () => {
  expect(['con.lua', 'com1.xml', `${'a'.repeat(NAME_LETTERS + 1)}.lua`, 'é.lua', 'a.exe', `${'a'.repeat(NAME_LETTERS)}.lua`, 'a.b.lua'].map(nameProblem))
    .toEqual(['reserved', 'reserved', 'long', 'characters', 'kind', null, null]);
  expect(safeName('con.lua')).toBe(false);
});
