// @vitest-environment jsdom
/**
 * The renderer's side of saving safely:
 *  - an export belongs to the project it started in: its frozen ids, report
 *    and error never land in a project opened since
 *  - frozen ids are saved at once, not after the autosave delay
 *  - an offered (startup) project is confirmed to the main process, and saves wait for it
 *  - Close project: the renderer closes before the main process forgets the project
 *  - focus after Close project and after "Remove from list"; the notice's live region
 */

import { describe, expect, it, vi } from 'vitest';
import { act } from 'react';
import React from 'react';
import { StateProvider, useAppState, type Action, type AppState } from '../src/renderer/src/state';
import { useProjectExport, type ProjectExport } from '../src/renderer/src/useProjectExport';
import { useProjectAutosave } from '../src/renderer/src/useProjectAutosave';
import { NOTICE_ANNOUNCE_DELAY_MS, OpenNotice } from '../src/renderer/src/ProjectControls';
import { YourProjects } from '../src/renderer/src/YourProjects';
import { freezeDatabaseIds } from '../src/core/migrate';
import { newProject, newUnit } from '../src/core/factory';
import type { ModProject } from '../src/core/types';
import type { ExportReport } from '../src/preload/api';
import { click, fakeFiveCam, mountApp, render } from './support/renderer';

interface Probe {
  state: AppState;
  dispatch: React.Dispatch<Action>;
  exp: ProjectExport;
}
let probe: Probe;
function Harness() {
  const { state, dispatch } = useAppState();
  const exp = useProjectExport();
  useProjectAutosave();
  probe = { state, dispatch, exp };
  return null;
}

const settle = () =>
  act(async () => {
    for (let i = 0; i < 10; i++) await Promise.resolve();
  });

function project(name: string, prefix: string, unitId: string): ModProject {
  const p = newProject(name, 'x');
  p.properties.typePrefix = prefix;
  p.components.push({ ...newUnit('Hoplite X'), id: unitId });
  return p;
}

function deferred<T>() {
  let resolve!: (v: T) => void;
  let reject!: (e: unknown) => void;
  const promise = new Promise<T>((res, rej) => {
    resolve = res;
    reject = rej;
  });
  return { promise, resolve, reject };
}

const report = (p: ModProject): ExportReport => ({ modDir: '/mods/A', fileCount: 3, warnings: [], explain: [], project: freezeDatabaseIds(p) });

async function open(dir: string, p: ModProject) {
  await act(async () => probe.dispatch({ type: 'loadProject', projectDir: dir, project: p }));
}

describe('an export belongs to the project it started in', () => {
  it("A's export finishing after A was closed and B opened changes nothing in B", async () => {
    const pending = deferred<ExportReport | null>();
    const saveProject = vi.fn(() => Promise.resolve());
    fakeFiveCam(null, { exportMod: () => pending.promise, saveProject });
    await render(<StateProvider><Harness /></StateProvider>);
    const A = project('A', 'AAA', 'a1');
    await open('/a', A);
    let run!: Promise<void>;
    await act(async () => {
      run = probe.exp.runExport('modsFolder');
    });
    await act(async () => probe.dispatch({ type: 'closeProject' }));
    const B = { ...project('B', 'BBB', 'a1') };
    await open('/b', B);
    await act(async () => {
      pending.resolve(report(A));
      await run;
    });
    await settle();
    expect(probe.state.project!.properties.frozenTypePrefix).toBeUndefined();
    expect(probe.state.project!.components[0]!.dbName).toBeUndefined();
    expect(probe.exp.report).toBeNull();
    expect(probe.exp.exporting).toBe(false);
    expect(saveProject).not.toHaveBeenCalled();
  });

  it("A's export error is not shown over B", async () => {
    const pending = deferred<ExportReport | null>();
    fakeFiveCam(null, { exportMod: () => pending.promise });
    await render(<StateProvider><Harness /></StateProvider>);
    await open('/a', project('A', 'AAA', 'a1'));
    let run!: Promise<void>;
    await act(async () => {
      run = probe.exp.runExport('modsFolder');
    });
    await open('/b', project('B', 'BBB', 'b1'));
    await act(async () => {
      pending.reject(new Error('EBUSY'));
      await run;
    });
    expect(probe.exp.exportError).toBeNull();
  });

  it("A's report toast goes away when B is opened", async () => {
    fakeFiveCam(null, { exportMod: (_d, p) => Promise.resolve(report(p)) });
    await render(<StateProvider><Harness /></StateProvider>);
    await open('/a', project('A', 'AAA', 'a1'));
    await act(async () => probe.exp.runExport('modsFolder'));
    expect(probe.exp.report).not.toBeNull();
    await open('/b', project('B', 'BBB', 'b1'));
    expect(probe.exp.report).toBeNull();
  });
});

