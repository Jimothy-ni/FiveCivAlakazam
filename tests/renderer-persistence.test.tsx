// @vitest-environment jsdom
/**
 * Renderer side of persistence: flushing saves on
 * Ctrl+S, window close and Close project, session-safe save actions and
 * the startup open, identities frozen at export rather than on the save
 * timer, with unique default names, the plain locked-folder message,
 * and recent projects.
 */

import { describe, expect, it, vi } from 'vitest';
import { act } from 'react';
import React from 'react';
import App from '../src/renderer/src/App';
import { StateProvider, reducer, withUniqueNames, type AppState } from '../src/renderer/src/state';
import { exportHintFor } from '../src/renderer/src/useProjectExport';
import { freezeDatabaseIds } from '../src/core/migrate';
import { newProject, newUnit } from '../src/core/factory';
import type { ModProject } from '../src/core/types';
import type { FiveCamApi } from '../src/preload/api';
import { addNew, fakeFiveCam, render } from './support/renderer';

/**
 * The preload bridge with the calls these tests watch as mocks, installed
 * through the shared fake (so it is removed after the test). The returned
 * mocks are the very functions the app calls.
 */
function api(over: Record<string, unknown> = {}) {
  const saved: ModProject[] = [];
  let closeHandler: (() => Promise<boolean>) | null = null;
  const fiveCam = {
    initialProject: vi.fn(() => Promise.resolve({ projectDir: '/tmp/x', project: newProject('Repro Mod', 'Tester') })),
    saveProject: vi.fn((_d: string, p: ModProject) => {
      saved.push(p);
      return Promise.resolve();
    }),
    recentProjects: vi.fn(() => Promise.resolve([])),
    openRecentProject: vi.fn(),
    forgetRecentProject: vi.fn(() => Promise.resolve()),
    closeProject: vi.fn(() => Promise.resolve()),
    exportMod: vi.fn(() => Promise.resolve(null)),
    onCloseRequest: (h: () => Promise<boolean>) => {
      closeHandler = h;
      return () => undefined;
    },
    ...over,
  };
  fakeFiveCam(null, fiveCam as unknown as Partial<FiveCamApi>);
  return { fiveCam, saved, close: () => closeHandler!() };
}

/** Mount the app on the bridge `api()` installed, and let its startup open land. */
async function mount() {
  const container = await render(React.createElement(StateProvider, null, React.createElement(App)));
  await act(async () => {
    await Promise.resolve();
  });
  return container;
}

const settle = () =>
  act(async () => {
    for (let i = 0; i < 5; i++) await Promise.resolve();
  });
const click = (el: Element) =>
  act(async () => {
    el.dispatchEvent(new MouseEvent('click', { bubbles: true }));
  });
const byText = (c: HTMLElement, text: string) => Array.from(c.querySelectorAll('button')).find((b) => b.textContent?.trim() === text)!;

describe('pending edits are saved when they would otherwise be lost', () => {
  it('Ctrl+S saves at once, without waiting for the autosave delay', async () => {
    const { fiveCam } = api();
    const c = await mount();
    await addNew(c, 'Unit');
    expect(fiveCam.saveProject).not.toHaveBeenCalled();
    await act(async () => {
      window.dispatchEvent(new KeyboardEvent('keydown', { key: 's', ctrlKey: true }));
    });
    await settle();
    expect(fiveCam.saveProject).toHaveBeenCalledTimes(1);
  });

  it('closing the window saves first, and reports a failed save', async () => {
    const { fiveCam, saved, close } = api();
    const c = await mount();
    await addNew(c, 'Unit');
    let ok = false;
    await act(async () => {
      ok = await close();
    });
    expect(ok).toBe(true);
    expect(saved.at(-1)!.components).toHaveLength(1);

    fiveCam.saveProject.mockImplementation(() => Promise.reject(new Error('disk full')));
    await addNew(c, 'Unit');
    await act(async () => {
      ok = await close();
    });
    expect(ok).toBe(false);
  });

  it('Close project saves, tells the main process, and returns to the Welcome page', async () => {
    const { fiveCam, saved } = api();
    const c = await mount();
    await addNew(c, 'Unit');
    await click(byText(c, 'Close project'));
    await settle();
    expect(saved).toHaveLength(1);
    expect(fiveCam.closeProject).toHaveBeenCalled();
    expect(c.querySelector('.fc-welcome')).not.toBeNull();
  });
});

