// @vitest-environment jsdom
/**
 * What one press took out stays on offer at its place while the project is open: other items opened in between, and the
 * same press made at another item, take nothing away; an item renamed meanwhile is put back under its new name.
 */
import { afterEach, describe, expect, it } from 'vitest';
import { newBuilding, newCivilization, newImprovement, newProject, newResource, newUnit } from '../src/core/factory';
import type { ModComponent, ModProject } from '../src/core/types';
import { stepped, steppedBack } from '../src/renderer/src/editors/shared/undoing';
import { reducer, type AppState } from '../src/renderer/src/state';
import { buttonByText, click, mountApp, openFoldsAround, typeInto, unmountAll, wait } from './support/renderer';
import { editorTabs, field } from './support/clonedEditor';

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
afterEach(unmountAll);

const side = (c: HTMLElement, name: string) => click(buttonByText(c.querySelector('.fc-side')!, new RegExp(name))!);
const undo = (root: ParentNode) => buttonByText(root, /^Undo/);
const press = async (b: HTMLElement) => { b.focus(); await click(b); await wait(30); };

async function open(components: ModComponent[], pictures: string[] = []) {
  const project = newProject('P', 'T');
  project.components.push(...components);
  project.assets.push(...pictures.map((id) => ({ id, fileName: `${id}.png`, originalName: `${id}.png`, width: 256, height: 256 })));
  let last: { p: ModProject; kept: readonly string[] } | undefined;
  const c = await mountApp(project, { saveProject: (async (_d: string, p: ModProject, kept?: string[]) => { last = { p, kept: kept ?? [] }; }) as never });
  const saved = async () => {
    window.dispatchEvent(new KeyboardEvent('keydown', { key: 's', ctrlKey: true, bubbles: true }));
    await wait(30);
    return last!;
  };
  /** The box of an item, its tab opened. */
  const box = async (item: string, key: string) => {
    await side(c, item);
    for (const t of editorTabs(c)) {
      if (field(c, key)) break;
      await click(t);
    }
    const at = field(c, key)!;
    expect(at, `${item}: ${key}`).not.toBeNull();
    await openFoldsAround(at);
    return field(c, key)!;
  };
  return { c, saved, box };
}

