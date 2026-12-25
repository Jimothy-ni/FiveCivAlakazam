// @vitest-environment jsdom
/**
 * Undo and Redo of every edit there is: each kind's editor (the fullest item of it in the examples and fixtures), every
 * change of a game item, Mod properties and the pages are opened in the real app, every tab and fold, and each box, tick,
 * choice, picker and button there is used once. Where that changes the project it must be ONE step with a name; the
 * Undo button must give exactly the project from before, and the boxes on the page what they showed; Redo exactly what
 * the edit made.
 *
 * A box two editors share (by its key) is used in the first of them; UNDO_WALK=all uses it in each, which takes long.
 */
import { describe, expect, it } from 'vitest';
import { act } from 'react';
import App from '../src/renderer/src/App';
import { StateProvider, useAppState, type AppState } from '../src/renderer/src/state';
import type { ModProject } from '../src/core/types';
import type { PackFile } from '../src/core/packFiles';
import { newMapPack } from '../src/core/mapPacks';
import { click, fakeFiveCam, render, unmountAll } from './support/renderer';
import { editorKey, sourceProjects } from './support/issueWalk';

const PICTURE = { fileName: 'new.png', originalName: 'new.png', width: 256, height: 256 };

let app: ReturnType<typeof useAppState>;
function Probe() {
  app = useAppState();
  return null;
}
const now = (): AppState => app.state;
const tick = () => act(async () => { await new Promise((r) => setTimeout(r, 0)); });
/** As it is saved: a key set to nothing is one not there. */
const saved = (p: ModProject | null) => JSON.stringify(p);

const CONTROLS = 'input, select, textarea, button';
/** Buttons that only show something, or leave the place (each has its own test, or changes nothing). */
const SHOWS = '[role=tab], .rj-help, .rj-text-btn, .rj-tip-close, [aria-expanded], [aria-haspopup], .rj-term, [role=option]';
const usable = (el: Element) => !(el as HTMLButtonElement).disabled && !el.closest('[hidden], fieldset:disabled') && el.getAttribute('aria-disabled') !== 'true'
  && !(el instanceof HTMLButtonElement && el.matches(SHOWS)) && !(el instanceof HTMLInputElement && el.type === 'file');

// (Not `labels`: jsdom goes through the whole page for each.)
const nameOf = (el: Element) => (el.getAttribute('aria-label') ?? document.getElementById(el.getAttribute('aria-labelledby')?.split(' ')[0] ?? '')?.textContent ?? el.closest('label')?.textContent ?? el.textContent ?? '').replace(/\s+/g, ' ').trim().slice(0, 70);
/** One of each: of the same button beside every line of a list, or the ticks of one list, one is used. */
const sorts = new WeakMap<Element, string>();
const sort = (el: Element) => sorts.get(el) ?? sorts.set(el, sortOf(el)).get(el)!;
const sortOf = (el: Element) => {
  // A leader has the same boxes for each situation and line, a text the same ones in each language.
  const family = /^(Diplomacy_Responses|translations)\b/.exec(el.closest<HTMLElement>('[data-field]')?.dataset.field ?? '')?.[1];
  const field = family ?? el.closest<HTMLElement>('[data-field]')?.dataset.field ?? '';
  const words = el instanceof HTMLButtonElement ? nameOf(el).split(/[ ,:]/).slice(0, 2).join(' ')
    : family || el.matches('[type=checkbox], [type=radio]') ? '' : nameOf(el).replace(/\d+|(Zed)+/g, '');
  return [el.tagName, el.getAttribute('type') ?? '', el.getAttribute('role') ?? '', field, words].join('|');
};
const WHOLE = process.env.UNDO_WALK === 'all';
const everUsed = new Set<string>();

/** What the boxes of the page show. */
const shown = () => Array.from(document.querySelectorAll<HTMLInputElement>('#main input, #main select, #main textarea'))
  .map((el) => `${sort(el)}=${el.matches('[type=checkbox], [type=radio]') ? el.checked : el.value}`).join('\n');

async function openFolds() {
  for (let round = 0; round < 5; round++) {
    for (const head of document.querySelectorAll('#main .fc-pack-head[aria-expanded=false]')) await click(head);
    const closed = Array.from(document.querySelectorAll<HTMLDetailsElement>('#main details:not([open])'));
    if (!closed.length) return;
    await act(async () => { for (const d of closed) { d.open = true; d.dispatchEvent(new Event('toggle')); } });
  }
}

const set = (el: Element, value: string, type: string) => {
  const proto = el instanceof HTMLTextAreaElement ? HTMLTextAreaElement : el instanceof HTMLSelectElement ? HTMLSelectElement : HTMLInputElement;
  Object.getOwnPropertyDescriptor(proto.prototype, 'value')!.set!.call(el, value);
  el.dispatchEvent(new Event(type, { bubbles: true }));
};

