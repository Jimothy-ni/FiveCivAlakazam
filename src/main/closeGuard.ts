/**
 * What happens when a window is asked to close, free of Electron
 * so it is unit-tested: hold the close, ask the renderer to save what is
 * pending, and close once it answers. A failed save asks the user whether to
 * keep the window; a save that is only slow asks whether to wait longer (it
 * is not called a failure), and that question goes away by itself when the save
 * ends. When the close was part of quitting the app,
 * the app quits once the
 * window has closed, instead of the quit being lost.
 */

import type { FailedMeanwhile } from '../core/failureWords';

/** What the user is asked: the save failed, it is still running after the wait, or all is saved but a file could not be added or something is open and not used yet. */
export type CloseQuestion = 'failed' | 'slow' | 'file';
/** Their answer: keep the window open, close it anyway, or (for a slow save) wait longer. */
export type CloseAnswer = 'stay' | 'close' | 'wait';

interface CloseGuardDeps {
  /** Ask the renderer to save what is pending; it answers through `flushed` with this request's number. */
  requestFlush(request: number): void;
  /**
   * Ask the user; resolves to their answer. `failed`: for 'file', what could not be added or exported and why.
   * `withdrawn` aborts when the question no longer matters: take it off the screen; its answer does not count then.
   */
  ask(question: CloseQuestion, failed: FailedMeanwhile | undefined, withdrawn: AbortSignal): Promise<CloseAnswer>;
  /** The question itself failed: nobody was asked. */
  askFailed(err: unknown): void;
  /** Close the window for real (the guard lets this close through). */
  close(): void;
  /** Whether the app is quitting (before-quit was seen). */
  quitting(): boolean;
  /** Quit the app, after the window closed. */
  quit(): void;
  /** The user kept the window open: the quit is off. */
  cancelQuit(): void;
  /** How long to wait for the renderer's answer before asking. */
  timeoutMs: number;
  setTimer?: (fn: () => void, ms: number) => unknown;
  clearTimer?: (handle: unknown) => void;
}

/** The renderer's own words, no longer than a dialog holds. */
const WORDS_SHOWN = 600;

/** The dialog text for each question; `exporting`: the save waits for an export that is still being made; `failed`: for 'file'. */
export function closeQuestionText(question: CloseQuestion, exporting = false, { words, exported, unused }: FailedMeanwhile = { words: '', exported: false }): { message: string; detail: string; buttons: string[] } {
  if (question === 'file') {
    return {
      message: unused ? 'Not everything is in your mod yet.' : exported ? 'Not everything was finished.' : 'A file could not be added to your project.',
      detail: `${words.length > WORDS_SHOWN ? `${words.slice(0, WORDS_SHOWN)}…` : words} Everything else is saved. Keep the window open to ${unused ? 'go back to it' : exported ? 'try again' : 'add the file again'}.`.trim(),
      buttons: ['Keep the window open', 'Close the window'],
    };
  }
  if (question === 'slow' && exporting) {
    return {
      message: 'Your mod is still being exported.',
      detail: 'The project is saved when the export is done. Wait for it to finish, or close now: the export stops, and the changes since the last save are lost.',
      buttons: ['Wait', 'Close without waiting'],
    };
  }
  if (question === 'slow') {
    return {
      message: 'Saving your latest changes is taking longer than expected.',
      detail: 'The project is still being saved. Wait for the save to finish, or close now and lose the changes since the last save if it does not.',
      buttons: ['Wait', 'Close without waiting'],
    };
  }
  return {
    message: 'Your latest changes are not saved.',
    detail: 'The project file could not be written. Keep the window open to try again, or close and lose the changes since the last save.',
    buttons: ['Keep the window open', 'Close without saving'],
  };
}

interface CloseGuard {
  /** The window's close event: true lets it close, false holds it (the caller prevents it). */
  onClose(): boolean;
  /**
   * The renderer's answer to request `request`: true when nothing is left unsaved, what failed when all is saved but a file
   * could not be added. An answer to an earlier request
   * (a slow save the user stopped waiting for, then a new close) is ignored: it says nothing about the edits made
   * since.
   */
  flushed(ok: boolean | FailedMeanwhile, request: number): void;
  /**
   * The page that was asked has stopped (pageStopped.ts): it will not answer, and the next close asks afresh. Resolves
   * once no question of this guard is on the screen, so another can be shown.
   */
  forget(): Promise<void>;
}

/** How long a withdrawn box is waited for: one that never answers must not keep the next question away. */
const BOX_GOES_MS = 1_000;

export function createCloseGuard(deps: CloseGuardDeps): CloseGuard {
  const setTimer = deps.setTimer ?? ((fn, ms) => setTimeout(fn, ms));
  const clearTimer = deps.clearTimer ?? ((h) => clearTimeout(h as ReturnType<typeof setTimeout>));
  let allowed = false;
  /** A close is in progress (waiting for the renderer, or asking the user). */
  let busy = false;
  let timer: unknown = null;
  /** The question asked, and the way to take it off the screen. */
  let asking: AbortController | null = null;
  /** The box of the question that is showing, until it is answered or gone. */
  let box: Promise<unknown> | null = null;
  /** A withdrawn box on its way off the screen: one shown before it is gone can keep it there for good (seen with GTK's). */
  let going: Promise<void> | null = null;
  /** The number of the close request being answered; each close asks afresh. */
  let request = 0;

  const finishClose = () => {
    allowed = true;
    busy = false;
    deps.close();
    if (deps.quitting()) deps.quit();
  };
  const stay = () => {
    busy = false;
    deps.cancelQuit();
  };
  const arm = () => {
    timer = setTimer(() => {
      timer = null;
      void ask('slow');
    }, deps.timeoutMs);
  };
  const ask = async (question: CloseQuestion, failed?: FailedMeanwhile) => {
    const mine = (asking = new AbortController());
    if (going) await going;
    // Withdrawn before it was shown.
    if (asking !== mine) return;
    let answer: CloseAnswer;
    try {
      const shown = deps.ask(question, failed, mine.signal);
      box = shown.catch(() => undefined);
      answer = await shown;
    } catch (err) {
      deps.askFailed(err);
      // Nobody agreed to lose anything: the window stays, and its next close asks afresh.
      answer = 'stay';
    }
    if (asking !== mine) return;
    asking = box = null;
    if (answer === 'close') return finishClose();
    if (answer === 'wait') return arm();
    return stay();
  };
  const withdraw = () => {
    const [was, shown] = [asking, box];
    asking = box = null;
    was?.abort();
    if (!shown) return;
    const gone = new Promise<void>((resolve) => {
      const limit = setTimer(resolve, BOX_GOES_MS);
      void shown.then(() => {
        clearTimer(limit);
        resolve();
      });
    }).then(() => {
      if (going === gone) going = null;
    });
    going = gone;
  };
  const handle = (ok: boolean | FailedMeanwhile) => {
    if (typeof ok === 'object') void ask('file', ok);
    else if (ok) finishClose();
    else void ask('failed');
  };

  return {
    forget() {
      if (timer !== null) clearTimer(timer);
      timer = null;
      withdraw();
      if (busy) stay();
      return going ?? Promise.resolve();
    },
    onClose() {
      if (allowed) return true;
      if (busy) return false;
      busy = true;
      request++;
      arm();
      deps.requestFlush(request);
      return false;
    },
    flushed(ok, answered) {
      if (!busy || allowed || answered !== request) return;
      // The save ended while the user was asked whether to wait for it: what came of it is what counts now.
      withdraw();
      if (timer !== null) {
        clearTimer(timer);
        timer = null;
      }
      handle(ok);
    },
  };
}
