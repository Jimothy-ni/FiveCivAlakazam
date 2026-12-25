/**
 * Two things the tips' own script does not do (public/house/house-tips.js, which is kept as it is):
 *
 * - A tip kept open stays when its own box is pressed, so it can be read while the box is filled in. That script closes
 *   every kept tip at a press that is inside none of them, and asks each tip whether it holds what was pressed. During
 *   a press, and only then, a kept tip answers yes for the field its word belongs to as well. A press anywhere else
 *   closes it as before.
 * - Escape closes what was opened last. That script closes a tip before anything around it; a picker's list opened after
 *   the tip is closed first here.
 * - The kept tip opened last is marked (`data-newest`): of several, it is the one Escape closes next and the one being read.
 */
import { isTold, tipStops } from './tipKeys';
import { outermost, placeTip } from './tipPlace';

/** What was pressed, while its click is on its way. */
let pressed: Node | null = null;
/** When each tip was opened, and the open lists of pickers, the last one last. */
const openedAt = new WeakMap<Element, number>();
let count = 0;
const lists: { input: HTMLElement; close: () => void; at: number }[] = [];

/** The field a tip explains: that of its outermost word. */
const fieldOf = (tip: HTMLElement) => outermost(tip).closest('.rj-field');

/** A tip has opened: called each time, before it shows. */
export function tipOpened(tip: HTMLElement): void {
  openedAt.set(tip, ++count);
  tipStops(tip);
  if (Object.hasOwn(tip, 'contains')) return;
  tip.contains = (node: Node | null) =>
    Node.prototype.contains.call(tip, node) || (!!node && node === pressed && tip.hasAttribute('data-rj-pinned') && !!fieldOf(tip)?.contains(node));
}

/** Marks the kept tip that was opened last, and takes the mark from the ones before it. */
function markNewest(): void {
  const kept = [...document.querySelectorAll<HTMLElement>('.rj-tip[data-rj-pinned]')].sort((a, b) => (openedAt.get(a) ?? 0) - (openedAt.get(b) ?? 0));
  const newest = kept.at(-1);
  for (const t of document.querySelectorAll<HTMLElement>('.rj-tip[data-newest]')) if (t !== newest) t.removeAttribute('data-newest');
  newest?.setAttribute('data-newest', '');
}

/** Tips over a list that has just opened move off it, the outer one first: the ones inside hang from it. */
function makeRoom(): void {
  requestAnimationFrame(() => document.querySelectorAll<HTMLElement>('.rj-tip:popover-open').forEach((t) => placeTip(t, true)));
}

/** A picker's list has opened under `input`; returns what to call once it is closed. */
export function listOpened(input: HTMLElement, close: () => void): () => void {
  const entry = { input, close, at: ++count };
  lists.push(entry);
  makeRoom();
  return () => void lists.splice(lists.indexOf(entry), 1);
}

// On the window, in the capture phase: before the listeners of house-tips.js, which are on the document.
if (typeof window !== 'undefined') {
  if (typeof MutationObserver !== 'undefined') new MutationObserver(markNewest).observe(document.documentElement, { subtree: true, attributes: true, attributeFilter: ['data-rj-pinned'] });
  window.addEventListener('click', (e) => {
    pressed = e.target as Node;
    setTimeout(() => { pressed = null; });
  }, true);
  window.addEventListener('keydown', (e) => {
    const list = lists.at(-1);
    if (isTold() || e.key !== 'Escape' || e.isComposing || !list || list.input !== document.activeElement) return;
    const tips = [...document.querySelectorAll('.rj-tip:popover-open')].map((t) => openedAt.get(t) ?? 0);
    if (!tips.length || Math.max(...tips) > list.at) return;
    e.preventDefault();
    e.stopPropagation();
    list.close();
  }, true);
}
