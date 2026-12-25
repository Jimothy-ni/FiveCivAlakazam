// @vitest-environment jsdom
/**
 * The undo offered after one press gives back exactly what that press took, or goes once something newer has its place;
 * and the files it needs are never cleaned away. For each offer: another choice made, a save, the page left and come back
 * to, Undo pressed twice, and another area or item shown in its place.
 */
import { afterEach, describe, expect, it, vi } from 'vitest';
import { act, useState } from 'react';
import { newBuilding, newCivilization, newImprovement, newProject, newTechnology, newTweak, newUnit } from '../src/core/factory';
import { childTableSpec } from '../src/core/schema/childTables';
import type { ArtAsset, BuildingComponent, ImprovementComponent, ModComponent, ModProject, TechnologyComponent, TweakComponent } from '../src/core/types';
import { useReplaced } from '../src/renderer/src/editors/shared/choiceUndo';
import { editRemovingRow, editUndoingRemove } from '../src/renderer/src/editors/shared/ListField';
import { reducer, type AppState } from '../src/renderer/src/state';
import { buttonByText, chooseOption, click, mountApp, openFoldsAround, render, typeInto, unmountAll, wait } from './support/renderer';
import { editorTabs, field, mountOn, savedComponent } from './support/clonedEditor';

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
afterEach(async () => { await unmountAll(); vi.unstubAllGlobals(); });

const press = async (b: HTMLElement) => { b.focus(); await click(b); await wait(60); };
const undo = (root: ParentNode) => buttonByText(root, /^Undo/);
const openTab = async (c: HTMLElement, key: string) => {
  for (const t of editorTabs(c)) {
    if (field(c, key)) return;
    await click(t);
  }
  expect(field(c, key), key).not.toBeNull();
};
const side = (c: HTMLElement, name: RegExp) => click(buttonByText(c.querySelector('.fc-side')!, name)!);
const PIC = (id: string): ArtAsset => ({ id, fileName: `${id}.png`, originalName: `${id}.png`, width: 256, height: 256 });

/** The app on one item with pictures; dropped files are saved under their own names. */
async function withPictures(component: ModComponent, ...ids: string[]) {
  const project = newProject('P', 'T');
  project.components.push(component);
  project.assets.push(...ids.map(PIC));
  const saves: { p: ModProject; kept: readonly string[] }[] = [];
  const names = ['two', 'three', 'four'];
  const c = await mountApp(project, {
    saveMedia: async (_d, name) => ({ ...PIC(name), width: 1200, height: 900 }),
    importAsset: async () => PIC(names.shift()!),
    saveProject: (async (_d: string, p: ModProject, kept?: string[]) => { saves.push({ p, kept: kept ?? [] }); }) as never,
  });
  await side(c, new RegExp(component.name));
  const saved = async () => {
    await act(async () => { window.dispatchEvent(new KeyboardEvent('keydown', { key: 's', ctrlKey: true, bubbles: true })); await new Promise((r) => setTimeout(r, 20)); });
    return { ...saves.at(-1)!, item: saves.at(-1)!.p.components[0]! };
  };
  return { c, saved };
}

