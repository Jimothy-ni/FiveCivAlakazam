// @vitest-environment jsdom
import { act } from 'react';
import { expect, it, vi } from 'vitest';
import { newProject, newUnit } from '../src/core/factory';
import { tab } from './support/clonedEditor';
import { addNew, atlantis, buttonByText, click, key, mountApp, openAdd, typeInto, waitForFrame } from './support/renderer';

/** "Back to …" and "Return to …" controls in the editor pane (the stacked layout's "Back to the list" aside). */
const backLinks = (c: ParentNode) => Array.from(c.querySelectorAll('#main button:not(.rj-split-back)')).filter(b => /^(Back|Return) to /.test(b.textContent!));

it('keeps Mod properties alive behind the chooser, with no back link from the side list', async () => {
  const c = await mountApp(atlantis());
  const name = c.querySelector<HTMLInputElement>('main input[type=text]')!;
  await act(async () => name.focus());
  await openAdd(c);
  expect(backLinks(c)).toEqual([]);
  await click(buttonByText(c.querySelector('#side')!, 'Mod properties')!);
  expect(document.activeElement).toBe(name);
});

it('leaves the rail out of keyboard navigation on Add and restores a filtered file on return', async () => {
  const c = await mountApp(atlantis());
  const rail = c.querySelector<HTMLElement>('#preview')!;
  await click(buttonByText(rail, /^Files/)!);
  const find = rail.querySelector<HTMLInputElement>('[aria-label="Find in this file"]')!;
  await typeInto(find, 'UNIT');
  const code = rail.querySelector('pre')!;
  code.scrollTop = 45;
  await openAdd(c, 'Everything you can create');
  expect(rail.hidden).toBe(true);
  expect(c.querySelector('a[href="#preview"]')).toBeNull();
  await key(window, { key: 'F6' });
  expect(document.activeElement?.id).toBe('side');
  await key(window, { key: 'F6', shiftKey: true });
  expect(document.activeElement?.id).toBe('main');
  await click(buttonByText(c.querySelector('#side')!, 'Mod properties')!);
  expect(rail.hidden).toBe(false);
  expect(rail.querySelector<HTMLInputElement>('[aria-label="Find in this file"]')?.value).toBe('UNIT');
  expect(rail.querySelector('pre')?.scrollTop).toBe(45);
  expect(rail.querySelector('pre')?.getAttribute('aria-label')).toBe(code.getAttribute('aria-label'));
});

it('keeps standalone rules full width through an edit and restores the preview on return', async () => {
  const c = await mountApp(atlantis());
  const side = c.querySelector<HTMLElement>('#side')!;
  const main = c.querySelector<HTMLElement>('#main')!;
  const rail = c.querySelector<HTMLElement>('#preview')!;
  await click(buttonByText(side, /^Wave Rider/)!);
  await tab(c, 'Abilities');
  const origin = document.activeElement;
  await click(buttonByText(rail, /^Files/)!);
  const find = rail.querySelector<HTMLInputElement>('[aria-label="Find in this file"]')!;
  await typeInto(find, 'UNIT');
  const path = rail.querySelector('pre')!.getAttribute('aria-label');

  await openAdd(c, 'Change a game rule');
  await waitForFrame();
  expect(rail.hidden).toBe(true);
  expect(c.querySelector('a[href="#preview"]')).toBeNull();
  expect(backLinks(c)).toEqual([]);
  await click(buttonByText(main, /^Gain experience/)!);
  const value = main.querySelector<HTMLInputElement>('[data-rule="EXPERIENCE_PER_LEVEL"] input')!;
  await act(async () => value.focus());
  await typeInto(value, '18');
  expect(value.value).toBe('18');
  expect(rail.hidden).toBe(true);
  expect(main.parentElement?.classList.contains('rj-two')).toBe(true);
  await key(window, { key: 'F6' });
  expect(document.activeElement).toBe(side);
  await key(window, { key: 'F6', shiftKey: true });
  expect(document.activeElement).toBe(main);

  await click(buttonByText(side, /^Wave Rider/)!);
  expect(document.activeElement).toBe(origin);
  expect(rail.hidden).toBe(false);
  expect(c.querySelector('a[href="#preview"]')).toBeTruthy();
  expect(rail.querySelector<HTMLInputElement>('[aria-label="Find in this file"]')?.value).toBe('UNIT');
  expect(rail.querySelector('pre')?.getAttribute('aria-label')).toBe(path);
  await key(window, { key: 'F6' });
  expect(document.activeElement).toBe(rail);
  await click(buttonByText(side, /^Seafaring World/)!);
  expect(rail.hidden).toBe(false);
  expect(main.parentElement?.classList.contains('rj-wide-rail')).toBe(true);
});