describe('the same press at two items, each put back after the other was open', () => {
  it('pictures', async () => {
    const [camp, den] = [{ ...newBuilding('Camp'), assets: { icon: 'one' } }, { ...newBuilding('Den'), assets: { icon: 'two' } }];
    const { saved, box } = await open([camp, den], ['one', 'two']);
    for (const name of ['Camp', 'Den']) await press(buttonByText(await box(name, 'assets.icon'), 'Remove')!);
    expect((await saved()).p.components.map((x) => x.assets)).toEqual([{}, {}]);
    expect((await saved()).kept).toEqual(expect.arrayContaining(['one.png', 'two.png']));
    for (const name of ['Camp', 'Den']) await press(undo(await box(name, 'assets.icon'))!);
    expect((await saved()).p.components.map((x) => x.assets)).toEqual([{ icon: 'one' }, { icon: 'two' }]);
    expect(undo(await box('Camp', 'assets.icon'))).toBeUndefined();
  });

  it('choices that clear boxes: how it is built, the kind of Great Work, where it starts', async () => {
    const improvement = (name: string, buildTime: number) => ({ ...newImprovement(name), ext: { ...newImprovement(name).ext, buildTime, buildStyle: 'worker' } }) as ModComponent;
    const { saved, box } = await open([improvement('Paddy', 700), improvement('Quarry pit', 900)]);
    for (const name of ['Paddy', 'Quarry pit']) await click((await box(name, 'ext.buildStyle')).querySelector<HTMLInputElement>('input[value="Built the way the Academy is built"]')!);
    for (const name of ['Paddy', 'Quarry pit']) await press(undo(await box(name, 'ext.buildStyle'))!);
    expect((await saved()).p.components.map((x) => (x.ext as { buildTime?: number }).buildTime)).toEqual([700, 900]);
  });

  it('where two civilizations start', async () => {
    const civ = (name: string) => ({ ...newCivilization(name), lists: { Civilization_Start_Along_Ocean: { added: [{ StartAlongOcean: 1 }] } } }) as ModComponent;
    const { saved, box } = await open([civ('Norden'), civ('Suden')]);
    const before = (await saved())?.p.components.map((x) => x.lists);
    for (const name of ['Norden', 'Suden']) await click((await box(name, 'startBias')).querySelector<HTMLInputElement>('input[value="No preference"]')!);
    expect((await saved()).p.components.map((x) => x.lists)).not.toEqual(before);
    for (const name of ['Norden', 'Suden']) await press(undo(await box(name, 'startBias'))!);
    for (const x of (await saved()).p.components) expect(x.lists?.Civilization_Start_Along_Ocean?.added).toHaveLength(1);
  });

  it('rules about other mods: each one removed, after the page was left', async () => {
    const project = newProject('P', 'T');
    project.properties.modRelationships = ['One', 'Two'].map((title, i) => ({ relation: 'dependency' as const, target: 'mod' as const, id: `0000000${i + 1}-0000-4000-8000-000000000000`, title }));
    project.components.push(newUnit('Raider'));
    let last: ModProject | undefined;
    const c = await mountApp(project, { saveProject: (async (_d: string, p: ModProject) => { last = p; }) as never });
    const rules = async () => {
      await side(c, 'Mod properties');
      const at = field(c, 'modRelationships')!;
      await openFoldsAround(at);
      return field(c, 'modRelationships')!;
    };
    for (let i = 0; i < 2; i++) await press([...(await rules()).querySelectorAll('button')].find((b) => /^Remove rule 1/i.test(b.getAttribute('aria-label') ?? b.textContent!))!);
    await side(c, 'Raider');
    await press(buttonByText(await rules(), 'Undo: put back the rule about One')!);
    await side(c, 'Raider');
    await press(undo(await rules())!);
    window.dispatchEvent(new KeyboardEvent('keydown', { key: 's', ctrlKey: true, bubbles: true }));
    await wait(30);
    expect(last!.properties.modRelationships!.map((r) => r.title).sort()).toEqual(['One', 'Two']);
  });

  it('a game rule cleared, after an item was open', async () => {
    const { c, saved } = await open([newUnit('Raider')]);
    const rule = async () => {
      await side(c, 'Game rules');
      return c.querySelector<HTMLElement>('.fc-rule-browser [data-rule]')!;
    };
    const input = (await rule()).querySelector<HTMLInputElement>('input')!;
    await typeInto(input, '7');
    await typeInto(input, '');
    await side(c, 'Raider');
    await rule();
    await press([...c.querySelectorAll('button')].find((b) => /^Undo clearing/.test(b.getAttribute('aria-label') ?? ''))!);
    const values = (await saved()).p.components.filter((x) => x.area === 'defines').flatMap((x) => Object.values(x.columns));
    expect(values.filter((v) => v !== null && v !== '')).toHaveLength(1);
  });
});

describe('what an offer names', () => {
  it('follows a name changed meanwhile', () => {
    const [box, old] = [newBuilding('Camp'), newUnit('Old')];
    const start = newProject('P', 'T');
    const project = { ...start, properties: { ...start.properties, typePrefix: 'PX' }, components: [box, old] as ModComponent[] };
    const key = Symbol('rows');
    const same = { rule: 1 };
    let s = { projectDir: '/p', project, selection: box.id, editRevision: 1, savedRevision: 1, session: 1 } as unknown as AppState;
    s = reducer(s, { type: 'rememberOffer', place: 'x', key, next: { was: { added: [{ UnitType: 'UNIT_PX_OLD', Name: 'Old' }] }, same } });
    s = reducer(s, { type: 'updateComponent', id: old.id, patch: { name: 'Older' } });
    const kept = s.offers!.get('x')!.get(key) as { was: object; same: object };
    expect(kept.was).toEqual({ added: [{ UnitType: 'UNIT_PX_OLDER', Name: 'Old' }] });
    expect(kept.same).toBe(same);
    // Another project opened: nothing of the last is offered.
    expect(reducer(s, { type: 'loadProject', projectDir: '/q', project: start }).offers).toBeUndefined();
  });
});