describe('a picture', () => {
  it.each(['tab', 'item'])('that lands after its %s was left replaces the old one with an Undo there, and the old file is kept', async (left) => {
    const unit = { ...newUnit('Rider'), assets: { icon: 'one' } };
    let land!: (a: ArtAsset) => void;
    const project = newProject('P', 'T');
    project.components.push(unit, newUnit('Other'));
    project.assets.push(PIC('one'));
    const saves: { p: ModProject; kept: readonly string[] }[] = [];
    const c = await mountApp(project, {
      saveMedia: () => new Promise((r) => { land = r; }),
      saveProject: (async (_d: string, p: ModProject, kept?: string[]) => { saves.push({ p, kept: kept ?? [] }); }) as never,
    });
    await side(c, /Rider/);
    await openTab(c, 'assets.icon');
    const drop = new Event('drop', { bubbles: true, cancelable: true });
    const file = new File([new Uint8Array(24)], 'two', { type: 'image/png' });
    Object.defineProperty(drop, 'dataTransfer', { value: { files: [file] } });
    await act(async () => { field(c, 'assets.icon')!.querySelector('.fc-icon-picker')!.dispatchEvent(drop); await new Promise((r) => setTimeout(r, 20)); });
    const at = editorTabs(c).findIndex((t) => t.getAttribute('aria-selected') === 'true');
    if (left === 'tab') await click(editorTabs(c)[at === 0 ? 1 : 0]!);
    else await side(c, /Other/);
    expect(field(c, 'assets.icon') === null || left === 'item').toBe(true);
    await act(async () => { land(PIC('two')); await new Promise((r) => setTimeout(r, 700)); });
    expect(saves.at(-1)!.p.components[0]!.assets.icon).toBe('two');
    expect(saves.at(-1)!.kept).toContain('one.png');
    if (left === 'item') await side(c, /Rider/);
    await openTab(c, 'assets.icon');
    await press(undo(field(c, 'assets.icon')!)!);
    await wait(700);
    expect(saves.at(-1)!.p.components[0]!.assets.icon).toBe('one');
  });

  it('with a crop, taken out and another added: the crop alone is never given to the new one, and the next Remove is offered back', async () => {
    const civ = newCivilization('Norden');
    civ.assets = { dawnOfMan: 'one', 'dawnOfMan.fit': 'fill-start' };
    const { c, saved } = await withPictures(civ, 'one');
    await openTab(c, 'assets.dawnOfMan');
    const box = () => field(c, 'assets.dawnOfMan')!;
    await openFoldsAround(box());
    const remove = () => press(buttonByText(box(), 'Remove')!);
    vi.stubGlobal('createImageBitmap', async () => ({ width: 1200, height: 900, close() {} }));
    vi.stubGlobal('OffscreenCanvas', class { getContext() { return { drawImage() {} }; } async convertToBlob() { return { arrayBuffer: async () => Uint8Array.of(1).buffer }; } });
    const drop = async (name: string) => {
      const event = new Event('drop', { bubbles: true, cancelable: true });
      Object.defineProperty(event, 'dataTransfer', { value: { files: [new File(['x'], name, { type: 'image/jpeg' })] } });
      await act(async () => { box().querySelector('button')!.dispatchEvent(event); });
      await wait(50);
    };
    await remove();
    expect(undo(box())).toBeTruthy();
    await drop('new.jpg');
    expect((await saved()).item.assets).toEqual({ dawnOfMan: 'new.jpg' });
    // The first is still to be had, whole: with its own crop, which the new one never got.
    expect(undo(box())!.textContent).toBe('Undo: put back the picture');
    await remove();
    expect(box().textContent).toMatch(/The picture was removed\./);
    expect((await saved()).kept).toEqual(expect.arrayContaining(['one.png', 'new.jpg.png']));
    await press(undo(box())!);
    expect((await saved()).item.assets).toEqual({ dawnOfMan: 'new.jpg' });
    await press(undo(box())!);
    expect((await saved()).item.assets).toEqual({ dawnOfMan: 'one', 'dawnOfMan.fit': 'fill-start' });
  });

  it('replaced twice: each earlier one is gone back to in turn, by its name, and none is lost', async () => {
    const civ = newCivilization('Norden');
    civ.assets = { dawnOfMan: 'one' };
    const { c, saved } = await withPictures(civ, 'one');
    await openTab(c, 'assets.dawnOfMan');
    const box = () => field(c, 'assets.dawnOfMan')!;
    await openFoldsAround(box());
    for (let i = 0; i < 2; i++) await press(buttonByText(box(), /^Replace/)!);
    const now = async () => (await saved()).item.assets.dawnOfMan;
    expect(await now()).toBe('three');
    for (const [name, then] of [['two', 'two'], ['one', 'one'], ['three', 'three'], ['two', 'two']]) {
      expect(undo(box())!.textContent).toBe(`Undo: put back the picture “${name}.png”`);
      await press(undo(box())!);
      expect(await now()).toBe(then);
    }
    expect((await saved()).kept).toEqual(expect.arrayContaining(['one.png', 'two.png', 'three.png']));
  });

  it('replaced, and the new one’s crop chosen: the first comes back with its own crop, and the second is offered in turn', async () => {
    const civ = newCivilization('Norden');
    civ.assets = { dawnOfMan: 'one', 'dawnOfMan.fit': 'fill-start' };
    const { c, saved } = await withPictures(civ, 'one', 'other');
    await openTab(c, 'assets.dawnOfMan');
    const box = () => field(c, 'assets.dawnOfMan')!;
    await openFoldsAround(box());
    await press(buttonByText(box(), /^Replace/)!);
    const second = (await saved()).item.assets.dawnOfMan;
    expect(second).toBe('two');
    await press(undo(box())!);
    expect((await saved()).item.assets).toEqual({ dawnOfMan: 'one', 'dawnOfMan.fit': 'fill-start' });
    // Undo pressed twice, and three times: nothing is lost either way.
    await press(undo(box())!);
    expect((await saved()).item.assets.dawnOfMan).toBe('two');
    expect((await saved()).kept).toEqual(expect.arrayContaining(['one.png', 'two.png']));
    await press(undo(box())!);
    expect((await saved()).item.assets).toEqual({ dawnOfMan: 'one', 'dawnOfMan.fit': 'fill-start' });
  });

  it('of a civilization’s icon: a map symbol changed in its own box is offered there alone, and one removed from the icon box here, by its name', async () => {
    const civ = newCivilization('Norden');
    civ.assets = { icon: 'one', alphaIcon: 'sym' };
    const { c, saved } = await withPictures(civ, 'one', 'sym');
    await openTab(c, 'assets.icon');
    const [icon, symbol] = [() => field(c, 'assets.icon')!, () => field(c, 'assets.alphaIcon')!];
    await press(buttonByText(symbol(), /^Replace image/)!);
    expect((await saved()).item.assets).toEqual({ icon: 'one', alphaIcon: 'two' });
    expect([undo(icon()), undo(symbol())?.textContent]).toEqual([undefined, 'Undo: put back the picture']);
    // The icon replaced next, and then the symbol again: the icon's Undo leaves the symbol as it is now.
    await press(buttonByText(icon(), /^Replace image/)!);
    await press(buttonByText(symbol(), /^Replace image/)!);
    await press(undo(icon())!);
    expect((await saved()).item.assets).toEqual({ icon: 'one', alphaIcon: 'four' });
    await press(buttonByText(icon(), /^Remove separate symbol/)!);
    expect((await saved()).item.assets).toEqual({ icon: 'one' });
    expect(icon().textContent).toContain('The separate map symbol was removed.');
    await press(buttonByText(icon(), 'Undo: put back the map symbol')!);
    expect((await saved()).item.assets).toEqual({ icon: 'one', alphaIcon: 'four' });
    expect(icon().textContent).not.toContain('The separate map symbol was removed.');
  });

  it('of a change: not offered in another area, whose place has the same name', async () => {
    const change: TweakComponent = { ...newTweak('Warrior changes'), assets: { icon: 'one' } };
    const { c, saved } = await withPictures(change, 'one');
    await openTab(c, 'assets.icon');
    await press(buttonByText(field(c, 'assets.icon')!, 'Remove')!);
    expect(undo(field(c, 'assets.icon')!)).toBeTruthy();
    const at = [...c.querySelectorAll('.editor summary')].find((s) => /Change target/.test(s.textContent ?? ''))!;
    await click(at);
    const area = async (label: RegExp) => {
      const input = field(c, 'area')!.querySelector<HTMLInputElement>('[role=combobox]')!;
      await act(async () => input.blur());
      await act(async () => { input.focus(); input.click(); });
      const all = [...input.closest('.fc-combobox')!.querySelectorAll('[role=option]')];
      const o = all.find((x) => label.test(x.textContent ?? ''))!;
      expect(o, all.map((x) => x.textContent).join('|')).toBeTruthy();
      await act(async () => { o.dispatchEvent(new MouseEvent('click', { bubbles: true, cancelable: true })); });
    };
    await area(/uilding/);
    expect((await saved()).item.area).toBe('building');
    await openTab(c, 'assets.icon');
    expect(undo(field(c, 'assets.icon')!)).toBeUndefined();
    await area(/^(A )?[Uu]nit/);
    expect((await saved()).item.area).toBe('unit');
    await openTab(c, 'assets.icon');
    await press(undo(field(c, 'assets.icon')!)!);
    expect((await saved()).item.assets).toEqual({ icon: 'one' });
  });

  it('the records of files an Undo needs stay when a save says they are unused', () => {
    const project = newProject('P', 'T');
    project.assets.push(PIC('one'), PIC('two'));
    const s = { projectDir: '/p', project, selection: 'properties', editRevision: 4, savedRevision: 4, session: 1, undoFiles: ['one.png'] } as unknown as AppState;
    expect(reducer(s, { type: 'dropAssets', ids: ['one', 'two'], session: 1 }).project!.assets.map((a) => a.id)).toEqual(['one']);
  });
});

