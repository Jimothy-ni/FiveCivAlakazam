// @vitest-environment jsdom
/** What a screen keeps or lets go: folds and a waiting "Go to", problems held while a row is filled in, a damaged picture, a held key. */
import { describe, expect, it, vi } from 'vitest';
import { act, useState } from 'react';
import { newBuilding, newCivilization, newProject, newPromotion, newTweak, newUnit } from '../src/core/factory';
import { ROW_KEY_MISSING, type ArtAsset, type ModComponent, type ModProject } from '../src/core/types';
import { validateProject } from '../src/core/validate';
import { isHeld } from '../src/renderer/src/heldRows';
import { useChecklistSearch } from '../src/renderer/src/editors/shared/fieldEditors';
import { requestGoTo } from '../src/renderer/src/editors/shared/widgets';
import { buttonByText, click, mountApp, render, typeInto, unmountAll, wait } from './support/renderer';
import { editorTabs, field } from './support/clonedEditor';

const withParts = (...components: ModComponent[]): ModProject => ({ ...newProject('P', 'T'), components });
const open = async (c: HTMLElement, name: RegExp) => click(buttonByText(c.querySelector('#side')!, name)!);
const tabWith = async (c: HTMLElement, what: string) => { for (const t of editorTabs(c)) { if (c.querySelector(what)) return; await click(t); } };

describe('a project that is closed', () => {
  it('leaves no fold open or closed in the next, and no “Go to” that nothing took', async () => {
    const FOLD = '.editor-tabpanel details.rj-disclosure';
    let project = withParts({ ...newUnit('Raider'), id: 'u1' });
    const c = await mountApp(project, { openProject: async () => ({ projectDir: '/tmp/y', project }) });
    const folds = async () => { await click(editorTabs(c).at(-1)!); return [...c.querySelectorAll<HTMLDetailsElement>(FOLD)].map((d) => d.open); };
    await open(c, /Raider/);
    const start = await folds();
    expect(start.length).toBeGreaterThan(0);
    for (const d of c.querySelectorAll<HTMLDetailsElement>(FOLD)) await act(async () => { d.open = !d.open; d.dispatchEvent(new Event('toggle')); });
    // As long as the project is open they stay so.
    await click(editorTabs(c)[0]!);
    expect((await folds()).slice(0, start.length)).not.toEqual(start);
    requestGoTo('Combat', 'later');
    await click(buttonByText(c, 'Close project')!);
    await wait(20);
    project = withParts({ ...newUnit('Raider'), id: 'later' });
    await click(buttonByText(c, 'Open project folder…')!);
    await open(c, /Raider/);
    await wait(400);
    expect(document.activeElement?.closest('[data-field]')?.getAttribute('data-field')).not.toBe('Combat');
    expect(await folds()).toEqual(start);
  });
});

describe('a problem about a row being filled in', () => {
  it('is known by its code, whatever its words', () => {
    const hall = { ...newBuilding('Hall'), lists: { Building_ResourceYieldChanges: { added: [{ YieldType: 'YIELD_GOLD', Yield: 1 }] } } } as ModComponent;
    const problem = validateProject(withParts(hall)).find((i) => i.code === ROW_KEY_MISSING)!;
    expect(problem.message).toMatch(/an entry has no .* chosen/);
    const held = new Set(['Building_ResourceYieldChanges']);
    expect(isHeld({ ...problem, message: 'Other words.' }, hall.id, held)).toBe(true);
    expect(isHeld({ ...problem, code: 'another' }, hall.id, held)).toBe(false);
    expect(isHeld(problem, hall.id, new Set())).toBe(false);
  });
});

it('the words under a box do not name the item it belongs to', async () => {
  const c = await mountApp(withParts({ ...newUnit('Boat'), columns: { Cost: 'many' } } as ModComponent));
  await open(c, /Boat/);
  await tabWith(c, '[data-field="Cost"] .rj-error');
  expect(field(c, 'Cost')!.querySelector('.rj-error')!.textContent).toMatch(/^(?!“Boat”)./);
  expect(c.querySelector('.fc-problems')!.textContent).toContain('“Boat”: ');
});

it('a picture whose file is damaged since says so', async () => {
  const asset: ArtAsset = { id: 'a', fileName: 'a.png', originalName: 'a.png', width: 256, height: 256 };
  const c = await mountApp({ ...withParts({ ...newUnit('Boat'), assets: { icon: 'a' } }), assets: [asset] }, { readAssetDataUrl: async () => 'data:image/png;base64,AAAA' });
  await open(c, /Boat/);
  await tabWith(c, '.fc-icon-thumb');
  const img = c.querySelector<HTMLImageElement>('.fc-icon-thumb img')!;
  await act(async () => { img.dispatchEvent(new Event('error')); });
  expect(c.querySelector('.fc-icon-thumb')!.textContent).toBe('Not readable');
  expect(c.querySelector('.fc-icon-picker')!.textContent).toContain('Import it again, or remove it.');
});

