// @vitest-environment jsdom
/**
 * By keyboard a person walks through a page as if no tips were there, and goes into one on purpose (tipKeys.ts over
 * house-tips.js). jsdom moves no focus for Tab, so `tab` does what a browser does: the key, then the next stop in the
 * order of the page, what an open tip holds standing right after its word.
 */
import { act } from 'react';
import { beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { newProject, newUnit } from '../src/core/factory';
import type { ModProject } from '../src/core/types';
import { Terms, useHelpKey } from '../src/renderer/src/terms';
import { Field } from '../src/renderer/src/ui';
import { buttonByText, click, mountApp, render } from './support/renderer';
import { installTips, openTip, openTips, press } from './support/popover';

beforeAll(installTips);
beforeEach(() => window.localStorage?.removeItem('fivecam.tipsLineSeen'));

const shut = (el: Element) => {
  for (let e: Element | null = el; e; e = e.parentElement) {
    if ((e as HTMLElement).hidden || (e.matches('.rj-tip') && !e.matches('.rj-tip:popover-open'))) return true;
    const fold = e.parentElement;
    if (fold instanceof HTMLDetailsElement && !fold.open && e.tagName !== 'SUMMARY') return true;
  }
  return false;
};
/** What Tab stops at, in order. A group of radio buttons is one stop. */
const stops = () => [...document.querySelectorAll<HTMLElement>('a[href], button, input, select, textarea, summary, [tabindex]')]
  .filter((e) => e.tabIndex >= 0 && !(e as HTMLButtonElement).disabled && !e.closest('[inert]') && !shut(e));
async function tab(back = false): Promise<HTMLElement | null> {
  await act(async () => {
    const at = document.activeElement!;
    at.dispatchEvent(new KeyboardEvent('keydown', { key: 'Tab', shiftKey: back, bubbles: true, cancelable: true }));
    const all = stops();
    const next = back
      ? all.filter((e) => at.compareDocumentPosition(e) & Node.DOCUMENT_POSITION_PRECEDING && !e.contains(at)).at(-1)
      : all.find((e) => at === document.body || at.compareDocumentPosition(e) & Node.DOCUMENT_POSITION_FOLLOWING);
    if (next) next.focus(); else (at as HTMLElement).blur();
  });
  return document.activeElement === document.body ? null : (document.activeElement as HTMLElement);
}
const enter = () => act(async () => {
  const at = document.activeElement as HTMLElement;
  // A browser presses a focused button for Enter; the key alone reaches anything else.
  if (at.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true, cancelable: true })) && at.matches('button')) at.click();
});
const isWord = (e: Element) => e.matches('.rj-help');

/** Walks on from `from` to the end of the page: where Tab stopped. */
async function walk(from: HTMLElement | null): Promise<HTMLElement[]> {
  await act(async () => { from?.focus(); });
  const seen: HTMLElement[] = [];
  for (let n = 0; n < 1500; n++) {
    const at = await tab();
    if (!at) return seen;
    expect(at.closest('.rj-tip'), `in the tip of “${at.closest('.rj-tip')?.querySelector('strong')?.textContent}” after ${n + 1} presses`).toBeNull();
    expect(openTips().length).toBeLessThanOrEqual(1);
    seen.push(at);
  }
  throw new Error('Tab never came to the end of the page');
}
const project = (): ModProject => {
  const p = newProject('Tab', 'Builder');
  p.components.push(newUnit('Wave Rider'));
  return p;
};
const at = (seen: HTMLElement[], css: string) => seen.findIndex((e) => e.matches(css)) + 1;

describe('Tab through a whole page', () => {
  it('start page: the box for the name comes after at most one word, and the end is reached', async () => {
    await mountApp(null);
    const seen = await walk(null);
    expect(at(seen, 'input')).toBeLessThanOrEqual(2);
    expect(seen.filter((e) => !isWord(e)).length).toBeGreaterThan(5);
  });

  it.each([
    ['an editor', async (c: HTMLElement) => click(buttonByText(c, /^Wave Rider/)!), '[role=tab]', 3],
    ['the chooser', async (c: HTMLElement) => click(buttonByText(c, 'Add to your mod')!), 'input', 0],
    ['the game rules', async (c: HTMLElement) => click(buttonByText(c, /^Game rules/)!), 'input', 2],
    ['Mod properties', async () => {}, 'input', 2],
    ['maps and media', async (c: HTMLElement) => click(buttonByText(c, /^Maps and media/)!), 'button, input', 2],
  ] as const)('%s: a few more presses than without its words, and none in a tip', async (_name, open, first, more) => {
    const c = await mountApp(project());
    await open(c);
    const seen = await walk(c.querySelector<HTMLElement>('#editor-heading'));
    const bare = seen.filter((e) => !isWord(e));
    expect(at(seen, first)).toBeGreaterThan(0);
    expect(at(seen, first) - at(bare, first)).toBeLessThanOrEqual(more);
    // One word of a text is a stop, never two of the same one.
    const texts = seen.filter(isWord).map((w) => w.dataset.text);
    expect(new Set(texts).size).toBe(texts.length);
  });
});