describe('a picture still being read when its tab is left', () => {
  const slow = () => {
    let finish!: () => void;
    const read = new Promise<void>((r) => { finish = r; });
    vi.stubGlobal('createImageBitmap', async () => { await read; return { width: 1200, height: 900, close() {} }; });
    vi.stubGlobal('OffscreenCanvas', class { getContext() { return { drawImage() {} }; } async convertToBlob() { return { arrayBuffer: async () => Uint8Array.of(1).buffer }; } });
    return () => act(async () => { finish(); await new Promise((r) => setTimeout(r, 40)); });
  };
  async function dropped(first?: string) {
    const other = newUnit('Tiger');
    const civ = newCivilization('Norden');
    const project = newProject('P', 'T');
    project.components.push(civ, other);
    if (first) { project.assets.push(PIC(first)); civ.assets = { dawnOfMan: first }; }
    const saves: ModProject[] = [];
    let kept: readonly string[] = [];
    const c = await mountApp(project, { saveMedia: async (_d, name) => PIC(name), importAsset: async () => PIC('quick'), saveProject: (async (_d: string, p: ModProject, k?: string[]) => { saves.push(p); kept = k ?? []; }) as never });
    await side(c, /Norden/);
    await openTab(c, 'assets.dawnOfMan');
    await openFoldsAround(field(c, 'assets.dawnOfMan')!);
    const event = new Event('drop', { bubbles: true, cancelable: true });
    Object.defineProperty(event, 'dataTransfer', { value: { files: [new File(['x'], 'slow.jpg', { type: 'image/jpeg' })] } });
    await act(async () => { field(c, 'assets.dawnOfMan')!.querySelector('button')!.dispatchEvent(event); });
    const assets = async () => {
      await act(async () => { window.dispatchEvent(new KeyboardEvent('keydown', { key: 's', ctrlKey: true, bubbles: true })); await new Promise((r) => setTimeout(r, 20)); });
      return saves.at(-1)!.components[0]!.assets;
    };
    return { c, assets, kept: () => kept };
  }
  it('lands where it was meant to: another tab, and another item, open by then', async () => {
    for (const leave of ['tab', 'item']) {
      const finish = slow();
      const { c, assets } = await dropped();
      if (leave === 'tab') await click(editorTabs(c)[2]!);
      else await side(c, /Tiger/);
      expect(field(c, 'assets.dawnOfMan')).toBeNull();
      await finish();
      expect(await assets(), leave).toEqual({ dawnOfMan: 'slow.jpg' });
      await unmountAll();
    }
  });
  it('gives back the one it replaced when the box is seen again, and no save clears that away meanwhile', async () => {
    const finish = slow();
    const { c, assets, kept } = await dropped('old');
    await side(c, /Tiger/);
    await finish();
    expect(await assets()).toEqual({ dawnOfMan: 'slow.jpg' });
    expect(kept()).toContain('old.png');
    await side(c, /Norden/);
    await openTab(c, 'assets.dawnOfMan');
    await openFoldsAround(field(c, 'assets.dawnOfMan')!);
    await press(undo(field(c, 'assets.dawnOfMan')!)!);
    expect(await assets()).toEqual({ dawnOfMan: 'old' });
  });
  it('never over a picture chosen there since, and it says so', async () => {
    const finish = slow();
    const { c, assets } = await dropped();
    await press(buttonByText(field(c, 'assets.dawnOfMan')!, /^Import PNG/)!);
    await click(editorTabs(c)[2]!);
    await finish();
    expect(await assets()).toEqual({ dawnOfMan: 'quick' });
    expect(c.querySelector('main')!.textContent).toMatch(/slow\.jpg: It was not added to “[^”]+”: another picture was chosen there meanwhile/);
  });
});

