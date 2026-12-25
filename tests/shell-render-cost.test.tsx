// @vitest-environment jsdom
/**
 * Every keystroke re-rendered the whole app.
 * The analysis is now deferred behind the keystroke, side-list rows are
 * memoised on plain values with their problem counts read from one map, and
 * components that only dispatch read a dispatch-only context.
 */
import { describe, expect, it, vi } from 'vitest';
import { act, memo } from 'react';
import { mountStarter, openAbility } from './perf/abilityEditor';
import { makeBenchProject } from './perf/fixtures';
import { click, mountApp, mountElement, typeInto } from './support/renderer';
import { PreviewPane } from '../src/renderer/src/PreviewPane';
import { StateProvider, useAppDispatch, useAppState, type Action } from '../src/renderer/src/state';
import { AnalysisProvider, countByComponent, countsFor, LARGE_MOD } from '../src/renderer/src/analysis';
import { newUnit } from '../src/core/factory';
import type { ModProject, ValidationIssue } from '../src/core/types';

// Side-list rows name their kind through kindLabel: counting its calls counts row renders.
const kindCalls = vi.hoisted(() => ({ n: 0 }));
vi.mock('../src/renderer/src/editors/registry', async (importOriginal) => {
  const m = await importOriginal<typeof import('../src/renderer/src/editors/registry')>();
  return { ...m, kindLabel: (k: Parameters<typeof m.kindLabel>[0]) => (kindCalls.n++, m.kindLabel(k)) };
});

// The drawn lines of the summary and of the problem list, and the pickers' items worked out (one class each).
const drawn = vi.hoisted(() => ({ lines: 0, problems: 0, classes: 0 }));
vi.mock('../src/renderer/src/ui', async (importOriginal) => {
  const m = await importOriginal<typeof import('../src/renderer/src/ui')>();
  return { ...m, ArrowWords: (p: Parameters<typeof m.ArrowWords>[0]) => (drawn.lines++, m.ArrowWords(p)) };
});
vi.mock('../src/renderer/src/editors/shared/widgets', async (importOriginal) => {
  const m = await importOriginal<typeof import('../src/renderer/src/editors/shared/widgets')>();
  return { ...m, ProblemWords: (p: Parameters<typeof m.ProblemWords>[0]) => (drawn.problems++, m.ProblemWords(p)) };
});
vi.mock('../src/core/itemView', async (importOriginal) => {
  const m = await importOriginal<typeof import('../src/core/itemView')>();
  return { ...m, classAsWritten: (...a: Parameters<typeof m.classAsWritten>) => (drawn.classes++, m.classAsWritten(...a)) };
});

// What the top bar showed at the moment each analysis ran; how many analyses
// ran; and how many times something walked a whole analysis's problem list
// with for…of, which only the per-component count does (rows look up counts).
const seen = vi.hoisted(() => ({ topBar: [] as (string | null | undefined)[], analyses: 0, walks: 0 }));
vi.mock('../src/core/analyze', async (importOriginal) => {
  const m = await importOriginal<typeof import('../src/core/analyze')>();
  return {
    ...m,
    analyzeProject: (p: Parameters<typeof m.analyzeProject>[0]) => {
      seen.topBar.push(document.querySelector('.fc-project')?.textContent);
      seen.analyses++;
      const a = m.analyzeProject(p);
      const allIssues = [...a.allIssues];
      const walk = allIssues[Symbol.iterator].bind(allIssues);
      Object.defineProperty(allIssues, Symbol.iterator, {
        value: () => {
          seen.walks++;
          return walk();
        },
      });
      return { ...a, allIssues };
    },
  };
});


const propertiesName = (c: HTMLElement) => c.querySelector('main input[type=text]') as HTMLInputElement;

