// @vitest-environment jsdom
/**
 * One press that writes over several values at once offers to put them back: a difficulty's bonuses, a game speed's
 * percents and calendar, a technology's cost and place, a text's translations, a civilization's colours, a picture, a
 * recording, a batch over a list, a map's details and a rule about another mod. What was changed since stays.
 */
import { afterEach, describe, expect, it } from 'vitest';
import { act, useState } from 'react';
import { newCivilization, newGameSpeed, newHandicap, newProject, newTechnology, newWonder, newUnit } from '../src/core/factory';
import type { CivilizationComponent, ModComponent, ModProject, ModRelationship, TechnologyComponent, UnitComponent } from '../src/core/types';
import { MapOptions } from '../src/renderer/src/MapOptions';
import { newMapPack, type MapPack } from '../src/core/mapPacks';
import { buttonByText, click, mountApp, openFoldsAround, render, typeInto, unmountAll, wait } from './support/renderer';
import { editorTabs, field, mountOn, pickOption, savedComponent } from './support/clonedEditor';

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
afterEach(unmountAll);

const press = async (b: HTMLElement) => { b.focus(); await click(b); await wait(60); };
const undo = (root: ParentNode) => buttonByText(root, /^Undo/);
const openTab = async (c: HTMLElement, key: string) => {
  for (const t of editorTabs(c)) {
    if (field(c, key)) return;
    await click(t);
  }
  expect(field(c, key), key).not.toBeNull();
};
/** The press went, and focus is still in the page. */
const undoIt = async (root: ParentNode) => {
  await press(undo(root)!);
  expect(undo(root)).toBeUndefined();
  expect(document.activeElement).not.toBe(document.body);
};

describe('a difficulty', () => {
  it('“Copy its bonuses”: Undo puts back what was typed and the technologies, on another tab and back too', async () => {
    const mine = { ...newHandicap('Mine'), columns: { AIGrowthPercent: 77, StartingGold: 5 }, lists: { HandicapInfo_AIFreeTechs: { added: [{ TechType: 'TECH_SAILING' }] } } } as ModComponent;
    const { c, saveProject } = await mountOn([mine], 'Mine');
    await pickOption(field(c, 'copyAi')!.querySelector<HTMLInputElement>('[role="combobox"]')!, 'Deity');
    await press(buttonByText(field(c, 'copyAi')!, /^Copy its/)!);
    expect((await savedComponent(saveProject, 'Mine')).columns.AIGrowthPercent).toBe(55);
    expect(field(c, 'copyAi')!.textContent).toMatch(/bonuses here are now those of Deity/);
    await click(editorTabs(c)[1]!);
    await click(editorTabs(c)[0]!);
    await undoIt(field(c, 'copyAi')!);
    const back = await savedComponent(saveProject, 'Mine');
    expect(back.columns).toEqual(mine.columns);
    expect(back.lists).toEqual(mine.lists);
  });

  it('a bonus typed after the copy stays as typed', async () => {
    const { c, saveProject } = await mountOn([{ ...newHandicap('Mine'), columns: { AIGrowthPercent: 77, AITrainPercent: 66 } } as ModComponent], 'Mine');
    await pickOption(field(c, 'copyAi')!.querySelector<HTMLInputElement>('[role="combobox"]')!, 'Deity');
    await press(buttonByText(field(c, 'copyAi')!, /^Copy its/)!);
    await openTab(c, 'AIGrowthPercent');
    await typeInto(field(c, 'AIGrowthPercent')!.querySelector('input')!, '42');
    await click(editorTabs(c)[0]!);
    await undoIt(field(c, 'copyAi')!);
    expect((await savedComponent(saveProject, 'Mine')).columns).toEqual({ AIGrowthPercent: 42, AITrainPercent: 66 });
  });
});

