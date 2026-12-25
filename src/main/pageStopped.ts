/**
 * What happens when the window's page stops by itself (it ran out of memory, most often), free of Electron so it is
 * unit-tested: without this the window stays, blank and without a word. The user is told, and offered the project again as
 * it was last saved. The page may stop again on the same project, so the start page is offered beside it.
 */

import { OPEN_AGAIN, SAVED_AS_LAST, START_AGAIN, TO_START_PAGE, WINDOW_STOPPED } from '../core/stoppedWords';

interface PageStoppedDeps {
  /**
   * Forget what the window had open. Gives the way to have it opened by the page's next start, or null when no saved
   * project was open; and when no other question is on the screen any more.
   */
  forget(): { reopen: (() => void) | null; clear: Promise<void> };
  ask(question: { message: string; detail: string; buttons: string[] }): Promise<number>;
  /** Start the page afresh. */
  restart(): unknown;
  /** Close the window; nothing in it can be asked to save. */
  close(): unknown;
}

function stoppedQuestion(reason: string, project: boolean): { message: string; detail: string; buttons: string[] } {
  const why = reason === 'oom' ? 'It ran out of memory. Very large pictures can do that, and so can other programs that need much memory.' : 'Often that is for want of memory: very large pictures can do that, and so can other programs that need much of it.';
  return {
    message: WINDOW_STOPPED,
    detail: project
      ? `${why} ${SAVED_AS_LAST} Open it again to go on from there.`
      : `${why} Start again to go on.`,
    buttons: project ? [OPEN_AGAIN, TO_START_PAGE, 'Close 5CAM'] : [START_AGAIN, 'Close 5CAM'],
  };
}

interface PageStopped {
  /** The page stopped, for Electron's `reason`. */
  stopped(reason: string): Promise<void>;
  /** Whether there is no page now, so the window closes without asking it to save. */
  gone(): boolean;
}

export function createPageStopped(deps: PageStoppedDeps): PageStopped {
  let gone = false;
  return {
    async stopped(reason) {
      // Closed on purpose, or already told.
      if (reason === 'clean-exit' || gone) return;
      gone = true;
      const { reopen, clear } = deps.forget();
      await clear;
      const question = stoppedQuestion(reason, reopen !== null);
      const answer = await deps.ask(question);
      if (answer === question.buttons.length - 1) return void deps.close();
      if (answer === 0) reopen?.();
      gone = false;
      deps.restart();
    },
    gone: () => gone,
  };
}
