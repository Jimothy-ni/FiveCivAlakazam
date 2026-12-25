// @vitest-environment jsdom
/**
 * Undo and Redo in the mounted app while other work comes in late: pictures that land after their tab was left, exports that
 * end after more edits, saves onto a pretend disk that clears unused files away. Random presses, seeded (SEEDS=1,2,3 for
 * others). Beside the app a list of every state is kept: each Undo must give the one before its step, and at the end the first.
 */
import { expect, it } from 'vitest';
import { act } from 'react';
import App from '../src/renderer/src/App';
import { StateProvider, useAppState } from '../src/renderer/src/state';
import { newBuilding, newCivilization, newProject, newPromotion, newUnit } from '../src/core/factory';
import { componentTypeName, normalizeTypePrefix, type TypeKind } from '../src/core/ids';
import { freezeDatabaseIds, loadProject } from '../src/core/migrate';
import { assetIdsOf, isNew, kindOf, type ModProject } from '../src/core/types';
import { click, fakeFiveCam, render, unmountAll } from './support/renderer';

let app: ReturnType<typeof useAppState>;
function Probe() {
  app = useAppState();
  return null;
}
const project = () => app.state.project!;
const steps = () => app.state.history?.past.length ?? 0;
const tick = (ms = 0) => act(async () => { await new Promise((r) => setTimeout(r, ms)); });
const all = <T extends Element = HTMLElement>(selector: string) => Array.from(document.querySelectorAll<T>(selector));
const words = (e: Element) => e.getAttribute('aria-label') ?? e.textContent ?? '';

/** The project without what an export fixes: links by the item they name. */
function plain(p: ModProject): string {
  const prefix = normalizeTypePrefix(p.properties.typePrefix);
  const unfixed = p.components.map((c) => ({ ...c, dbName: undefined, ...(isNew(c, 'civilization') ? { ext: { ...c.ext, leader: { ...c.ext.leader, dbName: undefined }, ability: { ...c.ext.ability, dbName: undefined } } } : {}) }));
  let text = JSON.stringify([{ ...p.properties, frozenTypePrefix: undefined }, unfixed, p.pack?.files ?? []]);
  for (const c of p.components) for (const kind of [kindOf(c), 'unitClass', 'buildingClass'] as TypeKind[]) text = text.split(`"${componentTypeName(kind, c, prefix)}"`).join(`"<${c.id}>"`);
  return text;
}

const set = (el: Element, value: string, type = 'input') => {
  const proto = el instanceof HTMLTextAreaElement ? HTMLTextAreaElement : el instanceof HTMLSelectElement ? HTMLSelectElement : HTMLInputElement;
  Object.getOwnPropertyDescriptor(proto.prototype, 'value')!.set!.call(el, value);
  el.dispatchEvent(new Event(type, { bubbles: true }));
};