function openState(): AppState {
  return reducer(
    { projectDir: null, project: null, selection: 'properties', editRevision: 0, savedRevision: 0, saving: false, saveError: null, savedAt: null, session: 0, closing: false, notice: null },
    { type: 'loadProject', projectDir: '/a', project: newProject('A', 'Me') }
  );
}

describe('a save of one project never marks another saved', () => {
  it('ignores a save action from an earlier session', () => {
    let s = openState();
    const oldSession = s.session;
    s = reducer(s, { type: 'loadProject', projectDir: '/b', project: newProject('B', 'Me') });
    s = reducer(s, { type: 'addComponent', component: newUnit() });
    const after = reducer(s, { type: 'markSaved', revision: 5, session: oldSession });
    expect(after).toBe(s);
    expect(reducer(s, { type: 'saveFailed', error: 'x', session: oldSession })).toBe(s);
  });

  it('the startup project does not replace one the user opened meanwhile', () => {
    const s = openState();
    const next = reducer(s, { type: 'loadProject', projectDir: '/late', project: newProject('Late', 'Me'), ifNoneOpen: true });
    expect(next).toBe(s);
  });
});

describe('identities are frozen at export, not while typing', () => {
  it('autosave writes the project without freezing database names', async () => {
    const { saved } = api();
    const c = await mount();
    await addNew(c, 'Unit');
    await act(async () => {
      window.dispatchEvent(new KeyboardEvent('keydown', { key: 's', ctrlKey: true }));
    });
    await settle();
    const unit = saved.at(-1)!.components[0]!;
    expect(unit.dbName).toBeUndefined();
    expect(saved.at(-1)!.properties.frozenTypePrefix).toBeUndefined();
  });

  it('a second new unit gets a numbered name', () => {
    const [second, third] = withUniqueNames([newUnit()], [newUnit(), newUnit()]);
    expect(second!.name).toBe('New Unit 2');
    expect(third!.name).toBe('New Unit 3');
    expect(withUniqueNames([newUnit('Apollo 11')], [newUnit('Apollo 11')])[0]!.name).toBe('Apollo 12');
  });

  it('the frozen identities an export returns are kept and saved', async () => {
    const { fiveCam, saved } = api();
    fiveCam.exportMod.mockImplementation(((_d: string, project: ModProject) =>
      Promise.resolve({ modDir: '/MODS/x', fileCount: 1, warnings: [], explain: [], project: freezeDatabaseIds(project) })) as any);
    const c = await mount();
    await addNew(c, 'Unit');
    await click(c.querySelector('.fc-export button.rj-btn')!);
    await settle();
    expect(fiveCam.exportMod).toHaveBeenCalled();
    await act(async () => {
      window.dispatchEvent(new KeyboardEvent('keydown', { key: 's', ctrlKey: true }));
    });
    await settle();
    expect(saved.at(-1)!.components[0]!.dbName).toBe('NEW_UNIT');
  });
});

describe('a locked mod folder gets a plain message', () => {
  it('recognises the locked-folder errors', () => {
    expect(exportHintFor('The mod folder “X” is locked or in use (EBUSY).')).toMatch(/locked or in use/);
    expect(exportHintFor('Could not write the mod: EBUSY')).toMatch(/locked or in use/);
    for (const code of ['EACCES', 'EROFS']) expect(exportHintFor(`Could not write the mod: ${code}`)).toMatch(/not allowed to write/);
    expect(exportHintFor('Could not write the mod: ENOSPC')).toBeNull();
  });
});

describe('recent projects on the Welcome page', () => {
  it('lists them and opens one', async () => {
    const recent = newProject('Recent Mod', 'Me');
    const { fiveCam } = api({
      initialProject: vi.fn(() => Promise.resolve(null)),
      recentProjects: vi.fn(() => Promise.resolve([{ dir: '/p/recent', name: 'Recent Mod', available: true }])),
      openRecentProject: vi.fn(() => Promise.resolve({ projectDir: '/p/recent', project: recent, recovered: true })),
    });
    const c = await mount();
    await settle();
    expect(c.textContent).toContain('Your projects');
    await click(byText(c, 'Open'));
    await settle();
    expect(fiveCam.openRecentProject).toHaveBeenCalledWith('/p/recent');
    expect(c.querySelector('.fc-welcome')).toBeNull();
    // It was the backup copy: the user is told.
    expect(c.textContent).toContain('backup copy');
  });
});