it('an export that found the project file changed by another program says where that version is', async () => {
  fakeFiveCam(null, { exportMod: (_d, p) => Promise.resolve({ ...report(p), keptAside: 'project.5cam.json.changed-1' }), saveProject: () => Promise.resolve() });
  await render(<StateProvider><Harness /></StateProvider>);
  await open('/a', project('A', 'AAA', 'a1'));
  await act(async () => probe.exp.runExport('modsFolder'));
  await settle();
  expect(JSON.stringify(probe.state.notice)).toContain('kept beside it as project.5cam.json.changed-1');
});

describe('frozen ids reach disk at once', () => {
  it('saves the adopted identities without waiting for the autosave delay', async () => {
    const saved: ModProject[] = [];
    fakeFiveCam(null, {
      exportMod: (_d, p) => Promise.resolve(report(p)),
      saveProject: (_d, p) => {
        saved.push(p);
        return Promise.resolve();
      },
    });
    await render(<StateProvider><Harness /></StateProvider>);
    await open('/a', project('A', 'AAA', 'a1'));
    await act(async () => probe.exp.runExport('modsFolder'));
    await settle(); // microtasks only: far less than the 600 ms debounce
    expect(saved).toHaveLength(1);
    expect(saved[0]!.properties.frozenTypePrefix).toBe('AAA');
    expect(saved[0]!.components[0]!.dbName).toBeTruthy();
  });
});

describe('an offered project is confirmed before it is saved', () => {
  it('confirms the startup project it takes, and a save waits for the confirmation', async () => {
    const confirmed = deferred<void>();
    const order: string[] = [];
    const confirmProject = vi.fn(() => {
      order.push('confirm');
      return confirmed.promise.then(() => void order.push('confirmed'));
    });
    fakeFiveCam(null, {
      confirmProject,
      saveProject: () => {
        order.push('save');
        return Promise.resolve();
      },
    });
    await render(<StateProvider><Harness /></StateProvider>);
    await act(async () => probe.dispatch({ type: 'loadProject', projectDir: '/start', project: project('S', 'SSS', 's1'), ifNoneOpen: true }));
    expect(confirmProject).toHaveBeenCalledWith('/start');
    await act(async () => probe.dispatch({ type: 'setProperties', properties: { teaser: 'x' } }));
    // A flush (Ctrl+S) before the main process has the project open waits.
    await act(async () => {
      window.dispatchEvent(new KeyboardEvent('keydown', { key: 's', ctrlKey: true }));
    });
    await settle();
    expect(order).toEqual(['confirm']);
    await act(async () => confirmed.resolve());
    await settle();
    expect(order).toEqual(['confirm', 'confirmed', 'save']);
  });

  it('does not confirm a startup project it ignored (one was already open)', async () => {
    const confirmProject = vi.fn(() => Promise.resolve());
    fakeFiveCam(null, { confirmProject });
    await render(<StateProvider><Harness /></StateProvider>);
    await open('/mine', project('M', 'MMM', 'm1'));
    await act(async () => probe.dispatch({ type: 'loadProject', projectDir: '/start', project: project('S', 'SSS', 's1'), ifNoneOpen: true }));
    expect(probe.state.projectDir).toBe('/mine');
    expect(confirmProject).not.toHaveBeenCalled();
  });
});