it('restores unsaved work, a local search and actual field focus via the side list', async () => {
  const c = await mountApp(atlantis());
  const main = c.querySelector('main')!;
  const side = c.querySelector('#side')!;
  await click(buttonByText(side, /^Wave Rider/)!);
  await typeInto(main.querySelector<HTMLInputElement>('[data-field="name"] input')!, 'Wave Rider II');
  await tab(c, 'Abilities');
  const search = main.querySelector<HTMLInputElement>('[data-field="Unit_FreePromotions"] input[type=search]')!;
  await act(async () => search.focus());
  await typeInto(search, 'drill');
  main.scrollTop = 325;
  await openAdd(c, 'Everything you can create');
  expect(c.querySelectorAll('#editor-heading')).toHaveLength(1);
  expect(main.querySelector('[data-field="Unit_FreePromotions"]')).toBeNull();
  await typeInto(main.querySelector<HTMLInputElement>('input[type=search]')!, 'no such goal');
  main.scrollTop = 0;
  await click(buttonByText(side, /^Wave Rider II/)!);
  await waitForFrame();
  expect(main.querySelector('[role=tab][aria-selected=true]')?.textContent).toContain('Abilities');
  expect(document.activeElement === search).toBe(true);
  expect(search.value).toBe('drill');
  expect(main.scrollTop).toBe(325);
  expect(c.querySelector('.fc-explain-group[aria-current=true]')?.textContent).toContain('Wave Rider II');
});

it('brings a newly generated item to the front of the summary once analysis catches up', async () => {
  const project = atlantis();
  const c = await mountApp(project);
  await addNew(c, 'Unit');
  await waitForFrame();
  const first = c.querySelector('.fc-explain-group')!;
  expect(first.getAttribute('aria-current')).toBe('true');
  expect(first.textContent).toContain('New Unit');
  expect(c.querySelectorAll('.fc-explain-group')).toHaveLength(project.components.length + 1);
});

it('offers no previous item for a blank project', async () => {
  const c = await mountApp(newProject('M', 'T'));
  await openAdd(c);
  expect(backLinks(c)).toEqual([]);
});

it('offers one "Back to" the item a link in it opened a page from, and returns to its tab', async () => {
  const project = atlantis();
  project.pack = { files: [{ sourceAssetId: 'no-file', purpose: 'support', name: 'Trees.dds', target: '' }] };
  const c = await mountApp(project);
  const main = c.querySelector<HTMLElement>('#main')!;
  await click(buttonByText(c.querySelector('#side')!, /^Wave Rider/)!);
  await tab(c, 'Abilities');
  const rail = c.querySelector<HTMLElement>('#preview')!;
  const fold = rail.querySelector<HTMLDetailsElement>('.fc-problems-fold')!;
  if (!fold.open) await click(fold.querySelector('summary')!);
  await click(buttonByText(rail, 'Open Maps and media')!);
  expect(main.querySelector('h1')?.textContent).toBe('Maps and media');
  expect(backLinks(c).map(b => b.textContent)).toEqual(['Back to Wave Rider']);
  await click(backLinks(c)[0]!);
  await waitForFrame();
  expect(main.querySelector('[role=tab][aria-selected=true]')?.textContent).toContain('Abilities');
});

it('keeps Add and search available as the last row moves on resize, without stealing focus', async () => {
  const resize = new Map<Element, () => void>();
  vi.stubGlobal('ResizeObserver', class {
    private measure: () => void;
    constructor(measure: () => void) { this.measure = measure; }
    observe(element: Element) { resize.set(element, this.measure); }
    disconnect() { for (const [el, fn] of resize) if (fn === this.measure) resize.delete(el); }
  });
  try {
    const project = newProject('Fleet', 'T');
    for (let i = 1; i <= 8; i++) project.components.push(newUnit('Ship ' + i));
    const c = await mountApp(project);
    // The whole side column scrolls (no keyhole list): it keeps the open row in view.
    const side = c.querySelector<HTMLElement>('#side')!;
    const panel = c.querySelector<HTMLElement>('#components-body')!;
    const rows = panel.querySelector<HTMLElement>('#component-rows')!;
    const ship = buttonByText(rows, /^Ship 8/)!;
    const add = buttonByText(panel, 'Add to your mod')!;
    const find = panel.querySelector<HTMLInputElement>('#find-component')!;
    expect(rows.contains(add)).toBe(false);
    expect(rows.contains(find)).toBe(false);
    side.style.overflowY = 'auto';
    let height = 160;
    side.getBoundingClientRect = () => new DOMRect(0, 0, 180, height);
    ship.getBoundingClientRect = () => new DOMRect(0, 420 - side.scrollTop, 180, 60);
    await click(ship);
    expect(side.scrollTop).toBe(320);
    await tab(c, 'Abilities');
    const focus = document.activeElement;
    height = 100;
    resize.get(side)!();
    expect(ship.getBoundingClientRect().bottom).toBe(height);
    expect(document.activeElement).toBe(focus);
    side.scrollTop = 0;
    side.dispatchEvent(new Event('scroll'));
    resize.get(side)!();
    expect(side.scrollTop).toBe(0);
    await click(add);
    expect(backLinks(c)).toEqual([]);
    await click(ship);
    expect(document.activeElement).toBe(focus);
    expect(ship.getBoundingClientRect().bottom).toBe(height);
    await key(window, { key: 'f', ctrlKey: true });
    expect(document.activeElement).toBe(find);
  } finally {
    vi.unstubAllGlobals();
  }
});
