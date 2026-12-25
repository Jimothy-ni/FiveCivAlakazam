import { useCallback, useEffect, useRef } from 'react';
import { useAppState, type AppState } from './state';
import { commitFocusedDraft } from './drafts';
import { keptFiles } from './removals';
import { historyFiles } from './history';
import { saidWithoutUnused, unusedWork } from './unusedWork';
import { asOne, beginClosing, forgetFailures, type Closing } from './exportsInFlight';
import { withSystemWords, type FailedMeanwhile } from '../../core/failureWords';
import { andList } from '../../core/format';
import { openKeptCopy } from '../../core/damagedProject';

/** Debounce: a save starts this long after the latest edit. */
const AUTOSAVE_DELAY_MS = 600;

/** What the user is told when a save found the project file changed by another program. */
export function changedOnDiskNotice(keptAside: string): string {
  return `The project file had been changed by another program since it was opened here (a copy, a sync or another app). This window’s version was saved, and the other version was kept beside it as ${keptAside} in the project folder. ${openKeptCopy(keptAside, 'project.5cam.json')}`;
}

/** What the user is told, once, when a kept copy that cannot be read stops unused files from being cleared away. */
export function cleanUpStoppedNotice(copies: readonly string[]): string {
  const [copy, it] = copies.length === 1 ? ['that copy', 'it'] : ['those copies', 'them'];
  return `5CAM cannot read ${andList(copies)} in the project folder. Pictures and recordings your mod no longer uses may still be needed by ${copy} of your project, so 5CAM keeps them all. If you may need ${copy}, do nothing: the unused files only take up space. If not, delete ${it}, and 5CAM moves the unused files to the bin after your next save.`;
}

/** What failed while closing, and what is open and not used yet, in one question. */
function withUnused(failed: FailedMeanwhile | null, { project, session }: Pick<AppState, 'project' | 'session'>): FailedMeanwhile | null {
  const open = project && unusedWork(project, session);
  return failed && open ? { words: `${failed.words} ${open.words}`, exported: true } : (failed ?? open);
}

/**
 * Debounced, revision-safe autosave, with an immediate flush for the moments
 * an edit must not be lost: Ctrl+S, closing the window, closing the
 * project, the page unloading, and the app unmounting.
 *
 * A ref tracks the latest state so one serialized save can always persist the
 * newest project and record the exact revision it wrote. Completion advances
 * the saved watermark only to that captured revision, so a save finishing
 * after a newer edit cannot clear the newer edit's unsaved state; each save
 * action also carries the project session it began in, so a late save of one
 * project cannot mark the next one saved.
 *
 * The project is saved as it is. Database identities are frozen at export
 * (useProjectExport), not here: freezing on the save timer locked in
 * placeholder and half-typed names.
 *
 * It also tells the main process when the renderer takes a project it was
 * offered (the startup project, a second launch's: `confirmPending`), and
 * saves wait for that, since the project is not open there until then.
 *
 * Reads state and dispatch from the shared store; call it once near the top of
 * the app. Returns `flushSave`, which resolves true once nothing is left unsaved.
 */