/** Use a control as a person would; false when there was nothing to do with it. */
async function use(el: Element): Promise<boolean> {
  await act(async () => (el as HTMLElement).focus());
  if (el instanceof HTMLSelectElement) {
    const other = Array.from(el.options).find((o) => o.value !== el.value && !o.disabled && o.value !== '');
    if (!other) return false;
    await act(async () => set(el, other.value, 'change'));
  } else if (el.getAttribute('role') === 'combobox') {
    await click(el);
    const other = Array.from(document.querySelectorAll('[role=option]')).find((o) => o.textContent?.trim() !== (el as HTMLInputElement).placeholder && !/^(Keep|None|Choose|No )/.test(o.textContent ?? ''));
    if (!other) return false;
    await act(async () => { other.dispatchEvent(new MouseEvent('click', { bubbles: true, cancelable: true })); });
  } else if (el.matches('[type=checkbox], [type=radio], button')) {
    if ((el as HTMLInputElement).type === 'radio' && (el as HTMLInputElement).checked) return false;
    await click(el);
    // Asked first: yes.
    const yes = document.querySelector<HTMLButtonElement>('dialog[open] .rj-danger, dialog[open] .rj-btn:not(.rj-secondary, .rj-quiet)');
    if (yes && !yes.disabled) await click(yes);
  } else if (el instanceof HTMLInputElement && el.type === 'number') {
    const v = Number(el.value || el.min || '0');
    await act(async () => set(el, String(el.max !== '' && v + 1 > Number(el.max) ? v - 1 : v + 1), 'input'));
  } else if (el instanceof HTMLInputElement && el.type === 'color') {
    await act(async () => set(el, el.value === '#123456' ? '#654321' : '#123456', 'input'));
  } else {
    const was = (el as HTMLInputElement).value;
    const next = /hex/i.test(nameOf(el)) ? '#13579b' : el instanceof HTMLTextAreaElement ? `${was}\nZed` : `${was}Zed`;
    await act(async () => set(el, next, 'input'));
  }
  // What a box keeps until it is left is saved by leaving it.
  if (el.isConnected) await act(async () => { (el as HTMLElement).blur(); });
  await tick();
  return true;
}

const undoButtons = () => Array.from(document.querySelectorAll<HTMLButtonElement>('.fc-history button'));

interface Tally { changed: number; used: Set<string>; bad: string[] }

/** Use every control on the page as it stands, each change undone, redone and undone again. */
async function usePage(where: string, selection: string, tally: Tally) {
  const used = WHOLE ? new Set<string>() : everUsed;
  for (;;) {
    await openFolds();
    const el = Array.from(document.querySelectorAll('#main ' + CONTROLS.split(', ').join(', #main ')))
      .find((x) => !used.has(sort(x)) && usable(x));
    if (!el) return;
    const kind = sort(el);
    used.add(kind);
    const at = `${where}: ${el.tagName.toLowerCase()} “${nameOf(el)}” (${el.closest<HTMLElement>('[data-field]')?.dataset.field ?? 'no key'})`;
    const before = saved(now().project);
    const boxes = shown();
    const steps = now().history?.past.length ?? 0;
    const tab = document.querySelector('#main .editor-tabs [aria-selected=true]')?.textContent;
    if (!(await use(el))) continue;
    const after = saved(now().project);
    const left = now().selection !== selection;
    const fail = (why: string) => { tally.bad.push(`${at}: ${why}`); };
    if (after !== before) {
      tally.changed++;
      tally.used.add(kind);
      const more = (now().history?.past.length ?? 0) - steps;
      // An Undo beside the last change took that change back: Redo does it again.
      if (more === -1 && /^Undo\b/.test(nameOf(el))) {
        await click(undoButtons()[1]!);
        if (saved(now().project) !== before) fail('Redo after it does not give the project from before');
        continue;
      }
      // The search text kept with a change to the game rules is no change to the mod.
      if (kind.includes('|ext.ruleFilter|')) {
        if (more !== 0) fail('a search is a step');
        continue;
      }
      if (more !== 1) fail(`${more} steps`);
      const name = undoButtons()[0]!.getAttribute('aria-label') ?? '';
      if (!/^Undo: \S/.test(name) || /^Undo: Change,/.test(name)) fail(`called “${name}”`);
      await click(undoButtons()[0]!);
      await tick();
      // The very control is marked, not the list it is in.
      if (el.isConnected && !left && el.matches('input, select, textarea') && el.closest('[data-field]')) {
        for (const from = performance.now(); performance.now() - from < 1000 && !document.querySelector('.fc-shown');) await tick();
        const marks = Array.from(document.querySelectorAll('.fc-shown'));
        const radio = (el as HTMLInputElement).type === 'radio';
        if (!radio && !marks.some((m) => m === el || (m.contains(el) && m.querySelectorAll('input, select, textarea').length === 1))) fail(`marks ${marks.length ? 'more than the box' : 'nothing'}`);
        for (const m of marks) m.classList.remove('fc-shown');
      }
      if (saved(now().project) !== before) fail('Undo does not give the project from before');
      else if (now().selection === selection && document.querySelector('#main .editor-tabs [aria-selected=true]')?.textContent === tab) {
        await openFolds();
        const back = shown();
        // (An item opened anew has the boxes it adds with as at first; what was picked or typed for a button is used up by it.)
        if (back !== boxes && !left && !/^(Apply |Give it this name)/.test(nameOf(el))) {
          const [a, b] = [boxes.split('\n'), back.split('\n')];
          fail(`Undo leaves a box as it was: ${a.filter((x) => !b.includes(x)).slice(0, 2).join(' ; ')} → ${b.filter((x) => !a.includes(x)).slice(0, 2).join(' ; ')}`);
        }
      } else fail(`Undo went to ${now().selection}, not to where the change was made`);
      await click(undoButtons()[1]!);
      if (saved(now().project) !== after) fail('Redo does not give the project from after');
      // Back once more after a choice or a button, which may have taken other controls away.
      if (!el.isConnected || !el.matches('textarea, input:not([role=combobox], [type=checkbox], [type=radio])')) {
        await click(undoButtons()[0]!);
        if (saved(now().project) !== before) fail('Undo after Redo does not give the project from before');
      }
    }
    for (const d of document.querySelectorAll<HTMLDialogElement>('dialog[open]')) await act(async () => { d.dispatchEvent(new Event('cancel', { cancelable: true })); });
    if (now().selection !== selection) {
      await act(async () => app.dispatch({ type: 'select', selection }));
      await tick();
    }
  }
}