it.each((process.env.SEEDS || '3,5').split(',').map(Number))('seed %i', async (seed) => {
  let at = seed * 104729;
  const random = () => { at = (Math.imul(at ^ (at >>> 15), 0x2c1b3c6d) + 0x9e3779b9) | 0; const t = Math.imul(at ^ (at >>> 12), 0x297a2d39); return ((t ^ (t >>> 15)) >>> 0) / 4294967296; };
  const pick = <T,>(list: readonly T[]): T => list[Math.floor(random() * list.length)]!;
  const press = async (list: readonly Element[]) => { if (list.length) await click(pick(list)); };
  await unmountAll();

  /** Files in the pretend project folder, work under way, and the names exports have fixed. */
  const disk = new Set<string>();
  const published = new Map<string, string>();
  let waiting: (() => void)[] = [];
  let pictures = 0;
  const now = (go: () => void) => { if (random() < 0.5) go(); else waiting.push(go); };
  fakeFiveCam({ ...newProject('M', 'me'), components: [{ ...newCivilization('Norse'), id: 'civ' }, { ...newUnit('Rider'), id: 'u' }, { ...newBuilding('Hall'), id: 'b' }, { ...newPromotion('Swift'), id: 'p' }] }, {
    importAsset: () => new Promise((resolve) => {
      const id = `n${++pictures}`;
      disk.add(`${id}.png`);
      now(() => resolve({ id, fileName: `${id}.png`, originalName: `${id}.png`, width: 256, height: 256 }));
    }),
    saveProject: (_dir, saved, kept = []) => {
      const p = saved as ModProject;
      const used = new Set(p.components.flatMap((c) => assetIdsOf(c)));
      const needed = new Set([...kept, ...p.assets.filter((a) => used.has(a.id)).map((a) => a.fileName)]);
      // One still on its way to the window is not cleared away.
      if (!waiting.length) for (const f of [...disk]) if (!needed.has(f)) disk.delete(f);
      return Promise.resolve();
    },
  });
  await render(<StateProvider><App /><Probe /></StateProvider>);
  await tick();
  const first = plain(project());
  const button = (back: boolean) => document.querySelectorAll('.fc-history button')[back ? 0 : 1]!;
  /** What each Undo must give, oldest first. */
  const before: string[] = [];

  const doing: [number, string, () => Promise<unknown>][] = [
    [8, 'item', () => press(all('#component-rows button'))],
    [7, 'tab', () => press(all('#main [role=tablist][aria-label=Sections] [role=tab]'))],
    [5, 'export', async () => {
      const [exported, session] = [freezeDatabaseIds(project()), app.state.session];
      await act(async () => now(() => {
        if (app.state.session !== session) return;
        for (const c of exported.components) if (c.dbName && !published.has(c.id)) published.set(c.id, c.dbName);
        app.dispatch({ type: 'adoptFrozenIds', exported, session });
      }));
    }],
    [8, 'what was under way ends', async () => { const done = waiting; waiting = []; await act(async () => done.forEach((go) => go())); }],
    [3, 'a save', () => tick(650)],
    [5, 'delete or duplicate', () => press(all('#main button').filter((e) => /^(Delete|Duplicate) /.test(e.textContent!)))],
    [5, 'picture', () => press(all('#main [data-field^="assets."] button').filter((e) => /^(Import|Replace|Remove)/.test(words(e))))],
    [4, 'an Undo beside it', () => press(all('#main button, #side button').filter((e) => /^Undo/.test(words(e))))],
    [20, 'typing', async () => {
      const boxes = all<HTMLInputElement>('#main input[type=text]:not([role=combobox]), #main input[type=number], #main textarea').filter((e) => !e.disabled);
      if (!boxes.length) return;
      const box = pick(boxes.slice(0, 12));
      await act(async () => { box.focus(); set(box, box.type === 'number' ? String(Math.floor(random() * 9)) : `${box.value}${pick(['a', 'b', 'Q'])}`); });
      await act(async () => box.blur());
    }],
    [8, 'a tick', () => press(all('#main input[type=checkbox]'))],
  ];
  const whole = doing.reduce((n, [share]) => n + share, 0);

  for (let i = 0; i < 130; i++) {
    const was = project();
    const had = steps();
    const dialog = document.querySelector('dialog[open]');
    const x = random();
    let what: string;
    if (!dialog && x < 0.22) {
      what = 'Undo';
      await click(button(true));
      if (had) {
        expect(plain(project()), `Undo at ${i}`).toBe(before.pop());
        await click(button(false));
        expect(project().components, `Redo at ${i}`).toEqual(was.components);
        await click(button(true));
      }
    } else if (!dialog && x < 0.28) {
      what = 'Redo';
      const could = !!app.state.history?.future.length;
      await click(button(false));
      if (could) before.push(plain(was));
    } else {
      if (dialog) {
        what = 'dialog';
        await click(dialog.querySelector('.rj-danger') ?? dialog.querySelector('button')!);
      } else {
        let share = random() * whole;
        const [, name, go] = doing.find(([s]) => (share -= s) < 0) ?? doing[0]!;
        what = name;
        await go();
      }
      const more = steps() - had;
      expect(more, `steps by ${what} at ${i}`).toBeLessThan(what.startsWith('what was under way') ? 9 : 2);
      if (more > 0) for (const step of app.state.history!.past.slice(-more)) before.push(plain(step.before.project));
      else if (more < 0) before.length += more;
      else expect(plain(project()), `no step by ${what} at ${i}`).toBe(plain(was));
    }
    for (const c of project().components) {
      if (published.has(c.id)) expect(c.dbName, `the published name of ${c.name} after ${what} at ${i}`).toBe(published.get(c.id));
      for (const id of assetIdsOf(c)) expect(disk.has(project().assets.find((a) => a.id === id)?.fileName ?? ''), `the file of ${id} after ${what} at ${i}`).toBe(true);
    }
  }
  expect(loadProject(JSON.parse(JSON.stringify(project())))).toEqual(JSON.parse(JSON.stringify(project())));
  for (let n = steps(); n > 0; n--) await act(async () => app.dispatch({ type: 'undo' }));
  expect(plain(project())).toBe(first);
}, 300_000);
