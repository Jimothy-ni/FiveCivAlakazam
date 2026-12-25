/**
 * Exports still running in this window, and files still being read into the project. Closing the project or the window waits for them: an export's frozen
 * identities are taken into the project when it finishes, and must be saved before the project goes, or a rename
 * after reopening could change a Type a shipped mod already uses. Each entry settles only once what the export
 * changed is rendered (useProjectExport), so a save after it sees the change.
 *
 * What fails while something waits to close is told by the question that close asks, since its own message goes with the
 * page. The project and the window can both be asked to close, and the window more than once: each failure is told by
 * one of them, and only by one whose answer is still listened to.
 */

import { failureWords, type FailedMeanwhile } from '../../core/failureWords';

const running = new Set<Promise<void>>();

/** A failure to tell: its words, and whether the page asks about it itself, so closing the project need not. */
export interface Untold {
  words: string;
  asked?: boolean;
  /** It is an export, not a file. */
  exported?: boolean;
}
/** Several failures as one question asks about them; null for none. */
export const asOne = (failures: readonly Untold[]): FailedMeanwhile | null =>
  failures.length ? { words: failures.map((f) => f.words).join(' '), exported: failures.some((f) => f.exported) } : null;
/** What failed while closing waited, until a close tells it. */
let untold: Untold[] = [];
/** The closes waiting now, and how often the window was asked to close. */
const waiting = new Set<symbol>();
let windowAsked = 0;
let windowsWaiting = 0;

/**
 * Count `done` as a running export until it settles. It resolves with what to tell the user when the export failed, or
 * nothing.
 */
export function trackExport(done: Promise<string | Untold | void>): void {
  const entry = done
    .catch((err: unknown) => failureWords(err).said ?? 'A file could not be added.')
    .then((failed) => {
      if (failed && waiting.size) untold.push(typeof failed === 'string' ? { words: failed } : failed);
    })
    .finally(() => running.delete(entry));
  running.add(entry);
}

/**
 * Count a picture, recording or other file being added to the project: closing waits for it, so it is saved and not
 * dropped. What it adds must be rendered by the time `adding` settles (dispatch it in flushSync), so that save sees it.
 * One that fails resolves with what to tell the user.
 */
export const trackFile: (adding: Promise<string | void>) => void = trackExport;

/** One request to close the project or the window, from when it is made until it is answered (`end`). */
export interface Closing {
  /** Resolves once no export is running and no file is being added (one started meanwhile is waited for too). */
  settled: () => Promise<void>;
  /** Whether something is running again. */
  busy: () => boolean;
  /**
   * Whether another request answers in its place: the window's latest, over an earlier one (whose answer the main process
   * no longer takes) and over the project's, which goes with the window. This one then closes and says nothing.
   */
  overtaken: () => boolean;
  /** What failed and nobody has told, for this request to tell now. */
  tell: () => Untold[];
  end: () => void;
}

export function beginClosing(what: 'project' | 'window'): Closing {
  const id = Symbol(what);
  waiting.add(id);
  const besideWindow = windowsWaiting > 0;
  if (what === 'window') {
    windowAsked++;
    windowsWaiting++;
  }
  const asked = windowAsked;
  return {
    settled: async () => {
      while (running.size) await Promise.all([...running]);
    },
    busy: () => running.size > 0,
    overtaken: () => windowAsked !== asked || (what === 'project' && besideWindow),
    tell: () => untold.splice(0),
    end: () => {
      if (waiting.delete(id) && what === 'window') windowsWaiting--;
    },
  };
}

/** Whether something waits to close, so what fails now is told by its question. */
export const closingWaits = (): boolean => waiting.size > 0;

let openSession: number | undefined;
/** Another project is open, or none (`session`): what failed in the last one is not said of this one. */
export function forgetFailures(session?: number): void {
  untold = [];
  openSession = session;
}
/** Whether the project of `session` is still the open one, for work that ends after its editor is gone. */
export const stillOpen = (session: number): boolean => openSession === undefined || openSession === session;