describe('values written over at once', () => {
  function Boxes({ whole }: { whole?: boolean }) {
    const [v, set] = useState({ a: 1, b: 2 });
    const r = useReplaced(Symbol.for('test'), v, whole);
    const all = (n: number) => { r.replace({ a: n, b: n }, `all ${n}`); set({ a: n, b: n }); };
    return <div>
      <output>{JSON.stringify(v)}</output><p>{r.said}</p>
      <button type="button" onClick={() => all(9)}>Nine</button>
      <button type="button" onClick={() => all(7)}>Seven</button>
      <button type="button" onClick={() => set({ ...v, a: 5 })}>Five</button>
      <button type="button" onClick={() => set(r.back())}>Back</button>
    </div>;
  }
  it('the same press twice keeps what the first took', async () => {
    const c = await render(<Boxes />);
    for (const b of ['Nine', 'Nine', 'Back']) await click(buttonByText(c, b)!);
    expect(c.querySelector('output')!.textContent).toBe('{"a":1,"b":2}');
  });
  it('several presses one after the other give back what was there before the first, but for what was changed by hand between', async () => {
    const c = await render(<Boxes />);
    for (const b of ['Nine', 'Seven', 'Back']) await click(buttonByText(c, b)!);
    expect(c.querySelector('output')!.textContent).toBe('{"a":1,"b":2}');
    for (const b of ['Nine', 'Five', 'Seven', 'Back']) await click(buttonByText(c, b)!);
    expect(c.querySelector('output')!.textContent).toBe('{"a":5,"b":2}');
  });
  it('one thing of several values: a further press after a change by hand gives back that, never half of each', async () => {
    const c = await render(<Boxes whole />);
    for (const b of ['Nine', 'Five', 'Seven', 'Back']) await click(buttonByText(c, b)!);
    expect(c.querySelector('output')!.textContent).toBe('{"a":5,"b":9}');
  });
  it('one’s own colours come back after two civilizations’ were copied', async () => {
    const civ = newCivilization('Norden');
    const { c, saveProject } = await mountOn([civ], 'Norden');
    await openTab(c, 'ext.primaryColor');
    const pick = async (name: RegExp) => {
      const input = c.querySelector<HTMLInputElement>('[data-colours] [role=combobox]')!;
      await act(async () => input.blur());
      await act(async () => { input.focus(); input.click(); });
      const option = [...input.closest('.fc-combobox')!.querySelectorAll('[role=option]')].find((x) => name.test(x.textContent!))!;
      await act(async () => { option.dispatchEvent(new MouseEvent('click', { bubbles: true, cancelable: true })); });
    };
    await pick(/Rome/);
    await pick(/Greece/);
    expect((await savedComponent<typeof civ>(saveProject, 'Norden')).ext.primaryColor).not.toEqual(civ.ext.primaryColor);
    await press(undo(c.querySelector('[data-colours]')!)!);
    const back = await savedComponent<typeof civ>(saveProject, 'Norden');
    expect([back.ext.primaryColor, back.ext.secondaryColor]).toEqual([civ.ext.primaryColor, civ.ext.secondaryColor]);
  });
  it('one thing of several values: gone once a part of it is changed', async () => {
    const c = await render(<Boxes whole />);
    await click(buttonByText(c, 'Nine')!);
    expect(c.querySelector('p')!.textContent).toBe('all 9');
    await click(buttonByText(c, 'Five')!);
    expect(c.querySelector('p')!.textContent).toBe('');
  });
  it('a technology’s square is one thing', async () => {
    const tech = { ...newTechnology('Lore') } as TechnologyComponent;
    tech.columns = { ...tech.columns, GridX: 0, GridY: 5 };
    const { c } = await mountOn([tech], 'Lore');
    await openTab(c, 'GridX');
    await press(buttonByText(c, 'Move to a free spot')!);
    expect(undo(c.querySelector('.editor')!)).toBeTruthy();
    await typeInto(field(c, 'GridY')!.querySelector('input')!, '1');
    expect(undo(c.querySelector('.editor')!)).toBeUndefined();
  });
});

