/**
 * Shared helpers for the renderer and app-shell tests (jsdom): the one helper
 * set. Every root mounted here is
 * unmounted and its container removed after the test (see setup.ts), so a
 * query on `document` can only find what the current test rendered;
 * `unmountAll()` does that mid-test, to mount a fresh app.
 */

import { COMPONENT_DEFS, COMPONENT_KINDS } from '../../src/core/registry';
import { loadProject } from '../../src/core/migrate';
import { act } from 'react';
import { createRoot } from 'react-dom/client';
import React from 'react';
import { vi } from 'vitest';
import App from '../../src/renderer/src/App';
import { StateProvider } from '../../src/renderer/src/state';
import type { FiveCamApi } from '../../src/preload/api';
import type { ModProject } from '../../src/core/types';
import { afterThisTest, runCleanups } from './cleanup';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';

/** The Atlantis example project, as a fresh copy (tests run from the project root). */
export function atlantis(): ModProject {
  // A format-1 file, loaded as the app loads it (every file it opens goes through loadProject).
  return loadProject(JSON.parse(readFileSync(join(process.cwd(), 'tests/fixtures/examples/atlantis/project.5cam.json'), 'utf8')));
}

/** Unmount everything mounted so far (and drop the `window.fiveCam` mock), mid-test, to mount a fresh app. */
export const unmountAll = (): Promise<void> => runCleanups();

/** The name of a field's box, without "(optional)"; a game word in it is a button of its own. */
export const boxName = (field: Element): string | undefined => {
  const name = field.querySelector('.rj-name');
  return name ? [...name.childNodes].filter((n) => !(n instanceof Element && n.matches('.rj-optional'))).map((n) => n.textContent).join('') : undefined;
};

/** Render an element into a fresh container on `document.body`; returns the container. */
export async function render(el: React.ReactElement): Promise<HTMLElement> {
  const container = document.createElement('div');
  document.body.appendChild(container);
  const root = createRoot(container);
  afterThisTest(async () => {
    await act(async () => root.unmount());
    container.remove();
  });
  await act(async () => {
    root.render(el);
  });
  return container;
}

/**
 * A complete `window.fiveCam` mock: typed as the real preload API, so a method
 * the API gains must be added here (typecheck fails otherwise) instead of the
 * app quietly seeing `undefined`. Opens `project` at start-up; every other call
 * resolves to nothing. Pass `overrides` to watch or change a call.
 */
export function fakeFiveCam(project: ModProject | null, overrides: Partial<FiveCamApi> = {}): FiveCamApi {
  const api: FiveCamApi = {
    initialProject: () => Promise.resolve(project ? { projectDir: '/tmp/x', project } : null),
    confirmProject: () => Promise.resolve(),
    onProjectOffered: () => () => undefined,
    theme: () => Promise.resolve('system'),
    setTheme: () => Promise.resolve(),
    newProjectFolder: (name) => Promise.resolve({ parent: '/projects', folder: `/projects/${name}` }),
    chooseProjectsHome: () => Promise.resolve(false),
    createProject: () => Promise.resolve(null),
    openProject: () => Promise.resolve(null),
    saveProject: () => Promise.resolve(),
    saveMedia: async () => { throw new Error('Provide a saveMedia mock.'); },
    importAsset: () => Promise.resolve(null),
    readAssetDataUrl: () => Promise.resolve(''),
    exportMod: () => Promise.resolve(null),
    detectModsFolders: () => Promise.resolve([]),
    // The game's own words come from the user's install (src/main/civ5Game.ts); here there is none.
    leaderLines: () => Promise.resolve({ found: false as const, why: 'notInLibraries' as const }),
    inspectMod: () => Promise.resolve(null),
    // As the main process reads a mod (main/otherModFiles.ts): the picked .modinfo's id and name (from inspectMod, so a
    // test that fakes the pick there gets the same), with no database files read, so nothing learned.
    learnMod: async () => {
      const picked = await api.inspectMod();
      if (!picked) return null;
      const id = picked.inspection.id?.trim().replace(/^\{|\}$/g, '') || null;
      return { file: picked.file, id, name: picked.inspection.name, learned: { version: picked.inspection.version ?? null, columns: [], tables: [], unread: [] }, buildsOn: [] };
    },
    showFolder: () => Promise.resolve(),
    recentProjects: () => Promise.resolve([]),
    openRecentProject: () => Promise.reject(new Error('no recent projects in tests')),
    forgetRecentProject: () => Promise.resolve(),
    closeProject: () => Promise.resolve(),
    exportFolder: () => Promise.resolve(null),
    exportFolderPlace: () => Promise.resolve(null),
    chooseExportFolder: () => Promise.resolve(null),
    zipFolder: () => Promise.resolve({ dir: null, there: true }),
    chooseZipFolder: () => Promise.resolve({ dir: null, there: true }),
    onCloseRequest: () => () => undefined,
    onHistoryRequest: () => () => undefined,
    ...overrides,
  };
  window.fiveCam = api;
  afterThisTest(() => {
    delete (window as Partial<Window>).fiveCam;
  });
  return api;
}

/** Another name for {@link render}: mount one widget or the whole tree. */
export const mountElement = (el: React.ReactElement): Promise<HTMLElement> => render(el);

/** Install a fake `window.fiveCam` opening `project` (the Welcome page for null), mount the whole app, and let start-up settle. */
export async function mountApp(project: ModProject | null, overrides: Partial<FiveCamApi> = {}): Promise<HTMLElement> {
  fakeFiveCam(project, overrides);
  const container = await render(React.createElement(StateProvider, null, React.createElement(App)));
  await act(async () => {
    await Promise.resolve();
  });
  return container;
}

