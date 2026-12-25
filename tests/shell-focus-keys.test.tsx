// @vitest-environment jsdom
/**
 * Focus is never dropped on the
 * page body after an action, the panes can be reached from the keyboard, and
 * scrolling follows the reduced-motion setting.
 */
import { afterEach, describe, expect, it, vi } from 'vitest';
import { act } from 'react';
import { newProject, newUnit } from '../src/core/factory';
import { addNew, atlantis, buttonByText, unmountAll, click, key, mountApp, mountElement, waitForFrame } from './support/renderer';
import { Select } from '../src/renderer/src/ui';

afterEach(async () => {
  vi.restoreAllMocks();
});

const heading = () => document.getElementById('editor-heading');

describe('focus goes where the work goes', () => {

  it('creating a unit focuses the base unit choice', async () => {
    const c = await mountApp(newProject('M', 'T'));
    await addNew(c, 'Unit');
    await waitForFrame();
    expect(document.activeElement?.closest('[data-field="row"]')).toBeTruthy();
    expect(heading()!.textContent).toMatch(/ · Unit$/);
  });

  it('a file link puts focus on the file it opened', async () => {
    const c = await mountApp(atlantis());
    const link = c.querySelector('.fc-explain-group .fc-note .rj-text-btn') as HTMLButtonElement;
    const path = link.textContent;
    await click(link);
    const code = c.querySelector('pre.fc-file') as HTMLElement;
    expect(code).not.toBeNull();
    expect(document.activeElement).toBe(code);
    expect(code.getAttribute('aria-label')).toBe(`Contents of ${path}`);
  });

  it('opening a project from Welcome lands on its first editor', async () => {
    const project = newProject('Opened', 'T');
    const c = await mountApp(null, { openProject: () => Promise.resolve({ projectDir: '/p', project }) });
    await click(buttonByText(c, 'Open project folder…')!);
    await act(async () => {
      await Promise.resolve();
    });
    await waitForFrame();
    expect(document.activeElement).toBe(heading());
  });

  it('Escape in a combobox closes its list and keeps focus in the box', async () => {
    const options = Array.from({ length: 20 }, (_, i) => ({ value: `V${i}`, label: `Option ${i}` }));
    const c = await mountElement(<Select value="V3" onChange={() => {}} options={options} label="Pick" />);
    const input = c.querySelector('input[role=combobox]') as HTMLInputElement;
    await act(async () => { input.focus(); input.click(); });
    expect(input.getAttribute('aria-expanded')).toBe('true');
    await key(input, { key: 'Escape' });
    expect(input.getAttribute('aria-expanded')).toBe('false');
    expect(document.activeElement).toBe(input);
    expect(input.value).toBe('Option 3');
  });
});