describe('a game speed', () => {
  it('“Set every pacing percent” and the calendar’s stretch', async () => {
    const { c, saveProject } = await mountOn([{ ...newGameSpeed('Slow'), columns: { TrainPercent: 150 } } as ModComponent], 'Slow');
    await typeInto(field(c, 'overallSpeed')!.querySelector('input')!, '300');
    await press(buttonByText(field(c, 'overallSpeed')!, /^Set every/)!);
    expect(Object.keys((await savedComponent(saveProject, 'Slow')).columns).length).toBeGreaterThan(5);
    await undoIt(field(c, 'overallSpeed')!);
    expect((await savedComponent(saveProject, 'Slow')).columns).toEqual({ TrainPercent: 150 });

    const box = () => field(c, 'GameSpeed_Turns')!;
    await typeInto(box().querySelector<HTMLInputElement>('input[aria-label="Turns of step 1"]')!, '99');
    const typed = (await savedComponent(saveProject, 'Slow')).lists;
    await typeInto(box().querySelector<HTMLInputElement>('input[aria-label="Total turns"]')!, '700');
    await press(buttonByText(box(), /keeping its months per turn/)!);
    expect((await savedComponent(saveProject, 'Slow')).lists).not.toEqual(typed);
    await undoIt(box());
    expect((await savedComponent(saveProject, 'Slow')).lists).toEqual(typed);
    await press(buttonByText(box(), /^Use the calendar of/)!);
    expect((await savedComponent(saveProject, 'Slow')).lists).toBeUndefined();
    await undoIt(box());
    expect((await savedComponent(saveProject, 'Slow')).lists).toEqual(typed);
  });
});

describe('a technology', () => {
  it('the era’s cost, and a free spot in the tree', async () => {
    const tech = { ...newTechnology('Lore') } as TechnologyComponent;
    tech.columns = { ...tech.columns, Cost: 99999, GridX: 0, GridY: 5 };
    const { c, saveProject } = await mountOn([tech], 'Lore');
    await openTab(c, 'Cost');
    await press(buttonByText(field(c, 'Cost')!, /^Use .* cost/)!);
    expect((await savedComponent(saveProject, 'Lore')).columns.Cost).not.toBe(99999);
    await undoIt(field(c, 'Cost')!);
    expect((await savedComponent(saveProject, 'Lore')).columns.Cost).toBe(99999);
    await openTab(c, 'GridX');
    await press(buttonByText(c, 'Move to a free spot')!);
    expect(c.textContent).toMatch(/It was at column 0, row 5\./);
    await press(buttonByText(c, 'Undo: put back its place')!);
    expect((await savedComponent(saveProject, 'Lore')).columns).toMatchObject({ GridX: 0, GridY: 5 });
  });
});

describe('a civilization’s colours', () => {
  it('copied from a game civilization, then your own again', async () => {
    const { c, saveProject } = await mountOn([newCivilization('Norden')], 'Norden');
    const colours = async () => { const { primaryColor, secondaryColor } = (await savedComponent<CivilizationComponent>(saveProject, 'Norden')).ext; return { primaryColor, secondaryColor }; };
    await openTab(c, 'ext.primaryColor');
    await typeInto(c.querySelector<HTMLInputElement>('[aria-label$="hex code"]')!, '#123456');
    const mine = await colours();
    const copy = [...c.querySelectorAll<HTMLElement>('.rj-field')].find((f) => f.querySelector('input[placeholder="Pick to copy"]'))!;
    const picker = copy.querySelector<HTMLInputElement>('[role=combobox]')!;
    await act(async () => { picker.focus(); picker.click(); });
    const labels = [...copy.querySelectorAll('[role=option]')].map((o) => o.textContent!);
    await pickOption(picker, labels[1]!);
    expect(await colours()).not.toEqual(mine);
    await undoIt(c.querySelector('[data-colours]')!);
    expect(await colours()).toEqual(mine);
  });
});

describe('one translation for all of a text’s places', () => {
  it('the others come back', async () => {
    const translations = [
      { key: 'TXT_KEY_UNIT_{ITEM}_HELP', of: 'A marksman.', words: { fr_FR: 'Allez' } },
      { key: 'TXT_KEY_UNIT_{ITEM}_STRATEGY', of: 'A marksman.', words: { fr_FR: 'Venez' } },
    ];
    const { c, saveProject } = await mountOn([{ ...newUnit('Ranger'), texts: { Help: 'A marksman.' }, translations } as UnitComponent], 'Ranger');
    await openTab(c, 'translations');
    const help = () => c.querySelector<HTMLElement>('[data-field="translations#TXT_KEY_UNIT_{ITEM}_HELP"]')!;
    await press(buttonByText(help(), /Use French “Venez” for all/)!);
    await undoIt(help());
    expect((await savedComponent<UnitComponent>(saveProject, 'Ranger')).translations).toEqual(translations);
  });
});