describe('no undo where nothing was done', () => {
  it('a resource just made, and one of another kind', async () => {
    const { saved, box } = await open([{ ...newResource('Sugar beet') }]);
    const kind = () => box('Sugar beet', 'ResourceClassType');
    expect(undo(await kind())).toBeUndefined();
    const first = (await kind()).querySelector<HTMLInputElement>('input:checked')!.value;
    const other = [...(await kind()).querySelectorAll<HTMLInputElement>('input[type=radio]')].find((r) => r.value !== first)!;
    await click(other);
    await press(undo(await kind())!);
    expect((await kind()).querySelector<HTMLInputElement>('input:checked')!.value).toBe(first);
    expect((await saved()).p.components[0]!.columns.ResourceClassType).toBeUndefined();
  });

  it('a resource whose own kind is its base’s: the button says what it does', async () => {
    const wool = { ...newResource('Wool'), row: { new: 'RESOURCE_SILK' }, columns: { ResourceClassType: 'RESOURCECLASS_LUXURY' } } as ModComponent;
    const { saved, box } = await open([wool]);
    const at = await box('Wool', 'ResourceClassType');
    expect(undo(at)).toBeUndefined();
    await press(buttonByText(at, 'Keep the kind of Silk')!);
    expect((await saved()).p.components[0]!.columns.ResourceClassType).toBeUndefined();
  });
});

describe('several presses of one choice', () => {
  it('are gone back through one by one, the latest first, and round to what the first Undo took out', () => {
    let steps = stepped(stepped<string>(null, 'one'), 'two') as string[] | null;
    let now = 'three';
    const seen: string[] = [];
    for (let i = 0; i < 4; i++) {
      const back = steps!.at(-1)!;
      steps = steppedBack(steps!, now);
      seen.push((now = back));
    }
    expect(seen).toEqual(['two', 'one', 'three', 'two']);
    // With nothing to offer in turn, the last step ends it.
    expect(steppedBack(['one'], null)).toBeNull();
    // The same thing taken twice is one step.
    expect(stepped(['one', 'two'], 'one')).toEqual(['two', 'one']);
  });

  it('a rule pointed at one mod after another: each earlier mod comes back, whole', async () => {
    const id = (n: number) => `0000000${n}-0000-4000-8000-000000000000`;
    const project = newProject('P', 'T');
    project.properties.modRelationships = [{ relation: 'dependency', target: 'mod', id: id(1), title: 'One', minVersion: 1 }];
    let n = 1;
    let last: ModProject | undefined;
    const c = await mountApp(project, {
      learnMod: (async () => { n++; return { id: id(n), name: ['', 'One', 'Two', 'Three'][n]!, learned: { version: n, tables: [], columns: [], unread: [] } }; }) as never,
      saveProject: (async (_d: string, p: ModProject) => { last = p; }) as never,
    });
    await openFoldsAround(field(c, 'modRelationships')!);
    const box = () => field(c, 'modRelationships')!;
    for (let i = 0; i < 2; i++) { await press(buttonByText(box(), /^Choose an installed mod/)!); await wait(40); }
    for (const name of ['Two', 'One']) await press(buttonByText(box(), `Undo: put back ${name}`)!);
    window.dispatchEvent(new KeyboardEvent('keydown', { key: 's', ctrlKey: true, bubbles: true }));
    await wait(30);
    expect(last!.properties.modRelationships![0]).toMatchObject({ id: id(1), title: 'One', minVersion: 1 });
  });
});