it('a held Enter presses a button once, in a project and on the start page; in a box it stays the box’s', async () => {
  const held = async (el: HTMLElement) => {
    const e = [false, true].map((repeat) => new KeyboardEvent('keydown', { key: 'Enter', repeat, bubbles: true, cancelable: true }));
    for (const x of e) await act(async () => void el.dispatchEvent(x));
    return e.map((x) => x.defaultPrevented);
  };
  let c = await mountApp(withParts(newCivilization('Norden')));
  expect(await held(buttonByText(c, 'Close project')!)).toEqual([false, true]);
  await open(c, /Norden/);
  await tabWith(c, 'textarea');
  expect(await held(c.querySelector('textarea')!)).toEqual([false, false]);
  expect(await held(c.querySelector('#main summary')!)).toEqual([false, true]);
  expect(await held(c.querySelector('a[href="#main"]')!)).toEqual([false, true]);
  await unmountAll();
  c = await mountApp(null, { recentProjects: async () => [{ dir: '/a', name: 'A', available: true }] as never });
  await wait(20);
  expect(await held(c.querySelector<HTMLElement>('[data-forget]')!)).toEqual([false, true]);
  // It would send the form again, also that of a question the press itself opened.
  expect(await held(c.querySelector<HTMLElement>('form input')!)).toEqual([false, true]);
});

it('a search in a list of ticks leaves none of two choices with one name behind', async () => {
  const errors = vi.spyOn(console, 'error').mockImplementation(() => undefined);
  const items = [...['Same', 'Same'].map((label) => ({ value: 'SAME', label })), ...Array.from({ length: 9 }, (_, i) => ({ value: `P${i}`, label: `Other ${i}` }))];
  function List() {
    const [chosen] = useState<string[]>([]);
    const search = useChecklistSearch(items, chosen, () => undefined, 'promotions');
    return <>{search.box}{search.results}</>;
  }
  const c = await render(<List />);
  const drawn = () => [...c.querySelectorAll('.rj-check')].map((l) => l.textContent);
  await typeInto(c.querySelector('input')!, 'same');
  expect(drawn()).toEqual(['Same', 'Same']);
  await typeInto(c.querySelector('input')!, 'other 3');
  expect(drawn()).toEqual(['Other 3']);
  expect(errors).not.toHaveBeenCalled();
  errors.mockRestore();
});

it('two promotions with one name are both offered, each once, wherever a unit’s are ticked', async () => {
  const errors = vi.spyOn(console, 'error').mockImplementation(() => undefined);
  const c = await mountApp(withParts(newUnit('Rider'), { ...newPromotion('Swift'), id: 'p1' }, { ...newPromotion('Swift'), id: 'p2' }));
  await open(c, /Rider/);
  await tabWith(c, '[data-field="Unit_FreePromotions"]');
  expect([...field(c, 'Unit_FreePromotions')!.querySelectorAll('.rj-check')].filter((l) => l.textContent!.startsWith('Swift'))).toHaveLength(2);
  expect(errors.mock.calls.filter((a) => /same key/.test(String(a[0])))).toEqual([]);
  errors.mockRestore();
});

describe('the words about saving', () => {
  it('say when the last save was, by the clock of this computer', async () => {
    vi.useFakeTimers({ toFake: ['Date'], now: new Date(2026, 0, 2, 14, 7) });
    const c = await mountApp(withParts({ ...newUnit('Raider'), id: 'u1' }));
    const said = () => c.querySelector('.rj-save [role="status"]')!.textContent;
    expect(said()).toBe('Saved');
    await open(c, /Raider/);
    await act(async () => typeInto(field(c, 'name')!.querySelector('input')!, 'Raiders'));
    expect(said()).toBe('Unsaved changes');
    await wait(1200);
    // 14:07, or 02:07 pm where the clock has twelve hours.
    expect(said()).toMatch(/^Saved (?:14:07|0?2:07\sp\.?m\.?)$/iu);
  });
});

it('focus stays in a list when the last row goes, or one goes to the end of the list', async () => {
  const civ = { ...newCivilization('Norden'), lists: { Civilization_Start_Region_Priority: { added: [{ RegionType: 'REGION_DESERT' }] } } } as ModComponent;
  const rome = { ...newTweak('Rome changes'), area: 'civilization', row: { existing: 'CIVILIZATION_ROME' } } as ModComponent;
  const c = await mountApp(withParts(civ, rome));
  await open(c, /Norden/);
  await tabWith(c, '[data-field="Civilization_Start_Region_Priority"]');
  const regions = () => field(c, 'Civilization_Start_Region_Priority')!;
  await click(buttonByText(regions(), 'Remove')!);
  expect(regions().contains(document.activeElement)).toBe(true);
  expect(document.activeElement!.getAttribute('role') ?? document.activeElement!.tagName).toMatch(/combobox|SELECT/);
  await open(c, /Rome changes/);
  await tabWith(c, '[data-field="Civilization_CityNames"] [data-kept-row]');
  const names = () => field(c, 'Civilization_CityNames')!;
  const remove = names().querySelectorAll<HTMLButtonElement>('button[aria-label^="Remove"]')[1]!;
  const name = remove.getAttribute('aria-label')!;
  await click(remove);
  await wait(30);
  expect(document.activeElement!.getAttribute('aria-label')).toBe(name.replace('Remove', 'Undo removing'));
  await click(document.activeElement!);
  await wait(30);
  expect(document.activeElement!.getAttribute('aria-label')).toBe(name);
});