export function useProjectAutosave(): { flushSave: () => Promise<boolean> } {
  const { state, dispatch } = useAppState();
  const stateRef = useRef(state);
  stateRef.current = state;
  /** The save in flight, if any: one write at a time, never overlapping. */
  const inflight = useRef<Promise<boolean> | null>(null);
  /** The newest revision this hook has seen written, per session (state lags a render behind). */
  const written = useRef({ session: -1, revision: 0 });
  /** The confirmation of an offered project in flight, by session: saves wait for it. */
  const confirming = useRef<{ session: number; projectDir: string; done: Promise<boolean> } | null>(null);

  const unsaved = useCallback(() => {
    const s = stateRef.current;
    if (!s.project || !s.projectDir) return false;
    const saved = written.current.session === s.session ? Math.max(s.savedRevision, written.current.revision) : s.savedRevision;
    return s.editRevision > saved;
  }, []);

  /** Tell the main process this window took the offered project; a failure is shown, and a later save asks again. */
  const confirmOffer = useCallback(
    (session: number, projectDir: string): Promise<boolean> => {
      const confirm = window.fiveCam?.confirmProject;
      const done = (confirm ? confirm(projectDir) : Promise.resolve()).then(
        () => {
          dispatch({ type: 'projectConfirmed', session });
          return true;
        },
        (err: unknown) => {
          dispatch({ type: 'saveFailed', error: withSystemWords('Not saved: the project could not be opened for saving. Try again, or close the project and open it again.', err), session });
          return false;
        }
      );
      confirming.current = { session, projectDir, done };
      return done;
    },
    [dispatch]
  );
  /** Save the newest state once. Resolves false when the write failed. */
  const saveOnce = useCallback(async (): Promise<boolean> => {
    let s = stateRef.current;
    if (!s.project || !s.projectDir || !unsaved()) return true;
    if (confirming.current && confirming.current.session === s.session) {
      // A confirmation that failed is tried again by this save (Try again, Ctrl+S), not answered with the old failure.
      let ok = await confirming.current.done;
      if (!ok && confirming.current.session === stateRef.current.session) ok = await confirmOffer(confirming.current.session, confirming.current.projectDir);
      if (!ok) return false;
      s = stateRef.current;
      if (!s.project || !s.projectDir || !unsaved()) return true;
    }
    const { session, editRevision: revision } = s;
    dispatch({ type: 'saveStarted', session });
    try {
      const report = await window.fiveCam.saveProject(s.projectDir, s.project, [...new Set([...keptFiles(s.removed, s.undoFiles), ...historyFiles(s.history)])]);
      written.current = { session, revision: Math.max(revision, written.current.session === session ? written.current.revision : 0) };
      dispatch({ type: 'markSaved', revision, session });
      // Another program had replaced the project file since it was opened: its version was kept, and the user is told.
      if (report?.keptAside) dispatch({ type: 'showNotice', session, text: changedOnDiskNotice(report.keptAside) });
      if (report?.cleanUpStoppedBy?.length) dispatch({ type: 'showNotice', session, text: cleanUpStoppedNotice(report.cleanUpStoppedBy) });
      if (report?.droppedAssets?.length) dispatch({ type: 'dropAssets', ids: report.droppedAssets, session });
      return true;
    } catch (err) {
      dispatch({ type: 'saveFailed', error: err instanceof Error ? err.message : String(err), session });
      return false;
    }
  }, [dispatch, unsaved, confirmOffer]);

  const runSave = useCallback((): Promise<boolean> => {
    if (inflight.current) return inflight.current;
    const p = saveOnce().finally(() => {
      inflight.current = null;
    });
    inflight.current = p;
    return p;
  }, [saveOnce]);

  /**
   * Save now: wait for any save in flight, then save whatever is still
   * unsaved, until nothing is (or a write fails). Also retries a failed save.
   */
  const flushSave = useCallback(async (): Promise<boolean> => {
    // Bounded, in case edits keep arriving while saving.
    for (let i = 0; i < 10; i++) {
      if (inflight.current) {
        await inflight.current;
        continue;
      }
      if (!unsaved()) return true;
      if (!(await runSave())) return false;
    }
    return !unsaved();
  }, [runSave, unsaved]);

  /**
   * Before the window or the project closes: take the value still being typed, let a running export finish
   * and its frozen identities reach the project (a shipped mod's Types must be on disk), then save. True: all is saved.
   * (What could not be added or exported meanwhile, and nobody has told yet, is asked of `closing` by the caller.)
   */
  const saveForClose = useCallback(async (closing: Closing): Promise<boolean> => {
    commitFocusedDraft();
    for (;;) {
      await closing.settled();
      if (!(await flushSave())) return false;
      // Something begun while it saved is waited for as well.
      if (!closing.busy()) return true;
    }
  }, [flushSave]);
  /** The window's own close: true to close, false when not all is saved, what failed when all is saved but something else failed. */
  const flushBeforeClose = useCallback(async (): Promise<boolean | FailedMeanwhile> => {
    const closing = beginClosing('window');
    try {
      if (!(await saveForClose(closing)) || closing.overtaken()) return false;
      return withUnused(asOne(closing.tell()), stateRef.current) ?? true;
    } finally {
      closing.end();
    }
  }, [saveForClose]);
  useEffect(() => {
    forgetFailures(state.session);
    return () => forgetFailures();
  }, [state.session]);

  // A project the main process offered and this window took: say so, so the
  // main process opens it for this window (it is not open there before).
  const { confirmPending, projectDir: openDir, session: openSession } = state;
  useEffect(() => {
    if (!confirmPending || !openDir) return;
    void confirmOffer(openSession, openDir);
  }, [confirmPending, openDir, openSession, confirmOffer]);

  // An edit that must not wait for the debounce (identities an export froze): save now.
  const flushRevision = state.flushRevision ?? 0;
  useEffect(() => {
    if (flushRevision > stateRef.current.savedRevision) void flushSave();
  }, [flushRevision, flushSave]);

  // Debounce: shortly after the latest edit (or retry), save. Keyed on
  // `editRevision` so each edit re-arms the timer. After a save, edits that
  // landed while it ran are saved too; a failed save waits for the user (Try again)
  // or the next edit.
  const hasUnsaved = state.editRevision > state.savedRevision;
  useEffect(() => {
    if (!hasUnsaved || !state.projectDir || state.saveError) return;
    const t = setTimeout(() => void runSave().then((ok) => ok && unsaved() && void runSave()), AUTOSAVE_DELAY_MS);
    return () => clearTimeout(t);
  }, [hasUnsaved, state.editRevision, state.projectDir, state.saveError, runSave, unsaved]);

  // Ctrl+S saves at once; the window closing and the page unloading flush too.
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && !e.altKey && !e.shiftKey && e.key.toLowerCase() === 's') {
        e.preventDefault();
        // The value still being typed in the focused box is part of what is saved.
        commitFocusedDraft();
        void flushSave();
      }
    };
    const onUnload = () => void flushSave();
    window.addEventListener('keydown', onKey);
    window.addEventListener('beforeunload', onUnload);
    const offClose = window.fiveCam?.onCloseRequest?.(flushBeforeClose);
    return () => {
      window.removeEventListener('keydown', onKey);
      window.removeEventListener('beforeunload', onUnload);
      offClose?.();
      // Unmounting (the app going away) must not drop the last edits either.
      void flushSave();
    };
  }, [flushSave, flushBeforeClose]);

  // "Close project": save what is pending, then close; if the save fails, stay open and ask (CloseUnsavedQuestion).
  useEffect(() => {
    if (!state.closing) return;
    let cancelled = false;
    const closing = beginClosing('project');
    void (async () => {
      // Bounded, in case edits keep arriving while saving.
      // Not from inside the effect itself: what it does may render.
      await Promise.resolve();
      if (cancelled) return;
      const without = saidWithoutUnused();
      let unsafe = false;
      for (let i = 0; i < 5; i++) {
        const ok = await saveForClose(closing);
        if (cancelled) return;
        // The window is closing too: its question is the one asked, and answers for the project.
        if (closing.overtaken()) return dispatch({ type: 'cancelClose', quiet: true });
        const failed = ok ? closing.tell() : [];
        const told = asOne(failed.filter((f) => !f.asked));
        // An export's own question comes first; what is not used yet is asked about at the next close.
        const untold = ok && !without && !(failed.length && !told) ? withUnused(told, stateRef.current) : told;
        if (failed.length || untold) return dispatch({ type: 'cancelClose', ...(untold ? { failedMeanwhile: untold } : { quiet: true }) });
        if (!ok) {
          unsafe = true;
          break;
        }
        if (unsaved()) continue;
        // Close here first, in the same step as the check above: no edit or
        // autosave can land between the last save and the main process
        // forgetting the project (it would be lost, or refused as not open).
        dispatch({ type: 'closeProject' });
        void window.fiveCam.closeProject?.().catch(() => undefined);
        return;
      }
      dispatch({ type: 'cancelClose', failed: unsafe });
    })();
    return () => {
      cancelled = true;
      closing.end();
    };
  }, [state.closing, saveForClose, dispatch, unsaved]);

  return { flushSave };
}
