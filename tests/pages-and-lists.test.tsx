// @vitest-environment jsdom
/**
 * A page opens at its top, or where it was left; the side list is moved through by key without the browser working out
 * each of its rows; and what is said of a picture that did not come in goes when one does.
 */
import { act } from 'react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { readFileSync } from 'node:fs';
import type { ArtAsset } from '../src/core/types';
import { newBuilding, newProject, newUnit } from '../src/core/factory';
import { editorTabs, field } from './support/clonedEditor';
import { atlantis, buttonByText, click, key, mountApp, openAdd, typeInto, unmountAll, wait } from './support/renderer';

afterEach(async () => { await unmountAll(); vi.unstubAllGlobals(); });

describe('the editor’s pane', () => {
  it('opens each place at its top, and a page where it was left, as it was left', async () => {
    const c = await mountApp(atlantis());
    const main = c.querySelector<HTMLElement>('#main')!;
    const go = (name: RegExp) => click(buttonByText(c.querySelector('#side')!, name)!);
    await go(/^Wave Rider/);
    main.scrollTop = 325;
    await go(/^Game rules/);
    expect(main.scrollTop).toBe(0);
    const topic = [...main.querySelectorAll<HTMLElement>('.fc-rule-list .rj-browse-row')][3]!;
    const heading = () => main.querySelector('.fc-rule-boxes h2')!.textContent;
    await click(topic);
    const chosen = heading();
    main.scrollTop = 480;
    await go(/^Maps and media/);
    expect(main.scrollTop).toBe(0);
    main.scrollTop = 90;
    // The part kept behind the pages has its place too.
    await go(/^Wave Rider/);
    expect(main.scrollTop).toBe(325);
    await go(/^Game rules/);
    expect([main.scrollTop, heading()]).toEqual([480, chosen]);
    await typeInto(main.querySelector<HTMLInputElement>('input[type=search]')!, 'healing');
    const found = heading();
    await go(/^Maps and media/);
    expect(main.scrollTop).toBe(90);
    // Another part starts at its top.
    await go(/^Seafaring World/);
    expect(main.scrollTop).toBe(0);
    await go(/^Game rules/);
    expect([main.scrollTop, heading()]).toEqual([480, found]);
    // Pressed again while there, it starts afresh.
    await go(/^Game rules/);
    expect(heading()).toBe('A few to start with');
  });

  it('opens a part again where it was left, whatever had the focus in it', async () => {
    const c = await mountApp(atlantis());
    const main = c.querySelector<HTMLElement>('#main')!;
    const go = (name: RegExp) => click(buttonByText(c.querySelector('#side')!, name)!);
    // As a browser does, and jsdom does not: a control that is given the focus is brought into sight, unless told not to.
    const focus = HTMLElement.prototype.focus;
    const spy = vi.spyOn(HTMLElement.prototype, 'focus').mockImplementation(function (this: HTMLElement, how?: FocusOptions) {
      focus.call(this, how);
      if (main.contains(this) && !how?.preventScroll) main.scrollTop = 7;
    });
    try {
      for (const inside of [false, true]) {
        await go(/^Wave Rider/);
        if (inside) await act(async () => main.querySelector<HTMLInputElement>('.editor input')!.focus());
        main.scrollTop = 325;
        await go(/^Game rules/);
        await go(/^Wave Rider/);
        expect(main.scrollTop, inside ? 'a box' : 'nothing').toBe(325);
        expect(main.contains(document.activeElement)).toBe(true);
      }
    } finally {
      spy.mockRestore();
    }
  });

  it('keeps nothing of it for another project', async () => {
    let offered!: () => void;
    const two = atlantis();
    const c = await mountApp(atlantis(), { onProjectOffered: (h) => { offered = h; return () => undefined; } });
    const main = () => c.querySelector<HTMLElement>('#main')!;
    const go = (name: RegExp) => click(buttonByText(c.querySelector('#side')!, name)!);
    await go(/^Game rules/);
    main().scrollTop = 480;
    await click(buttonByText(c, 'Close project')!);
    await wait(60);
    window.fiveCam.initialProject = () => Promise.resolve({ projectDir: '/tmp/y', project: two });
    await act(async () => { offered(); });
    await wait(20);
    await go(/^Game rules/);
    expect(main().scrollTop).toBe(0);
  });
});