/** Click the way a pointer does: the element takes focus first, then gets the click. */
export const click = (el: Element) =>
  act(async () => {
    (el as HTMLElement).focus?.();
    el.dispatchEvent(new MouseEvent('click', { bubbles: true, cancelable: true }));
  });

/** Press a key on `target` (keydown, bubbling and cancelable). */
export const key = (target: EventTarget, init: KeyboardEventInit) =>
  act(async () => {
    target.dispatchEvent(new KeyboardEvent('keydown', { bubbles: true, cancelable: true, ...init }));
  });

/** The first button whose whole text is `text` (or matches it); a place with a line under its name, by its name. */
export const buttonByText = (c: ParentNode, text: string | RegExp) =>
  Array.from(c.querySelectorAll('button')).find((b) =>
    typeof text === 'string' ? (b.matches('.rj-place[aria-label]') ? b.getAttribute('aria-label') : b.textContent?.trim()) === text : text.test(b.textContent ?? '')
  ) as HTMLButtonElement | undefined;

/** The chooser's ways in: its "Everything you can create" fold, or one of its most-used buttons. */
type AddTask = 'Everything you can create' | 'Change a game item' | 'Change a game rule' | 'Add files';

/** Open every closed fold around `el`, as a person does by clicking its summary. */
export async function openFoldsAround(el: Element) {
  const folds: HTMLDetailsElement[] = [];
  for (let d = el.parentElement?.closest('details'); d; d = d.parentElement?.closest('details')) folds.unshift(d as HTMLDetailsElement);
  for (const fold of folds) {
    if (!fold.open) await click(fold.querySelector(':scope > summary')!);
    if (!fold.open) await act(async () => { fold.open = true; });
  }
}

async function clickChoice(c: HTMLElement, label: string) {
  const main = c.querySelector('#main')!;
  if (label === 'Everything you can create') {
    const fold = main.querySelector<HTMLDetailsElement>('details[id="page:add:create"]');
    if (!fold) throw new Error('Add chooser has no “Everything you can create” fold');
    if (!fold.open) await click(fold.querySelector('summary')!);
    if (!fold.open) await act(async () => { fold.open = true; });
    return;
  }
  // Existing editor journeys name the component. Match that exact kind so
  // Unit cannot activate Unit type, or Building activate World wonder.
  const kind = COMPONENT_KINDS.find(k => COMPONENT_DEFS[k].label === label);
  const button = (kind && main.querySelector<HTMLButtonElement>(`button[data-create="${kind}"]`)) || buttonByText(main, label);
  if (button) await openFoldsAround(button);
  if (!button || button.closest('[hidden], details:not([open])') || button.disabled) {
    throw new Error(`Add chooser has no available “${label}” button`);
  }
  await click(button);
}

/** Open the side list's chooser, optionally continuing into one of its ways in. */
export async function openAdd(c: HTMLElement, task?: AddTask) {
  const add = buttonByText(c.querySelector('#side')!, 'Add to your mod');
  if (!add || add.disabled) throw new Error('Sidebar Add to your mod button unavailable');
  await click(add);
  if (task) await clickChoice(c, task);
}

/** Create a component using the same labels and clicks as a project author. */
export async function addNew(c: HTMLElement, label: string) {
  await openAdd(c, 'Everything you can create');
  await clickChoice(c, label);
}

/** Let real time pass inside act (for the short retries focus moves make). */
export const wait = (ms: number) =>
  act(async () => {
    await new Promise((r) => setTimeout(r, ms));
  });

/** Wait for the next real animation frame (focus moves such as focusEditorHeading run in one). */
export const waitForFrame = () =>
  act(async () => {
    await new Promise((r) => requestAnimationFrame(() => r(undefined)));
  });

/** Type into a controlled input the way React sees it (native setter + input event). */
export const typeInto = (input: HTMLInputElement | HTMLTextAreaElement, text: string) => {
  const setter = Object.getOwnPropertyDescriptor((input instanceof HTMLTextAreaElement ? HTMLTextAreaElement : HTMLInputElement).prototype, 'value')!.set!;
  return act(async () => {
    setter.call(input, text);
    input.dispatchEvent(new Event('input', { bubbles: true }));
  });
};

/** Choose a value in a controlled <select> the way React sees it. */
export const chooseOption = (select: HTMLSelectElement, value: string) => {
  const setter = Object.getOwnPropertyDescriptor(HTMLSelectElement.prototype, 'value')!.set!;
  return act(async () => {
    setter.call(select, value);
    select.dispatchEvent(new Event('change', { bubbles: true }));
  });
};

/**
 * Take over animation frames, so a test can run "the next frame" on demand
 * instead of sleeping and hoping it has come. Only requestAnimationFrame is
 * faked; setup.ts restores it after the test.
 */
export function fakeAnimationFrames(): void {
  vi.useFakeTimers({ toFake: ['requestAnimationFrame', 'cancelAnimationFrame'] });
}

/** Run the callbacks waiting for the next animation frame (after fakeAnimationFrames). */
export const nextFrame = () =>
  act(async () => {
    vi.advanceTimersToNextFrame();
  });

/** Opens the rest of the paragraph under an editor's heading ("More"), where it has one. */
export async function openIntro(c: ParentNode): Promise<void> {
  const more = c.querySelector('.fc-intro .rj-more-btn[aria-expanded=false]');
  if (more) await click(more);
}