describe('a promotion made where it is given', () => {
  const PROMOTIONS = 'Unit_FreePromotions';
  const list = (c: HTMLElement) => field(c, PROMOTIONS)!;
  async function made(components: ModComponent[] = [newUnit('Raider')]) {
    const { c, saveProject } = await mountOn(components, 'Raider');
    await openTab(c, PROMOTIONS);
    await press(list(c).querySelector<HTMLElement>('[data-make]')!);
    return { c, saveProject, saved: async () => { await savedComponent(saveProject, ''); return saveProject.mock.lastCall![1]; } };
  }

  it('Undo is still there after Open, a new name and Back to, and takes out the promotion as it is called by then', async () => {
    const { c, saved } = await made();
    await press(buttonByText(list(c), /^Open/)!);
    await typeInto(field(c, 'name')!.querySelector('input')!, 'Sharp Eyes');
    await press(buttonByText(c.querySelector('main')!, /^Back to Raider$/)!);
    await openTab(c, PROMOTIONS);
    expect(list(c).textContent).toMatch(/“Sharp Eyes” was added to your mod and chosen here\./);
    expect(list(c).textContent).not.toMatch(/It does nothing yet/);
    await press(buttonByText(list(c), 'Undo: remove “Sharp Eyes”')!);
    const p = await saved();
    expect(p.components.map((x) => x.name)).toEqual(['Raider']);
    expect(p.components[0]!.lists?.[PROMOTIONS]).toBeUndefined();
    // Something was set on it, so where it went is said.
    expect(c.querySelector('[data-notice=deleted]')!.textContent).toMatch(/Sharp Eyes/);
    expect(undo(list(c))).toBeUndefined();
  });

  it('goes once the promotion is no longer chosen there', async () => {
    const { c, saved } = await made();
    const type = String((await saved()).components[0]!.lists![PROMOTIONS]!.added![0]!.PromotionType);
    expect(type).toMatch(/NEW_PROMOTION$/);
    const tick = [...list(c).querySelectorAll<HTMLLabelElement>('label')].find((l) => /New Promotion/.test(l.textContent ?? ''))!.querySelector('input')!;
    await click(tick);
    expect(undo(list(c))).toBeUndefined();
    expect((await saved()).components).toHaveLength(2);
  });

  it('what the box held before follows a name changed meanwhile', () => {
    const [box, old, fresh] = [newBuilding('Camp'), { ...newUnit('Old') }, { ...newUnit('New') }];
    const start = newProject('P', 'T');
    const project = { ...start, properties: { ...start.properties, typePrefix: 'PX' }, components: [box, old, fresh] as ModComponent[] };
    const prefix = 'PX';
    let s = { projectDir: '/p', project, selection: box.id, editRevision: 1, savedRevision: 1, session: 1 } as unknown as AppState;
    const type = `UNIT_${prefix}_OLD`;
    s = reducer(s, { type: 'rememberMade', at: 'x', made: { id: fresh.id, as: fresh, was: type } });
    s = reducer(s, { type: 'updateComponent', id: old.id, patch: { name: 'Older' } });
    expect(s.made!.x!.was).toBe(`UNIT_${prefix}_OLDER`);
  });
});

