// @vitest-environment jsdom
/** What the app does for its style: messages in one dock, the side list's rows, arrows drawn and heard. */
import { describe, expect, it, vi } from 'vitest';
import { act } from 'react';
import { newProject, newUnit } from '../src/core/factory';
import { ArrowWords } from '../src/renderer/src/ui';
import { buttonByText, click, mountApp, render } from './support/renderer';

const project = () => {
  const p = newProject('Style', 'Builder');
  p.components.push(newUnit('Wave Rider'), newUnit('Kite Rider'));
  return p;
};

describe('the style in the app', () => {
  it('draws the arrow between two values and says it, and leaves words without one alone', async () => {
    const c = await render(<p><ArrowWords text="Offence 5 → 10" /></p>);
    expect(c.querySelector('.rj-icon.rj-i-to')?.getAttribute('aria-hidden')).toBe('true');
    expect(c.textContent).toBe('Offence 5 now 10');
    expect((await render(<p><ArrowWords text="Unit → Combat strength" heard="then" /></p>)).textContent).toBe('Unit then Combat strength');
    const plain = await render(<p><ArrowWords text="No change" /></p>);
    expect(plain.innerHTML).toBe('<p>No change</p>');
  });

  it('shows an export’s message in the one dock, last in the pane that scrolls', async () => {
    const c = await mountApp(project(), { exportMod: () => Promise.resolve({ modDir: '/MODS/Style (v 1)', fileCount: 3, warnings: [], explain: [] }) });
    const dock = c.querySelector('#main > .rj-dock')!;
    expect(dock.nextElementSibling).toBeNull();
    expect(dock.childElementCount).toBe(0);
    await click(buttonByText(c, /^Export to Civilization V/)!);
    await act(async () => { await Promise.resolve(); });
    expect(c.querySelectorAll('.rj-toast')).toHaveLength(1);
    expect(c.querySelector('.rj-toast')!.parentElement).toBe(dock);
    await click(buttonByText(dock, 'Dismiss')!);
    expect(dock.childElementCount).toBe(0);
  });

  it('has the places as side links and the parts as Browse rows; an arrow key keeps the focus in the list where the panes stack', async () => {
    const c = await mountApp(project());
    const lists = [...c.querySelectorAll<HTMLElement>('#side .rj-browse-list')];
    expect(lists.map((l) => [l.getAttribute('role'), l.getAttribute('aria-label')])).toEqual([['group', 'Parts of your mod']]);
    const places = [...c.querySelector('#side [role=group][aria-label="Places"]')!.children];
    expect(places).toHaveLength(4);
    for (const p of places) expect(p.matches('button.rj-place.rj-slim') && p.querySelector('.rj-icon.rj-i-right[aria-hidden=true]')).toBeTruthy();
    expect(places.filter((p) => p.getAttribute('aria-current') === 'page').map((p) => p.querySelector('.fc-place-words > span')!.textContent)).toEqual(['Mod properties']);
    for (const l of lists) expect([...l.children].every((r) => r.matches('button.rj-browse-row'))).toBe(true);
    vi.stubGlobal('matchMedia', (query: string) => ({ matches: query.includes('720px'), addEventListener() {}, removeEventListener() {} }));
    try {
      const [first, second] = [...lists[0]!.children] as HTMLButtonElement[];
      // What house/browse-list.js does for the arrow key: the next row takes the focus and is pressed.
      await act(async () => {
        first!.focus();
        first!.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowDown', bubbles: true }));
        second!.focus();
        second!.click();
      });
      expect(second!.getAttribute('aria-current')).toBe('true');
      expect(document.activeElement).toBe(second);
      // A press leads to the editor, which lies out of sight below.
      await act(async () => { first!.dispatchEvent(new Event('pointerdown', { bubbles: true })); });
      await click(first!);
      expect(document.activeElement?.id).toBe('editor-heading');
    } finally {
      vi.unstubAllGlobals();
    }
  });
});
