/**
 * Walking the open editor's sections, shared by the tests that look at every tab (surface-reach-goto,
 * list-placement-layout, tweak-editor). An editor with one section shows it as a heading (`h2.fc-only-section`, always
 * open, no tabs); one with more shows tabs, at least two. Electron-free; run under jsdom.
 */

import { act } from 'react';
import { expect } from 'vitest';
import { click } from './renderer';

/** One turn of the event loop inside act, so effects and state updates settle. */
export const tick = () =>
  act(async () => {
    await new Promise((r) => setTimeout(r, 0));
  });

/** Opens every fold under `root`, round after round, for folds that render more folds when opened. */
export async function openAllFolds(root: Element): Promise<void> {
  for (let round = 0; round < 6; round++) {
    const closed = Array.from(root.querySelectorAll('details')).filter((d) => !d.open);
    if (closed.length === 0) return;
    await act(async () => {
      for (const d of closed) {
        d.open = true;
        d.dispatchEvent(new Event('toggle'));
      }
    });
    await tick();
  }
}

/** The id of the section the editor shows now: a single section's own, or the tab its panel is labelled by (`${idBase}-tab-${id}`, ui.tsx Tabs). */
export function shownTabId(ed: Element): string | undefined {
  const section = ed.querySelector<HTMLElement>('h2.fc-only-section');
  if (section) return section.dataset.sectionId;
  const panel = ed.querySelector('[role=tabpanel]');
  const by = panel?.getAttribute('aria-labelledby');
  const prefix = `${panel?.id.replace(/-panel$/, '')}-tab-`;
  return by?.startsWith(prefix) ? by.slice(prefix.length) : undefined;
}

/**
 * Visits each section of the editor under `root` in order: the single section, or each tab after clicking it. `visit`
 * gets the editor element, the section's id and its place; returning true stops the walk.
 */
export async function forEachSection(root: Element, visit: (ed: Element, id: string | undefined, index: number) => Promise<boolean | void> | boolean | void): Promise<void> {
  const tabEls = () => Array.from(root.querySelectorAll<HTMLElement>('.editor [role=tab]'));
  const single = root.querySelector('.editor h2.fc-only-section');
  if (single) expect(tabEls()).toHaveLength(0);
  else expect(tabEls().length).toBeGreaterThan(1);
  for (let i = 0; i < (single ? 1 : tabEls().length); i++) {
    if (!single) await click(tabEls()[i]!);
    await tick();
    const ed = root.querySelector('.editor')!;
    if (await visit(ed, shownTabId(ed), i)) return;
  }
}

/** The first element keyed `key` (`data-field`) in any section of the editor, or null. */
export async function inAnySection(root: Element, key: string): Promise<HTMLElement | null> {
  let found: HTMLElement | null = null;
  await forEachSection(root, (ed) => {
    found = ed.querySelector<HTMLElement>(`[data-field="${key.replace(/["\\]/g, '\\$&')}"]`);
    return found !== null;
  });
  return found;
}
