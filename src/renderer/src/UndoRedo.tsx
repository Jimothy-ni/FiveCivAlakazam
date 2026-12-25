/**
 * Undo and Redo of every edit (history.ts): the two buttons in the top bar, the keys, and the Edit menu's lines, all one
 * thing. Each goes to where the change was made, marks the box and says what was done, so nothing changes out of sight.
 */

import { useCallback, useEffect, useRef, useState } from 'react';
import { flushSync } from 'react-dom';
import { focusEditorHeading } from './analysis';
import { commitFocusedDraft } from './drafts';
import { showControl } from './editors/shared/widgets';
import { releaseHeldRows } from './heldRows';
import { openItem, stepWords, type History, type Step } from './history';
import { controlWords, draftBox, endTyping, isTextBox, undoInOwnBox } from './presses';
import { useAppState } from './state';

/** What Undo would take back, as its button says it: the last step, or before that a value still being typed. */
interface Aim { past: readonly Step[]; draft: string | undefined }

export function UndoRedo() {
  const { state, dispatch } = useAppState();
  const { project, history, closing } = state;
  const now = useRef(state);
  now.current = state;

  // A value still being typed is the last change, though no step yet.
  const [draft, setDraft] = useState<string>();
  useEffect(() => {
    // Once the box has been drawn with what was typed.
    const look = () => queueMicrotask(() => { const box = draftBox(); setDraft(box && controlWords(box)); });
    const events = ['input', 'focusin', 'focusout', 'click', 'keyup'];
    for (const e of events) window.addEventListener(e, look);
    return () => { for (const e of events) window.removeEventListener(e, look); };
  }, []);

  const aim = useCallback((): Aim => { const box = draftBox(); return { past: now.current.history?.past ?? [], draft: box && controlWords(box) }; }, []);
  /** The aim when the mouse went down: that takes the focus from the box, which then saves or refuses its value. */
  const pressed = useRef<Aim | null>(null);

  const go = useCallback((back: boolean, aimed: Aim, key: boolean) => {
    if (now.current.closing) return;
    commitFocusedDraft();
    const past = now.current.history?.past ?? [];
    // Leaving the box refused what was typed in it: that was the Undo.
    const saved = past.length > aimed.past.length || (past.length === aimed.past.length && past.at(-1) !== aimed.past.at(-1));
    if (back && aimed.draft && !saved) {
      flushSync(() => dispatch({ type: 'sayUndone', words: `Undone: ${stepWords({ what: aimed.draft!, item: openItem(now.current) }, now.current.project!)}` }));
      return;
    }
    // A row being filled in may go, or be another one now.
    releaseHeldRows();
    flushSync(() => dispatch({ type: back ? 'undo' : 'redo' }));
    endTyping();
    const done = now.current.history?.said;
    // The keys go on in the text they changed; a button keeps the focus. Nothing else moves it, unless what had it is gone.
    const lost = !document.activeElement || document.activeElement === document.body;
    if (done?.field) showControl({ field: done.field, control: done.control, caret: done.caret }, (el) => lost || (key && isTextBox(el)));
    if (lost) focusEditorHeading();
  }, [dispatch]);

  const asked = useCallback((back: boolean, held: boolean) => {
    // A dialog's boxes are not the project's yet, and what is under it is out of reach.
    if (undoInOwnBox(back) || document.querySelector('dialog[open]')) return;
    // A held key goes on through one box, and stops before it takes back something elsewhere.
    if (held && !sameBox(now.current.history, back)) return;
    go(back, aim(), true);
  }, [go, aim]);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.defaultPrevented || !(e.ctrlKey || e.metaKey) || e.altKey) return;
      // On a keyboard without these letters, the key that stands in their place.
      const key = /^[a-z]$/i.test(e.key) ? e.key.toLowerCase() : /^Key([A-Z])$/.exec(e.code)?.[1]?.toLowerCase();
      const back = key === 'z' && !e.shiftKey;
      if (!back && !(key === 'z' && e.shiftKey) && !(key === 'y' && !e.shiftKey)) return;
      // Never the browser's own: it would take back typing in another box (presses.ts undoInOwnBox).
      e.preventDefault();
      asked(back, e.repeat);
    };
    window.addEventListener('keydown', onKey);
    const offMenu = window.fiveCam?.onHistoryRequest?.((what) => asked(what === 'undo', false));
    return () => {
      window.removeEventListener('keydown', onKey);
      offMenu?.();
    };
  }, [asked]);

  const button = (back: boolean) => {
    const step = (back ? history?.past : history?.future)?.at(-1);
    const word = back ? 'Undo' : 'Redo';
    const name = !project ? undefined : back && draft ? `Undo: ${stepWords({ what: draft, item: openItem(state) }, project)}` : step && `${word}: ${stepWords(step, project)}`;
    const why = back ? 'Nothing to undo: no change since the project was opened.' : 'Nothing to redo: Redo puts back what Undo took back.';
    const key = back ? 'Z' : 'Y';
    return (
      // The words for the mouse stand on the frame: on the button a screen reader would say them a second time.
      <span title={name ? `${name} (Ctrl+${key})` : why}>
        {/* Not `disabled`: after the last Undo the focus stays on it. */}
        <button type="button" className="rj-btn rj-secondary rj-small" aria-label={name ?? word} aria-disabled={!name || closing || undefined}
          aria-description={name ? undefined : why} aria-keyshortcuts={`Control+${key}`} onPointerDown={() => { pressed.current = aim(); }}
          onClick={(e) => {
            // By the keyboard there was no mouse before it.
            const aimed = (e.detail && pressed.current) || aim();
            pressed.current = null;
            if (name || aimed.draft) go(back, aimed, false);
          }}>
          {word}
        </button>
      </span>
    );
  };
  return (
    <>
      <span className="fc-history">
        {button(true)}
        {button(false)}
      </span>
      <span className="fc-history-said" role="status">{history?.said && <span key={history.said.count} title={history.said.words}>{history.said.words}</span>}</span>
    </>
  );
}

/** Whether the next step is in the box the last one was in. */
function sameBox(history: History | undefined, back: boolean): boolean {
  const next = (back ? history?.past : history?.future)?.at(-1);
  const last = history?.said;
  return !!next && !!last?.control && next.control?.field === last.control.field && next.control.name === last.control.name;
}
