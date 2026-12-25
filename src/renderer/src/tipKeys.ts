/**
 * Tips and the keyboard, beside their own script (public/house/house-tips.js, which is kept as it is). That script opens
 * a word's tip when the word has the focus, and the tip stands after the word on the page, so Tab would go into it, to
 * its first word, whose own tip opens, and so on without an end. Here:
 *
 * - What is inside a tip is a stop for Tab only while the focus is in that tip. Tab on a word goes on in the page, past
 *   a tip that opened by itself and past one that is kept open.
 * - Going in is a deed: Enter (or Space) on a word keeps its tip open, which is that script's doing, and puts the focus on it.
 *   Tab then goes through its words and its last line, and after that on in the page; Escape goes back to the word.
 * - A kept tip closes when Tab takes the focus out of the field it is about, as it does at a press elsewhere, so it
 *   never lies over what a person has gone on to.
 */

import { outermost, wordOf } from './tipPlace';

const OPEN = '.rj-tip:popover-open';
const inside = 'button, a[href]';
/** Not `tip.contains`: that one says yes for a pressed box too (tipKeep.ts). */
const holds = (tip: Element, node: Node | null) => Node.prototype.contains.call(tip, node);

/** Which parts of an open tip Tab stops at: its own while the focus is in it, none otherwise. */
export function tipStops(tip: HTMLElement): void {
  const on = holds(tip, document.activeElement);
  for (const el of tip.querySelectorAll<HTMLElement>(inside)) if (el.closest('.rj-tip') === tip) el.tabIndex = on ? 0 : -1;
  // A tip that scrolls would be a stop by itself in Chromium. Any other takes the focus only when it is gone into, not
  // for a press on its text: a tip that only opened would then stay after the pointer has left it.
  if (tip.scrollHeight > tip.clientHeight + 1 || document.activeElement === tip) tip.tabIndex = -1;
  else tip.removeAttribute('tabindex');
}

const allStops = () => document.querySelectorAll<HTMLElement>(OPEN).forEach(tipStops);

/** Into the tip of a word that was just pressed with a key, if the press has kept it open. */
export function enterTip(tip: HTMLElement | null): void {
  if (!tip?.hasAttribute('data-rj-pinned')) return;
  tip.tabIndex = -1;
  tip.focus({ preventScroll: true });
}

/** Tells house-tips.js something in its own way: a key it listens for, which nothing else on the page hears as one. */
let telling = false;
function tell(key: string): void {
  telling = true;
  document.dispatchEvent(new KeyboardEvent('keydown', { key, cancelable: true }));
  telling = false;
}
/** Whether a key on its way is one that `tell` made. */
export const isTold = () => telling;

/** The keyboard is in use, by a key house-tips.js does not count as one (F1): the last line of a tip then says Enter, not Click. */
export const keyboardUsed = () => tell('Tab');

/** Closes the kept tips that the focus has left for another part of the page. */
function closeLeft(to: Element): void {
  const left = () => [...document.querySelectorAll<HTMLElement>(`${OPEN}[data-rj-pinned]`)].filter((t) => {
    const outer = outermost(t);
    return !holds(outer, to) && wordOf(outer) !== to && !outer.closest('.rj-field')?.contains(to);
  });
  // house-tips.js closes the newest first; one a turn, and never more turns than there are tips.
  for (let n = document.querySelectorAll(OPEN).length; n > 0 && left().length > 0; n--) tell('Escape');
}

if (typeof window !== 'undefined') {
  let byTab = false;
  window.addEventListener('keydown', (e) => {
    if (telling) return;
    byTab = e.key === 'Tab';
    // On the tip itself, Enter does what its last line says.
    const tip = e.target instanceof HTMLElement && e.target.matches('.rj-tip') ? e.target : null;
    if (e.key === 'Enter' && tip && !e.repeat) {
      e.preventDefault();
      tip.querySelector<HTMLElement>(':scope > .rj-tip-pin')?.click();
    }
  }, true);
  window.addEventListener('pointerdown', () => { byTab = false; }, true);
  // Before house-tips.js hears of it: it opens the tip of the word the focus has come to.
  window.addEventListener('focusin', (e) => {
    if (byTab && e.target instanceof Element) closeLeft(e.target);
    allStops();
  }, true);
  window.addEventListener('focusout', () => queueMicrotask(allStops), true);
}
