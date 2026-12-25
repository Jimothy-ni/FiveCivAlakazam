/**
 * A key held down presses a button once. The browser presses the focused button again at each repeat of a held Enter,
 * and a Remove gives the focus to the next one: a list was emptied in under a second, and "Remove from list" on the start
 * page its projects. In a box of a form it sends the form again, and the box may be that of a question the same press
 * opened. Asked at the window, so no button has to.
 */

import { useEffect } from 'react';

export function usePressOnce(): void {
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== 'Enter' || !e.repeat || !(e.target instanceof Element)) return;
      if (e.target.closest('button, summary, a[href]') || (e.target instanceof HTMLInputElement && e.target.form)) e.preventDefault();
    };
    window.addEventListener('keydown', onKey, true);
    return () => window.removeEventListener('keydown', onKey, true);
  }, []);
}