describe('the cost of a keystroke', () => {
  it('a keystroke in Mod properties re-renders no side-list row', async () => {
    const c = await mountApp(makeBenchProject(40));
    expect(c.querySelectorAll('#component-rows .fc-nav').length).toBe(41);
    kindCalls.n = 0;
    await typeInto(propertiesName(c), 'Benchmark renamed');
    expect(kindCalls.n).toBe(0);
  });

  it('a keystroke in a component re-renders only its own row', async () => {
    const c = await mountApp(makeBenchProject(40));
    await click(c.querySelectorAll('#component-rows .fc-nav')[5]!);
    kindCalls.n = 0;
    await typeInto(c.querySelector('.editor [data-field="name"] input[type=text]') as HTMLInputElement, 'Renamed building');
    // Its row, and the editor's own Delete wording: not the forty other rows.
    expect(kindCalls.n).toBeLessThanOrEqual(3);
    expect(c.querySelectorAll('#component-rows .fc-nav')[5]!.textContent).toContain('Renamed building');
  });

  it('the analysis runs after the keystroke has been drawn, not before', async () => {
    const c = await mountApp(makeBenchProject(4));
    seen.topBar.length = 0;
    await typeInto(propertiesName(c), 'Deferred name');
    expect(seen.topBar.length).toBeGreaterThan(0);
    // Deferred: the top bar already showed the new name when the analysis ran.
    expect(seen.topBar[seen.topBar.length - 1]).toBe('Deferred name');
  });

  it('a dispatch-only reader does not re-render when the state changes', async () => {
    let renders = 0;
    let send: ReturnType<typeof useAppDispatch> | null = null;
    const Sender = memo(function Sender() {
      renders++;
      send = useAppDispatch();
      return null;
    });
    function Reader() {
      const { state } = useAppState();
      return <span id="sel">{state.selection}</span>;
    }
    const c = await mountElement(
      <StateProvider>
        <Sender />
        <Reader />
      </StateProvider>
    );
    await act(async () => send!({ type: 'select', selection: 'abc' }));
    expect(c.querySelector('#sel')!.textContent).toBe('abc');
    expect(renders).toBe(1);
  });

  it('counts problems once per analysis, not once per side-list row', async () => {
    const project = makeBenchProject(40);
    const c = await mountApp(project);
    expect(c.querySelectorAll('#component-rows .fc-nav').length).toBe(41);
    seen.analyses = 0;
    seen.walks = 0;
    await typeInto(propertiesName(c), 'Counted once');
    expect(seen.analyses).toBeGreaterThan(0);
    // One walk of the list per analysis (countByComponent), however many rows read it.
    expect(seen.walks).toBe(seen.analyses);
  });

  it('a keystroke draws only what it changes of the summary and the problems', async () => {
    const c = await mountApp(makeBenchProject(40));
    const rows = c.querySelectorAll('.fc-issues > li').length;
    expect(rows).toBeGreaterThan(40);
    await click(c.querySelectorAll('#component-rows .fc-nav')[4]!);
    Object.assign(drawn, { lines: 0, problems: 0 });
    await typeInto(c.querySelector('.editor [data-field="name"] input[type=text]') as HTMLInputElement, 'Renamed tech');
    // One part's lines and its problems: not the forty others'.
    expect(drawn.lines).toBeGreaterThan(0);
    expect(drawn.lines).toBeLessThan(12);
    expect(drawn.problems).toBeGreaterThan(0);
    expect(drawn.problems).toBeLessThan(12);
    expect(c.querySelector('.fc-issues')!.textContent).toContain('“Renamed tech”: its square');
    expect(c.querySelector('.fc-explain-group[aria-current=true] h3')!.textContent).toContain('Renamed tech');
  });

  /** The summary and the problems alone, with what sends an action and the state after it. */
  async function pane() {
    const of = { send: null as unknown as ReturnType<typeof useAppDispatch>, state: null as unknown as ReturnType<typeof useAppState>['state'] };
    const Sender = () => (Object.assign(of, { send: useAppDispatch(), state: useAppState().state }), null);
    const drawnIn = await mountElement(<StateProvider><Sender /><AnalysisProvider><PreviewPane /></AnalysisProvider></StateProvider>);
    const open = (project: ModProject, selection: string) => act(async () => {
      of.send({ type: 'loadProject', projectDir: '/p', project });
      of.send({ type: 'select', selection });
    });
    return Object.assign(of, { drawnIn, open });
  }

  it('after edits, shows what a window opened on the edited mod shows', async () => {
    // (The ids React gives are of the window, not of what it shows.)
    const shown = (c: HTMLElement) => c.innerHTML.replace(/ (id|for|aria-controls|aria-labelledby|data-text|popovertarget)="[^"]*"/g, '');
    const edited = await pane();
    const project = makeBenchProject(12);
    const ids = project.components.map((c) => c.id);
    await edited.open(project, ids[1]!);
    const edits: Action[] = [
      { type: 'updateComponent', id: ids[1]!, patch: { name: 'Granary of the Folk' } },
      { type: 'updateComponent', id: ids[2]!, patch: { name: 'Tech 3' } },
      { type: 'updateComponent', id: ids[3]!, patch: { ext: { availability: { mode: 'wonder' } } } as never },
      { type: 'select', selection: ids[3]! },
      { type: 'updateComponent', id: ids[0]!, patch: { name: '' } },
      { type: 'addComponent', component: newUnit('Scout of the Hills') },
      { type: 'removeComponent', id: ids[4]! },
      { type: 'select', selection: ids[6]! },
      // The first part is where it was when none is open: only its mark goes.
      { type: 'select', selection: ids[0]! },
      { type: 'select', selection: 'properties' },
    ];
    for (const edit of edits) {
      await act(async () => edited.send(edit));
      const fresh = await pane();
      await fresh.open(edited.state.project!, edited.state.selection);
      expect(shown(edited.drawnIn), JSON.stringify(edit)).toBe(shown(fresh.drawnIn));
    }
  });

  it('a large mod shows its analysis at once when it is opened, and before the next one leads to nothing that is gone', async () => {
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] });
    try {
      const { send, open, drawnIn } = await pane();
      const [first, second] = [makeBenchProject(LARGE_MOD), makeBenchProject(LARGE_MOD + 1)];
      await open(first, 'properties');
      expect(drawnIn.querySelectorAll('.fc-explain-group').length).toBe(LARGE_MOD + 1);
      await open(second, 'properties');
      expect(drawnIn.querySelectorAll('.fc-explain-group').length).toBe(LARGE_MOD + 2);
      const opens = () => Array.from(drawnIn.querySelectorAll('.fc-issues button')).map((b) => b.textContent);
      const [hall, gone] = [second.components[1]!, second.components[4]!];
      expect(opens()).toContain(`Open ${gone.name}`);
      seen.analyses = 0;
      await act(async () => send({ type: 'removeComponent', id: gone.id }));
      await act(async () => send({ type: 'updateComponent', id: hall.id, patch: { ext: { availability: { mode: 'wonder' } } } as never }));
      expect(seen.analyses).toBe(0);
      expect(opens()).not.toContain(`Open ${gone.name}`);
      expect(drawnIn.querySelector(`#explain-${hall.id} h3`)!.textContent).toMatch(/wonder/i);
    } finally {
      vi.useRealTimers();
    }
  });

  it('a large mod is analysed when typing pauses, not at each letter', async () => {
    const c = await mountApp(makeBenchProject(LARGE_MOD));
    // Its first analysis does not wait.
    expect(c.querySelectorAll('.fc-explain-group').length).toBe(LARGE_MOD + 1);
    await click(c.querySelectorAll('#component-rows .fc-nav')[1]!);
    const name = () => c.querySelector('.editor [data-field="name"] input[type=text]') as HTMLInputElement;
    const said = () => c.querySelector('.fc-explain-group[aria-current=true] h3')!.textContent;
    seen.analyses = 0;
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] });
    try {
      for (const text of ['Tower', 'Tower o', 'Tower of']) {
        await typeInto(name(), text);
        await act(async () => void vi.advanceTimersByTime(100));
      }
      expect(seen.analyses).toBe(0);
      expect(name().value).toBe('Tower of');
      expect(c.querySelectorAll('#component-rows .fc-nav')[1]!.textContent).toContain('Tower of');
      await act(async () => void vi.advanceTimersByTime(100));
      expect(seen.analyses).toBe(1);
      expect(said()).toContain('Tower of');
    } finally {
      vi.useRealTimers();
    }
  });

  it('works out the pickers’ items when the project changes, not when another part is opened', async () => {
    let send: ReturnType<typeof useAppDispatch> | null = null;
    const Sender = () => ((send = useAppDispatch()), null);
    await mountElement(<StateProvider><Sender /></StateProvider>);
    const project = makeBenchProject(4);
    drawn.classes = 0;
    await act(async () => send!({ type: 'loadProject', projectDir: "/p", project }));
    expect(drawn.classes).toBeGreaterThan(0);
    drawn.classes = 0;
    await act(async () => send!({ type: 'select', selection: project.components[1]!.id }));
    expect(drawn.classes).toBe(0);
  });

  it('counts problems per component', () => {
    const issue = (componentId: string | null, severity: 'error' | 'warning') => ({ componentId, severity, message: 'x' }) as ValidationIssue;
    const counts = countByComponent([issue('a', 'error'), issue('a', 'warning'), issue(null, 'warning'), issue('a', 'error')]);
    expect(countsFor(counts, 'a')).toEqual({ errors: 2, warnings: 1 });
    expect(countsFor(counts, 'properties')).toEqual({ errors: 0, warnings: 1 });
    expect(countsFor(counts, 'none')).toEqual({ errors: 0, warnings: 0 });
  });

  // How long it takes is a benchmark (tests/perf/keystroke.bench.ts).
  it('a keystroke in the unique ability with every fold open leaves the other boxes alone', async () => {
    const { app: c } = await mountStarter();
    const name = await openAbility(c);
    // Enough boxes to measure. (The game never reads
    // Trait_FreePromotions, so there is no checklist of every promotion.)
    expect(c.querySelectorAll('.editor input').length).toBeGreaterThan(90);
    await typeInto(name, 'warm');
    // A keystroke in the name must not touch the attributes of every box (some 940).
    const proto = Element.prototype as unknown as Record<'setAttribute' | 'removeAttribute', (...a: unknown[]) => unknown>;
    let writes = 0;
    const real = { set: proto.setAttribute, remove: proto.removeAttribute };
    proto.setAttribute = function (this: Element, ...a: unknown[]) {
      writes++;
      return real.set.apply(this, a);
    };
    proto.removeAttribute = function (this: Element, ...a: unknown[]) {
      writes++;
      return real.remove.apply(this, a);
    };
    try {
      await typeInto(name, 'Folk Spirit');
    } finally {
      proto.setAttribute = real.set;
      proto.removeAttribute = real.remove;
    }
    expect(writes).toBeLessThan(40);
  });
});