describe('languages ticked', () => {
  it('stay ticked when the tab, or the item, is left before a word is typed', async () => {
    const { c } = await mountOn([{ ...newUnit('Ranger'), texts: { Help: 'A marksman.' } } as UnitComponent, newUnit('Other')], 'Ranger');
    const french = () => [...c.querySelectorAll<HTMLLabelElement>('[data-field=translations] label.rj-check')].find((l) => l.textContent === 'French')!.querySelector('input')!;
    const go = async () => {
      if (!c.querySelector('[data-fields=translations]')) for (const t of editorTabs(c)) if (!c.querySelector('[data-fields=translations]')) await click(t);
      const d = c.querySelector<HTMLDetailsElement>('[data-fields=translations] details')!;
      d.open = true;
      d.dispatchEvent(new Event('toggle'));
      await wait(20);
    };
    await go();
    await click(french());
    const tabs = editorTabs(c);
    await click(tabs[0]!);
    await go();
    expect(french().checked).toBe(true);
    const open = (name: RegExp) => click(buttonByText(c.querySelector('.fc-side')!, name)!);
    await open(/Other/);
    await go();
    expect(french().checked).toBe(false);
    await open(/Ranger/);
    await go();
    expect(french().checked).toBe(true);
    // And one unticked again stays unticked.
    await click(french());
    await click(editorTabs(c)[0]!);
    await go();
    expect(french().checked).toBe(false);
  });
});

describe('pictures', () => {
  it('Remove: the picture and its fit come back, and its file is spared by the save meanwhile', async () => {
    const civ = newCivilization('Norden');
    civ.assets = { dawnOfMan: 'pic', 'dawnOfMan.fit': 'fill' };
    const project = newProject('P', 'T');
    project.components.push(civ);
    project.assets.push({ id: 'pic', fileName: 'pic.png', originalName: 'dawn.png', width: 400, height: 300 });
    const saves: { p: ModProject; kept: readonly string[] | undefined }[] = [];
    const c = await mountApp(project, { saveProject: (async (_d: string, p: ModProject, kept?: string[]) => { saves.push({ p, kept }); }) as never });
    await click(buttonByText(c.querySelector('.fc-side')!, /Norden/)!);
    await openTab(c, 'assets.dawnOfMan');
    const box = () => field(c, 'assets.dawnOfMan')!;
    await openFoldsAround(box());
    await press([...box().querySelectorAll('button')].find((b) => b.textContent === 'Remove')!);
    expect(box().textContent).toMatch(/The picture was removed\./);
    await savedComponent({ mock: { calls: [[0, project]] } } as never, 'Norden');
    expect(saves.at(-1)!.p.components[0]!.assets).toEqual({});
    expect(saves.at(-1)!.kept).toContain('pic.png');
    await undoIt(box());
    await savedComponent({ mock: { calls: [[0, project]] } } as never, 'Norden');
    expect(saves.at(-1)!.p.components[0]!.assets).toEqual({ dawnOfMan: 'pic', 'dawnOfMan.fit': 'fill' });
  });
});

describe('a recording', () => {
  it('Remove: it comes back', async () => {
    const wonder = newWonder();
    wonder.name = 'Spire';
    wonder.assets = { wonderAudio: 'rec' };
    const { c, saveProject } = await mountOn([wonder], 'Spire');
    await openTab(c, 'assets.wonderAudio');
    const box = () => field(c, 'assets.wonderAudio')!;
    await press([...box().querySelectorAll('button')].find((b) => b.textContent === 'Remove')!);
    expect((await savedComponent(saveProject, 'Spire')).assets).toEqual({});
    await undoIt(box());
    expect((await savedComponent(saveProject, 'Spire')).assets).toEqual({ wonderAudio: 'rec' });
  });
});

describe('a batch over a list', () => {
  it('starting promotions by combat type: the list as it was', async () => {
    const civ = newCivilization('Norden');
    const grants = 'Trait_FreePromotionUnitCombats';
    civ.lists = { ...civ.lists, [grants]: { added: [{ UnitCombatType: 'UNITCOMBAT_MELEE', PromotionType: 'PROMOTION_MEDIC' }] } };
    const { c, saveProject } = await mountOn([civ], 'Norden');
    for (const t of editorTabs(c)) if (!c.querySelector(`[data-fields~="${grants}"]`)) await click(t);
    const list = () => field(c, grants)!;
    const open = async (d: HTMLDetailsElement) => { d.open = true; d.dispatchEvent(new Event('toggle')); await wait(20); };
    if (!list()) await open(c.querySelector<HTMLDetailsElement>(`[data-fields~="${grants}"] details`)!);
    await open(list().querySelector('details')!);
    await click(buttonByText(list(), 'Select all')!);
    await press([...list().querySelectorAll('button')].find((b) => /^Apply/.test(b.textContent ?? ''))!);
    expect((await savedComponent(saveProject, 'Norden')).lists![grants]!.added!.length).toBeGreaterThan(3);
    await undoIt(list());
    expect((await savedComponent(saveProject, 'Norden')).lists![grants]).toEqual(civ.lists[grants]);
  });
});

