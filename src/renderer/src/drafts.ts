/**
 * A value still being typed. Some boxes keep what is typed as a draft until typing ends, when they save it: a box in
 * other units than the game keeps (tiles per move), a three-digit hex colour. Ctrl+S, Ctrl+E and closing read the
 * project, so they first end the typing in the focused box the way leaving it would, and wait for the result: the
 * box's own blur handler runs (it saves a valid draft and drops an invalid one, as leaving it does), the resulting
 * project is rendered at once, and the box keeps focus, so the user can go on typing.
 */

import { flushSync } from 'react-dom';

export function commitFocusedDraft(): void {
  if (typeof document === 'undefined') return;
  const el = document.activeElement;
  if (!(el instanceof HTMLInputElement || el instanceof HTMLTextAreaElement)) return;
  // React's onBlur listens for focusout; the element itself keeps focus.
  flushSync(() => {
    el.dispatchEvent(new FocusEvent('focusout', { bubbles: true, relatedTarget: null }));
  });
}
