/**
 * What is chosen is in view: every list of the app that scrolls on its own shows its chosen row (or its first ticked box)
 * when it comes on the page, when what it holds changes, and on the way back to it. Only the list scrolls, never the page.
 */
import { useLayoutEffect, type RefObject } from 'react';

const CHOSEN = '[aria-current]:not([aria-current="false"]), input[type="checkbox"]:checked';
/** Pictures drawn until the rows have their real heights (`content-visibility` guesses those out of sight). */
const SETTLES = 12;

/** The heading of the row's group, which stays at the top of the list over its rows, and the heads of the columns above that. */
function headings(list: HTMLElement, row: Element): { group: HTMLElement | undefined; cols: number } {
  let e = row.closest('.rj-browse-row')?.previousElementSibling;
  while (e && !e.matches('.rj-browse-group')) e = e.previousElementSibling;
  return { group: (e as HTMLElement | null) ?? undefined, cols: list.querySelector<HTMLElement>('.rj-browse-cols')?.offsetHeight ?? 0 };
}

/**
 * Scrolls `list` when its chosen row is not wholly in sight, in the list and in the window: to the heading of its group
 * where both fit, so no heading stands there without its rows, else the row a third of the way down. Returns whether it had to.
 */
export function showChosen(list: HTMLElement, selector = CHOSEN): boolean {
  const found = list.querySelector<HTMLElement>(selector);
  // A list as tall as its rows hides none: whether it is in the window is the page's own matter.
  if (!found || list.scrollHeight <= list.clientHeight + 1) return false;
  const row = found.matches('input') ? (found.closest('label') ?? found) : found;
  const at = row.getBoundingClientRect();
  if (at.height === 0) return false;
  const top = list.getBoundingClientRect().top + list.clientTop;
  // A list of rows may reach below its pane or the window; tick boxes are looked at in their own frame only.
  const ticks = row !== found;
  const pane = list.closest('main, nav')?.getBoundingClientRect().bottom ?? Infinity;
  const room = Math.max(at.height, (ticks ? top + list.clientHeight : Math.min(top + list.clientHeight, pane, window.innerHeight)) - top);
  const { group, cols } = headings(list, row);
  const over = cols + (group?.offsetHeight ?? 0);
  if (at.top >= top + over - 1 && at.bottom <= top + room + 1) return false;
  // Where the heading stands when it does not stay: right over its first row.
  const first = group?.nextElementSibling?.getBoundingClientRect().top;
  const head = group && first !== undefined ? first - group.offsetHeight : undefined;
  const was = list.scrollTop;
  list.scrollTop += head !== undefined && at.bottom - head <= room - cols - 24 ? head - top - cols : at.top - top - Math.max(over + 8, (room - at.height) / 3);
  // At the end of a list that reaches out of sight, the page has to give the rest.
  if (!ticks && top < window.innerHeight && row.getBoundingClientRect().bottom > top + room + 1) row.scrollIntoView?.({ block: 'nearest' });
  return Math.abs(list.scrollTop - was) > 0.5;
}

/**
 * Shows what is chosen and again until the rows have settled, unless someone scrolls or presses meanwhile. `first` puts the
 * list where it was left. Returns how to stop.
 */
export function keepChosenShown(list: HTMLElement, first?: (() => void) | undefined): () => void {
  let left = SETTLES;
  let frame = 0;
  const stop = () => {
    left = 0;
    if (frame) cancelAnimationFrame(frame);
    for (const e of ['wheel', 'pointerdown', 'keydown', 'touchstart']) list.removeEventListener(e, stop);
  };
  const again = () => {
    frame = 0;
    if (left-- <= 0 || !list.isConnected) return stop();
    first?.();
    showChosen(list);
    if (typeof requestAnimationFrame === 'function') frame = requestAnimationFrame(again);
  };
  for (const e of ['wheel', 'pointerdown', 'keydown', 'touchstart']) list.addEventListener(e, stop, { passive: true });
  again();
  return stop;
}

/** {@link keepChosenShown} for a list of a component: when it comes on the page or gets its size (a fold opens), and when `key` changes. */
export function useChosenInView(ref: RefObject<HTMLElement | null>, key?: unknown): void {
  useLayoutEffect(() => {
    const list = ref.current;
    if (!list) return;
    let stop = keepChosenShown(list);
    if (typeof ResizeObserver === 'undefined') return () => stop();
    let had = list.clientHeight > 0;
    const observer = new ResizeObserver(() => {
      const has = list.clientHeight > 0;
      if (has && !had) {
        stop();
        stop = keepChosenShown(list);
      }
      had = has;
    });
    observer.observe(list);
    return () => {
      observer.disconnect();
      stop();
    };
  }, [ref, key]);
}