async function open(project: ModProject, selection: string) {
  await unmountAll();
  let n = 0;
  fakeFiveCam(project, { importAsset: () => Promise.resolve({ ...PICTURE, id: `new${++n}`, fileName: `new${n}.png` }) });
  await render(<StateProvider><App /><Probe /></StateProvider>);
  await tick();
  await act(async () => app.dispatch({ type: 'select', selection }));
  await tick();
}

/** The fullest item of each editor. */
const EDITORS = (() => {
  const out = new Map<string, { project: ModProject; id: string; size: number }>();
  for (const { project } of sourceProjects()) for (const c of project.components) {
    const key = editorKey({ component: c } as Parameters<typeof editorKey>[0]);
    const size = JSON.stringify(c).length;
    if (size > (out.get(key)?.size ?? 0)) out.set(key, { project, id: c.id, size });
  }
  // With a few others beside it, not the whole project: each edit has the app work all of it out anew.
  return [...out].sort(([a], [b]) => (a < b ? -1 : 1)).map(([key, { project, id }]) => {
    const own = project.components.find((c) => c.id === id)!;
    const beside = ['civilization', 'unit', 'building', 'promotion'].flatMap((area) => project.components.find((c) => c.area === area && c.id !== id) ?? []);
    return [key, { project: { ...project, components: [own, ...beside] } as ModProject, id }] as const;
  });
})();
const projectWith = (has: (p: ModProject) => boolean) => sourceProjects().map((s) => s.project).find(has)!;
const withRules = (p: ModProject): ModProject => ({ ...p, properties: { ...p.properties, modRelationships: [{ relation: 'dependency', target: 'mod', id: '11111111-2222-3333-4444-555555555555', title: 'Other' }] } });
const withFile = (file: Omit<PackFile, 'sourceAssetId'>) => {
  const p = projectWith((x) => x.components.some((c) => c.area === 'civilization'));
  return { ...p, assets: [...p.assets, { ...PICTURE, id: 'file', fileName: file.name, originalName: file.name }], pack: { files: [{ sourceAssetId: 'file', ...file }] } };
};
const PAGES = [
  ['properties', { project: withRules(projectWith(() => true)), id: 'properties' }],
  ['page:rules', { project: projectWith((p) => p.components.some((c) => c.area === 'defines')), id: 'page:rules' }],
  ['page:media with music', { project: withFile({ name: 'song.mp3', purpose: 'track', target: '', tag: 'OWN' }), id: 'page:media' }],
  ['page:media with a map', { project: withFile({ name: 'isles.civ5map', purpose: 'map', target: '', map: newMapPack('isles.civ5map') }), id: 'page:media' }],
  ['page:media with a model', { project: withFile({ name: 'boat.gr2', purpose: 'model', target: '' }), id: 'page:media' }],
] as const;

describe('Undo and Redo', () => {
  let changes = 0;
  it.each<readonly [string, { project: ModProject; id: string }]>([...PAGES, ...EDITORS])('take back and put back every edit of %s', async (name, { project, id }) => {
    const tally: Tally = { changed: 0, used: new Set(), bad: [] };
    await open(project, id);
    const tabs = document.querySelectorAll('#main .editor-tabs [role=tab]').length;
    for (let i = 0; i < Math.max(1, tabs); i++) {
      const tab = document.querySelectorAll('#main .editor-tabs [role=tab]')[i];
      if (tab) await click(tab);
      await tick();
      await usePage(`${name}${tab ? ` / ${tab.textContent}` : ''}`, id, tally);
    }
    if (WHOLE) process.stdout.write(`TALLY ${name}: ${tally.changed} changes, ${tally.used.size} sorts\n`);
    expect(tally.bad).toEqual([]);
    if (WHOLE) expect(tally.changed, `edits of ${name}`).toBeGreaterThan(1);
    changes += tally.changed;
  }, 600_000);

  it('and that was a great many', () => {
    expect(changes).toBeGreaterThan(1000);
  });
});