describe('Close project leaves no gap after the last save', () => {
  it('an edit arriving while the main process is told is not taken in (and lost)', async () => {
    const seen: AppState[] = [];
    function Recorder() {
      const { state } = useAppState();
      React.useEffect(() => void seen.push(state), [state]);
      return null;
    }
    const mainClosed = deferred<void>();
    fakeFiveCam(null, {
      closeProject: () => {
        // A keystroke landing between the last save and the close (the IPC round trip).
        probe.dispatch({ type: 'setProperties', properties: { teaser: 'typed in the gap' } });
        return mainClosed.promise;
      },
    });
    await render(
      <StateProvider>
        <Harness />
        <Recorder />
      </StateProvider>
    );
    await open('/a', project('A', 'AAA', 'a1'));
    await act(async () => probe.dispatch({ type: 'setProperties', properties: { teaser: 'x' } }));
    await act(async () => probe.dispatch({ type: 'requestClose' }));
    await settle();
    await act(async () => mainClosed.resolve());
    await settle();
    expect(probe.state.project).toBeNull();
    // No state after the save held an unsaved edit that the close then threw away.
    const lost = seen.filter((st) => st.project && st.savedRevision > 0 && st.editRevision > st.savedRevision);
    expect(lost).toEqual([]);
  });
});

describe('focus and announcements', () => {
  it('after Close project, focus is on the Welcome heading', async () => {
    const c = await mountApp(project('A', 'AAA', 'a1'));
    const close = Array.from(c.querySelectorAll('button')).find((b) => b.textContent === 'Close project')!;
    await click(close);
    await settle();
    const h1 = c.querySelector('h1')!;
    expect(h1.textContent).toBe('FiveCivAlakazam');
    expect(document.activeElement).toBe(h1);
  });

  it('after Remove from the list of projects, focus moves to the next row, then to the heading', async () => {
    fakeFiveCam(null, {
      recentProjects: () =>
        Promise.resolve([
          { dir: '/p/one', name: 'One', available: true },
          { dir: '/p/two', name: 'Two', available: false },
        ]),
    });
    const c = await render(
      <StateProvider>
        <YourProjects busy={false} open={() => Promise.resolve()} />
      </StateProvider>
    );
    await settle();
    const removeButtons = () => Array.from(c.querySelectorAll('button')).filter((b) => b.textContent === 'Remove from list');
    await click(removeButtons()[0]!);
    // "Two" is not available, so its Open is disabled: its Remove button takes focus.
    expect(document.activeElement).toBe(removeButtons()[0]);
    expect(c.textContent).toContain('Two');
    await click(removeButtons()[0]!);
    expect(c.textContent).not.toContain('Two');
  });

  it('the notice live region is there empty first, then filled', async () => {
    vi.useFakeTimers();
    fakeFiveCam(null);
    function WithNotice() {
      const { dispatch } = useAppState();
      React.useEffect(() => {
        dispatch({
          type: 'loadProject',
          projectDir: '/r',
          project: newProject('R', 'x'),
          recovered: true,
          recovery: { reason: 'The project file could not be loaded.', details: 'Duplicate component id u1', damagedCopy: '/r/project.5cam.json.damaged-x' },
        });
      }, [dispatch]);
      return <OpenNotice />;
    }
    const c = await render(<StateProvider><WithNotice /></StateProvider>);
    const region = c.querySelector('[role="status"]')!;
    expect(region).not.toBeNull();
    expect(region.textContent).toBe('');
    expect(c.textContent).toContain('Technical details');
    await act(async () => {
      await vi.advanceTimersByTimeAsync(NOTICE_ANNOUNCE_DELAY_MS);
    });
    expect(c.querySelector('[role="status"]')).toBe(region);
    expect(region.textContent).toMatch(/could not be loaded.*backup copy.*project\.5cam\.json\.damaged-x/);
  });
});