describe('other offers', () => {
  it('a list row taken out and written anew: Undo of the Remove does not bring the older change back beside it', () => {
    const spec = childTableSpec('Building_YieldChanges')!;
    const row = { YieldType: 'YIELD_GOLD', Yield: 1 };
    let b: BuildingComponent = { ...newBuilding('Bank'), lists: { [spec.table]: { added: [{ YieldType: 'YIELD_GOLD', Yield: 5 }] } } };
    b = { ...b, lists: { [spec.table]: editRemovingRow(b, spec, row) } };
    expect(editUndoingRemove(b, spec, row).added).toEqual([{ YieldType: 'YIELD_GOLD', Yield: 5 }]);
    b = { ...b, lists: { [spec.table]: { ...b.lists![spec.table], added: [{ YieldType: 'YIELD_GOLD', Yield: 7 }] } } };
    expect(editUndoingRemove(b, spec, row).added).toEqual([{ YieldType: 'YIELD_GOLD', Yield: 7 }]);
  });

  it('a build time that went is still offered when other builders bring the turns back without it', async () => {
    const paddy = { ...newImprovement('Paddy'), ext: { ...newImprovement('x').ext, buildTime: 700, buildStyle: 'worker', builderUnits: ['UNIT_ENGINEER'] } } as ImprovementComponent;
    const { c, saveProject } = await mountOn([paddy], 'Paddy');
    await openTab(c, 'ext.buildStyle');
    const style = () => field(c, 'ext.buildStyle')!;
    await click(style().querySelector<HTMLInputElement>('input[value="Built the way the Academy is built"]')!);
    expect(undo(style())!.textContent).toBe('Undo: put back the worker turns');
    await press(buttonByText(style(), 'Decide from who builds it')!);
    await openTab(c, 'ext.builderUnits');
    await press([...field(c, 'ext.builderUnits')!.querySelectorAll('button')].find((b) => /^Remove/.test(b.getAttribute('aria-label') ?? b.textContent!))!);
    await openTab(c, 'ext.buildStyle');
    expect(style().querySelector<HTMLInputElement>('input[value="A worker spends turns on it"]')!.checked).toBe(true);
    expect(style().textContent).toMatch(/Its build time \(7 turns\) was cleared\./);
    await press(buttonByText(style(), 'Undo: put back the build time')!);
    expect((await savedComponent<ImprovementComponent>(saveProject, 'Paddy')).ext).toMatchObject({ buildTime: 700 });
    expect(undo(style())).toBeUndefined();
  });

  it('an upkeep of 0 typed by hand after “only given free” set one stays', async () => {
    const { c, saveProject } = await mountOn([{ ...newBuilding('Mill'), row: { new: 'BUILDING_MARKET' } }], 'Mill');
    const who = async (v: string) => {
      await openTab(c, 'ext.availability');
      await chooseOption(field(c, 'ext.availability')!.querySelector('select')!, v);
      const apply = buttonByText(c.querySelector('.editor')!, /^Apply/);
      if (apply) await click(apply);
    };
    await who('freeOnly');
    const upkeep = async (n: string) => { await openTab(c, 'GoldMaintenance'); await typeInto(field(c, 'GoldMaintenance')!.querySelector('input')!, n); };
    await upkeep('3');
    await openTab(c, 'ext.availability');
    await upkeep('0');
    await who('everyone');
    expect((await savedComponent(saveProject, 'Mill')).columns.GoldMaintenance).toBe(0);
  });
});