describe('going into a tip', () => {
  const Page = () => {
    useHelpKey();
    return (
      <>
        <p className="rj-note"><Terms>A promotion and a golden age, for one era.</Terms></p>
        <button type="button">After</button>
        <Field label="Bonus" hint="Its combat strength."><input id="box" /></Field>
        <input id="next" />
      </>
    );
  };
  const words = (c: HTMLElement) => [...c.querySelectorAll<HTMLElement>('.rj-help')].filter((h) => !h.closest('.rj-tip'));

  it('Enter keeps it open and goes in; Tab goes through its words and its last line, then on in the page', async () => {
    const c = await render(<Page />);
    const [promotion] = words(c);
    expect(await tab()).toBe(promotion);
    expect(openTips()).toEqual(['Promotion']);
    await enter();
    const tip = openTip();
    expect(openTips()).toEqual(['Promotion*']);
    expect(document.activeElement).toBe(tip);
    const inner = [...tip.querySelectorAll<HTMLElement>('.fc-tip-words .rj-help')];
    expect(inner.length).toBeGreaterThan(0);
    for (const w of inner) {
      expect(await tab()).toBe(w);
      // Its own tip opens beside it, and is not gone into either.
      expect(openTips()).toHaveLength(2);
    }
    expect((await tab())!.className).toBe('rj-tip-pin');
    expect((await tab())!.textContent).toBe('After');
    // It does not stay behind over what comes next.
    expect(openTips()).toEqual([]);
  });

  it('Escape goes back to the word, and Tab on from there; Enter on the tip closes it as its last line says', async () => {
    const c = await render(<Page />);
    const [promotion] = words(c);
    await tab();
    await enter();
    await tab();
    await press('Escape');
    expect(openTips()).toEqual(['Promotion*']);
    await press('Escape');
    expect(openTips()).toEqual([]);
    expect(document.activeElement).toBe(promotion);
    await enter();
    expect(openTip().querySelector('.rj-tip-pin')!.textContent).toBe('Pinned. Press Enter to close');
    await enter();
    expect(openTips()).toEqual([]);
    expect(document.activeElement).toBe(promotion);
    expect((await tab())!.textContent).toBe('After');
  });

  it('a tip kept open with the mouse is no stop on the way from its box, stays while its box has the focus, and goes with the next one', async () => {
    const c = await render(<Page />);
    await click(words(c).at(-1)!);
    expect(openTips()).toEqual(['Combat strength*']);
    await act(async () => c.querySelector<HTMLElement>('#box')!.focus());
    expect(openTips()).toEqual(['Combat strength*']);
    expect(await tab()).toBe(c.querySelector('#next'));
    expect(openTips()).toEqual([]);
  });

  it('in a text only the first word is a stop; F1 goes to its next ones and round', async () => {
    const c = await render(<Page />);
    const [a, b, d] = words(c);
    expect([a, b, d].map((w) => w!.tabIndex)).toEqual([0, -1, -1]);
    await tab();
    await press('F1');
    expect(document.activeElement).toBe(b);
    await press('F1');
    expect(document.activeElement).toBe(d);
    expect(openTips()).toEqual(['Era']);
    await press('F1');
    expect(document.activeElement).toBe(a);
  });

  it('a tip opened with F1 speaks of Enter, not of a click', async () => {
    const c = await render(<Page />);
    await act(async () => {
      document.body.dispatchEvent(new MouseEvent('pointerdown', { bubbles: true }));
      c.querySelector<HTMLElement>('#box')!.focus();
    });
    await press('F1');
    expect(openTip().querySelector('.rj-tip-pin')!.textContent).toBe('Press Enter to keep open');
  });

  it('a press on the text of a tip that only opened does not give it the focus, which would keep it open', async () => {
    const c = await render(<Page />);
    await tab();
    expect(openTip().hasAttribute('tabindex')).toBe(false);
    await enter();
    expect(openTip().tabIndex).toBe(-1);
    expect(words(c)[0]!.nextElementSibling).toBe(openTip());
  });
});