describe('the parts of the mod in the side list', () => {
  it('are moved through by key, the browser never asked whether each is in sight', async () => {
    const asked = vi.fn(() => true);
    const proto = HTMLElement.prototype as { checkVisibility?: () => boolean };
    proto.checkVisibility = asked;
    vi.stubGlobal('CSS', { escape: (s: string) => s });
    const listeners: [string, EventListener][] = [];
    const add = document.addEventListener.bind(document);
    const spy = vi.spyOn(document, 'addEventListener').mockImplementation((type, fn) => { listeners.push([type, fn as EventListener]); add(type, fn as EventListener); });
    const watching: MutationObserver[] = [];
    vi.stubGlobal('MutationObserver', class extends MutationObserver {
      constructor(f: MutationCallback) { super(f); watching.push(this); }
    });
    try {
      const project = newProject('Fleet', 'T');
      for (let i = 1; i <= 12; i++) project.components.push(i % 3 ? newUnit('Ship ' + i) : newBuilding('Dock ' + i));
      const c = await mountApp(project);
      new Function(readFileSync('src/renderer/public/house/browse-list.js', 'utf8'))();
      const rows = () => [...c.querySelectorAll<HTMLElement>('#component-rows .rj-browse-row')];
      const open = () => rows().filter((r) => r.getAttribute('aria-current') === 'true').map((r) => r.textContent!.replace(/(\d+).*/, '$1'));
      const press = async (k: string) => { await key(document.activeElement!, { key: k }); await wait(5); };
      await click(rows()[1]!);
      asked.mockClear();
      await press('ArrowDown');
      expect([open(), document.activeElement]).toEqual([['Dock 3'], rows()[2]]);
      await press('End');
      expect(open()).toEqual(['Dock 12']);
      await press('Home');
      expect(open()).toEqual(['Ship 1']);
      expect(rows().map((r) => r.tabIndex)).toEqual([0, ...Array<number>(11).fill(-1)]);
      // A search leaves only its rows to move to.
      const find = c.querySelector<HTMLInputElement>('#find-component')!;
      await act(async () => find.focus());
      await typeInto(find, 'Dock');
      await act(async () => rows()[0]!.focus());
      await press('ArrowDown');
      expect(open()).toEqual(['Dock 6']);
      expect(asked).not.toHaveBeenCalled();
    } finally {
      spy.mockRestore();
      for (const w of watching) w.disconnect();
      for (const [type, fn] of listeners) document.removeEventListener(type, fn);
      delete proto.checkVisibility;
    }
  });

  it('keep their names for a screen reader out of sight, with the headings of what each does, and so do the other long lists', async () => {
    // A browser gives a screen reader an element with content-visibility: auto that is out of sight, and nothing inside it:
    // so one that is a control has its words in its aria-label, and no heading is inside one.
    const css = ['styles.css', 'gameTables.css'].map((f) => readFileSync(`src/renderer/src/${f}`, 'utf8').replace(/\/\*[\s\S]*?\*\//g, '')).join('\n');
    const skipped = [...css.matchAll(/([^{}]+)\{[^{}]*content-visibility:\s*auto[^{}]*\}/g)].map((m) => m[1]!.trim());
    expect(skipped).toEqual(['#component-rows > .fc-nav', '#preview .fc-explain-body', '.gt-rows > .rj-browse-row', '.fc-change-item .rj-browse-row']);
    const seen = new Set<string>();
    const check = (c: HTMLElement) => {
      for (const rule of skipped) for (const el of c.querySelectorAll<HTMLElement>(rule)) {
        seen.add(rule);
        expect(el.querySelector('h1, h2, h3, h4, [role=heading]'), rule).toBeNull();
        if (!el.matches('button')) continue;
        const label = el.getAttribute('aria-label') ?? '';
        const name = [...el.children].find((x) => x.textContent!.trim())!;
        const first = (name.firstChild?.textContent ?? '').trim();
        expect(first.length > 0 && label.startsWith(first), `${rule}: “${label}” for “${el.textContent}”`).toBe(true);
      }
    };
    const project = atlantis();
    project.components.push(newUnit(''));
    const c = await mountApp(project);
    const go = (name: RegExp) => click(buttonByText(c.querySelector('#side')!, name)!);
    await go(/^Wave Rider/);
    check(c);
    expect([...c.querySelectorAll('#component-rows > .fc-nav')].map((r) => r.getAttribute('aria-label'))).toEqual(
      [...c.querySelectorAll('#component-rows > .fc-nav')].map((r) => [r.querySelector('.fc-nav-name'), ...r.querySelectorAll('.rj-badge')].map((e) => e!.textContent).join(', ')));
    // Every part has its heading, drawn.
    const groups = [...c.querySelectorAll('#preview .fc-explain-group')];
    expect(groups.length).toBeGreaterThanOrEqual(project.components.length);
    expect(groups.filter((g) => !g.querySelector(':scope > h3')?.textContent?.trim())).toEqual([]);
    await go(/^Look up the game/);
    for (let i = 0; i < 100 && !c.querySelector('.gt-rows > .rj-browse-row'); i++) await wait(50);
    check(c);
    // Each list of the topic, those without figures too.
    for (const at of [1, 2, 3]) {
      await click(c.querySelectorAll<HTMLElement>('.gt-lists .rj-browse-row')[at]!);
      check(c);
    }
    await openAdd(c, 'Change a game item');
    await wait(20);
    check(c);
    expect([...seen].sort()).toEqual([...skipped].sort());
  });
});

describe('what is said of a picture that did not come in', () => {
  const asset = (name: string): ArtAsset => ({ id: name, fileName: `${name}.png`, originalName: name, width: 256, height: 256 });
  const give = async (el: Element, how: 'drop' | 'paste', file: File) => {
    const e = new Event(how, { bubbles: true, cancelable: true });
    Object.defineProperty(e, how === 'drop' ? 'dataTransfer' : 'clipboardData', { value: { files: [file] } });
    await act(async () => { el.dispatchEvent(e); });
    await wait(40);
  };
  const png = (name: string) => new File(['x'], name, { type: 'image/png' });

  it('goes with the next, whichever way it comes, and a new failure takes its place', async () => {
    const importAsset = vi.fn<() => Promise<ArtAsset | null>>();
    const project = newProject('P', 'T');
    project.components.push(newBuilding('Camp'));
    const c = await mountApp(project, { importAsset, saveMedia: async (_d, name) => asset(name) });
    await click(buttonByText(c.querySelector('#side')!, /^Camp/)!);
    for (const t of editorTabs(c)) if (!field(c, 'assets.icon')) await click(t);
    const box = () => field(c, 'assets.icon')!;
    const pick = async () => { await click(buttonByText(box(), /^(Import PNG|Replace image)/)!); await wait(20); };
    const fail = async () => { importAsset.mockRejectedValueOnce(new Error('That file is not a readable PNG image.')); await pick(); expect(box().textContent).toContain('The image could not be imported.'); };
    const quiet = (how: string) => expect(box().textContent, how).not.toMatch(/could not be imported|not a readable PNG/);
    await fail();
    await give(box().querySelector('button')!, 'drop', png('a.png'));
    quiet('dropped');
    await fail();
    await give(box().querySelector('button')!, 'paste', png('b.png'));
    quiet('pasted');
    await fail();
    importAsset.mockResolvedValueOnce(asset('c.png'));
    await pick();
    quiet('chosen');
    await fail();
    await click(buttonByText(box(), /^Undo: put back/)!);
    quiet('put back');
    await fail();
    await click(buttonByText(box(), /^Remove/)!);
    quiet('removed');
    await fail();
    await give(box().querySelector('button')!, 'drop', new File(['x'], 'notes.txt', { type: 'text/plain' }));
    quiet('another failure');
    expect(box().textContent).toContain('Choose a PNG, JPEG or WebP picture.');
  });

  it('says a picture is too large without decoding it', async () => {
    const decode = vi.fn(() => Promise.reject(new Error('decoded')));
    vi.stubGlobal('createImageBitmap', decode);
    const project = newProject('P', 'T');
    project.components.push(newBuilding('Camp'));
    const c = await mountApp(project, { saveMedia: async (_d, name) => asset(name) });
    await click(buttonByText(c.querySelector('#side')!, /^Camp/)!);
    for (const t of editorTabs(c)) if (!field(c, 'assets.icon')) await click(t);
    const jpeg = Uint8Array.from([0xff, 0xd8, 0xff, 0xc0, 0, 17, 8, 0x4e, 0x20, 0x75, 0x30, 3, 0, 0, 0]);
    await give(field(c, 'assets.icon')!.querySelector('button')!, 'drop', new File([jpeg], 'sky.jpg', { type: 'image/jpeg' }));
    expect(field(c, 'assets.icon')!.textContent).toContain('This picture is 30000×20000 pixels. Choose one up to 8192 pixels on each side.');
    expect(decode).not.toHaveBeenCalled();
  });
});