describe('panes and shortcuts', () => {
  it('and Shift+F6 cycle the side list, the editor and the preview', async () => {
    await mountApp(newProject('M', 'T'));
    await key(window, { key: 'F6' });
    expect(document.activeElement?.id).toBe('side');
    await key(window, { key: 'F6' });
    expect(document.activeElement?.id).toBe('main');
    await key(window, { key: 'F6' });
    expect(document.activeElement?.id).toBe('preview');
    await key(window, { key: 'F6' });
    expect(document.activeElement?.id).toBe('side');
    await key(window, { key: 'F6', shiftKey: true });
    expect(document.activeElement?.id).toBe('preview');
  });

  it('Ctrl+F goes to the side list\'s search box, which shows from eight components', async () => {
    await mountApp(newProject('M', 'T'));
    const before = document.activeElement;
    await key(window, { key: 'f', ctrlKey: true });
    expect(document.activeElement).toBe(before);
    await unmountAll();
    const project = newProject('M', 'T');
    for (let i = 0; i < 8; i++) project.components.push(newUnit(`Unit ${i}`));
    const big = await mountApp(project);
    const components = big.querySelector('#components-head')!;
    const settings = big.querySelector('#settings-head')!;
    expect(components.getAttribute('aria-expanded')).toBe('true');
    // Settings fold shut at the foot of the side list until asked for.
    expect(settings.getAttribute('aria-expanded')).toBe('false');
    for (const head of [components, settings]) {
      expect(document.getElementById(head.getAttribute('aria-controls')!)?.classList.contains('rj-panel-body')).toBe(true);
    }
    await click(components);
    expect(components.getAttribute('aria-expanded')).toBe('false');
    await key(window, { key: 'f', ctrlKey: true });
    expect(components.getAttribute('aria-expanded')).toBe('true');
    expect(document.activeElement).toBe(big.querySelector('#find-component'));
  });

  it('moves between the stacked detail and the current row at high zoom', async () => {
    vi.stubGlobal('matchMedia', (query: string) => ({ matches: query === '(max-width: 720px)' }));
    try {
      const project = newProject('M', 'T');
      project.components.push(newUnit('Rider'));
      const c = await mountApp(project);
      const row = buttonByText(c.querySelector('#side')!, /^Rider/)!;
      await click(row);
      await waitForFrame();
      expect(document.activeElement).toBe(heading());
      await click(buttonByText(c, 'Back to the list')!);
      expect(document.activeElement).toBe(row);
    } finally {
      vi.unstubAllGlobals();
    }
  });

  it('Ctrl+E exports with the chosen profile', async () => {
    const exportMod = vi.fn(() => Promise.resolve(null));
    const app = await mountApp(newProject('M', 'T'), { exportMod });
    await click(app.querySelector('#export-head')!);
    await key(window, { key: 'e', ctrlKey: true });
    expect(exportMod).toHaveBeenCalledTimes(1);
    expect((exportMod.mock.calls[0] as unknown[])[2]).toBe('local-test');
  });

  it('Ctrl+E while errors block export goes to the button that shows the first', async () => {
    const exportMod = vi.fn(() => Promise.resolve(null));
    const project = newProject('M', 'T');
    project.properties.name = '';
    const c = await mountApp(project, { exportMod });
    // Export does not fold: its one button and its one line are always in the side list.
    expect(c.querySelector('#export-head button')).toBeNull();
    await key(window, { key: 'e', ctrlKey: true });
    expect(exportMod).not.toHaveBeenCalled();
    expect(document.activeElement).toBe(c.querySelector('#export-blocked-show'));
  });

  it('has a skip link to the preview, whose pane can take focus', async () => {
    const c = await mountApp(newProject('M', 'T'));
    const skip = Array.from(c.querySelectorAll('a.rj-skip')).map((a) => a.getAttribute('href'));
    expect(skip).toEqual(['#main', '#preview']);
    const preview = c.querySelector<HTMLElement>('#preview')!;
    expect(preview.getAttribute('tabindex')).toBe('-1');
    // Following the link moves focus to its pane (jsdom does not follow
    // in-page links, so do what the browser does: focus the target).
    const link = c.querySelector<HTMLAnchorElement>('a.rj-skip[href="#preview"]')!;
    link.focus();
    expect(document.activeElement).toBe(link);
    await act(async () => {
      document.getElementById(link.getAttribute('href')!.slice(1))!.focus();
    });
    expect(document.activeElement).toBe(preview);
  });
});

describe('motion', () => {
  it('scrolls the explanation without animation when the system asks for less motion', async () => {
    const c = await mountApp(atlantis());
    const rail = c.querySelector<HTMLElement>('#preview')!;
    const scrollTo = vi.fn();
    rail.scrollTo = scrollTo;
    vi.stubGlobal('matchMedia', (query: string) => ({ matches: query.includes('reduce') }));
    try {
      await click(buttonByText(c.querySelector('#side')!, /^Wave Rider/)!);
      expect(scrollTo).toHaveBeenCalledWith({ top: 0, behavior: 'auto' });
      expect(rail.querySelector('.fc-explain-group')?.textContent).toContain('Wave Rider');
    } finally {
      vi.unstubAllGlobals();
    }
  });
});