describe('a map made another size of one there', () => {
  it('its own name and description come back', async () => {
    const own = { ...newMapPack('Delta.Civ5Map'), description: 'Mine' };
    const pack = { ...newMapPack('River.Civ5Map'), size: 'WORLDSIZE_DUEL', folder: 'Streams' };
    let now: MapPack = own;
    function Editor() {
      const [value, set] = useState<MapPack>(own);
      now = value;
      return <div className="fc-pack-item"><button type="button">Delta</button><MapOptions value={value} onChange={set} fileName="Maps/Delta.Civ5Map" all={[{ fileName: 'Maps/River.Civ5Map', pack }]} /></div>;
    }
    const c = await render(<Editor />);
    await press(buttonByText(c, /^Use another size of/)!);
    expect(now).toMatchObject({ name: pack.name, folder: 'Streams' });
    await undoIt(c);
    expect(now).toEqual(own);
  });
});

describe('a rule about another mod', () => {
  const [ONE, TWO] = ['1', '2'].map((n) => `${n.repeat(8)}-${n.repeat(4)}-4${n.repeat(3)}-8${n.repeat(3)}-${n.repeat(12)}`) as [string, string];
  const learned = { version: 3, columns: [], tables: [], unread: [] };
  const rule: ModRelationship = { relation: 'dependency', target: 'mod', id: ONE, title: 'Seasons', minVersion: 3, learned };
  async function open(over: Parameters<typeof mountApp>[1] = {}) {
    const p = newProject('Saga', 'T');
    p.properties.modRelationships = [rule];
    let saved: ModProject | undefined;
    const c = await mountApp(p, { saveProject: (async (_d: string, x: ModProject) => { saved = x; }) as never, ...over });
    await click(buttonByText(c.querySelector('.fc-side')!, /Mod properties/)!);
    await openFoldsAround(buttonByText(c, 'Add a rule')!);
    const row = () => c.querySelector<HTMLElement>('.fc-entry-form')!;
    const box = (label: string) => row().querySelector<HTMLInputElement>(`[aria-label="Rule 1: ${label}"]`)!;
    const rules = async () => { await savedComponent({ mock: { calls: [[0, p]] } } as never, ''); return saved!.properties.modRelationships; };
    return { row, box, rules };
  }

  it('its id retyped letter by letter: back to the mod, its name and what was read of it; the name typed for the other is offered in turn', async () => {
    const { row, box, rules } = await open();
    expect(undo(row())).toBeUndefined();
    await typeInto(box('mod id (or type it)'), ONE.slice(0, -1));
    await typeInto(box('mod id (or type it)'), TWO);
    await typeInto(box('mod name'), 'Four Seasons');
    expect((await rules())![0]!.learned).toBeUndefined();
    expect(row().textContent).toMatch(/This rule was about Seasons, with the settings 5CAM had read from it\./);
    await press(undo(row())!);
    expect(await rules()).toEqual([rule]);
    // Nothing typed is lost either way, however often it is pressed.
    expect(undo(row())!.textContent).toBe('Undo: put back Four Seasons');
    await press(undo(row())!);
    expect((await rules())![0]).toMatchObject({ id: TWO, title: 'Four Seasons' });
    expect((await rules())![0]!.learned).toBeUndefined();
    await press(undo(row())!);
    expect(await rules()).toEqual([rule]);
  });

  it('pointed at a download, or at another installed mod', async () => {
    const { row, box, rules } = await open({ learnMod: (async () => ({ file: 'x', id: TWO, name: 'Other', learned })) as never });
    const target = box('with what') as unknown as HTMLSelectElement;
    const { chooseOption } = await import('./support/renderer');
    await chooseOption(target, 'dlc');
    expect((await rules())![0]!.learned).toBeUndefined();
    await undoIt(row());
    expect(await rules()).toEqual([rule]);
    await press(buttonByText(row(), /^Choose an installed mod/)!);
    expect((await rules())![0]).toMatchObject({ id: TWO, title: 'Other' });
    await undoIt(row());
    expect(await rules()).toEqual([rule]);
  });
});
