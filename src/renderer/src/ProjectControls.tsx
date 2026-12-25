/**
 * Small project controls placed into the shell: Close project in the top bar,
 * the notice after a backup was opened, and the lines saying where an export
 * and a zip go, with Change…. Kept in one file so the shell
 * components only gain a line each.
 */

import { useEffect, useRef, useState } from 'react';
import type { ZipPlace } from '../../preload/api';
import { useAppState } from './state';
import { closeWithoutUnused } from './unusedWork';
import { ConfirmDialog, LazyDisclosure, Path, TechnicalDetails } from './ui';
import { focusEditorHeading } from './analysis';
import { removalName, type Removal } from './removals';
import { kindNoun } from '../../core/registry';
import { NOT_MODS_FOLDER, type NotInMods } from '../../core/exportProfiles';
import { failureWords } from '../../core/failureWords';
import { NOT_SAVED } from '../../core/stoppedWords';
import { Terms } from './terms';
import { quotedName } from '../../core/format';

/** Top bar: save what is pending, then go back to the Welcome page. */
export function CloseProjectButton() {
  const { state, dispatch } = useAppState();
  return (
    <button type="button" className="rj-btn rj-quiet rj-small" disabled={state.closing} onClick={() => dispatch({ type: 'requestClose' })}>
      {state.closing ? 'Closing…' : 'Close project'}
    </button>
  );
}

/**
 * "Close project" could not save (the project's folder is gone, its disk is full): keep it open, or close it without
 * the changes since the last save, as closing the window offers (src/main/closeGuard.ts). Or a file still being added
 * while it closed could not be: said here, since its own message goes with the page. Or something is open in an editor of
 * its own and not used yet (unusedWork.ts).
 */
export function CloseUnsavedQuestion() {
  const { state, dispatch } = useAppState();
  const { failedMeanwhile: failed } = state;
  if (failed) return (
    <ConfirmDialog
      title={failed.exported || failed.unused ? 'Close the project anyway?' : 'Close the project without this file?'}
      message={`${failed.words} Everything else is saved. Keep the project open to ${failed.unused ? 'go back to it' : failed.exported ? 'try again' : 'add the file again'}.`}
      confirmLabel="Close the project"
      cancelLabel="Keep the project open"
      onConfirm={() => {
        closeWithoutUnused();
        dispatch({ type: 'requestClose' });
      }}
      onCancel={() => dispatch({ type: 'keepOpen' })}
    />
  );
  if (!state.askClose) return null;
  const why = state.saveError ? failureWords(state.saveError).said : null;
  return (
    <ConfirmDialog
      title="Close the project without saving?"
      message={`${why ?? NOT_SAVED} If you close the project now, the changes since the last save are lost.`}
      confirmLabel="Close without saving"
      cancelLabel="Keep the project open"
      onConfirm={() => {
        dispatch({ type: 'closeProject' });
        void window.fiveCam.closeProject?.().catch(() => undefined);
      }}
      onCancel={() => dispatch({ type: 'keepOpen' })}
    />
  );
}

/** How long after the notice appears its live region is filled, so it is announced. */
export const NOTICE_ANNOUNCE_DELAY_MS = 100;

/** The words of an always-mounted live region: empty at first, filled a moment after `text` (or `key`) changes. */
function useSpoken(text: string | null | undefined, key?: string): string {
  const [spoken, setSpoken] = useState('');
  useEffect(() => {
    setSpoken('');
    if (!text) return;
    const t = setTimeout(() => setSpoken(text), NOTICE_ANNOUNCE_DELAY_MS);
    return () => clearTimeout(t);
  }, [text, key]);
  return spoken;
}

/**
 * Says so when a project's backup copy was opened instead of its damaged or
 * missing file. The live region is always mounted (empty) and filled a moment
 * after the notice appears: a region that arrives with its text already in it
 * is often not read out. The visible words are the same text, hidden from
 * assistive technology so they are not read twice.
 */
export function OpenNotice() {
  const { state, dispatch } = useAppState();
  const spoken = useSpoken(state.notice);
  return (
    <>
      <div className="rj-visually-hidden" role="status">
        {spoken}
      </div>
      {state.notice && (
        <div className="rj-notice rj-warn fc-open-notice">
          <div className="rj-words" aria-hidden="true">
            <NoticeLines text={state.notice} />
          </div>
          {state.noticeDetails && <TechnicalDetails text={state.noticeDetails} />}
          <div className="rj-actions">
            <button type="button" className="rj-btn rj-quiet rj-small" onClick={() => { dispatch({ type: 'dismissNotice' }); focusEditorHeading(); }}>
              Dismiss
            </button>
          </div>
        </div>
      )}
    </>
  );
}

/** A notice in paragraphs, and its lines marked "• " in lists. */
function NoticeLines({ text }: { text: string }) {
  const blocks: (string | string[])[] = [];
  for (const line of text.split('\n').filter((l) => l.trim())) {
    const item = line.startsWith('• ') ? line.slice(2) : undefined;
    const last = blocks.at(-1);
    if (item === undefined) blocks.push(line);
    else if (Array.isArray(last)) last.push(item);
    else blocks.push([item]);
  }
  return blocks.map((b, i) => (Array.isArray(b) ? <ul key={i}>{b.map((x, n) => <li key={n}>{x}</li>)}</ul> : <p key={i}>{b}</p>));
}

/** Put back something deleted, and go to it: the button pressed is gone, so focus moves to its editor's heading. */
function UndoDelete({ removal }: { removal: Removal }) {
  const { dispatch } = useAppState();
  return (
    <button
      type="button"
      className="rj-btn rj-secondary rj-small"
      aria-label={`Undo deleting ${removalName(removal).name}`}
      onClick={() => {
        dispatch({ type: 'undoRemove', key: removal.key });
        focusEditorHeading();
      }}
    >
      Undo
    </button>
  );
}

/**
 * After a delete: what went, with Undo. It sits at the top of the editor, just before the heading focus lands on, and
 * stays until it is undone, dismissed or replaced by the next delete's: it never takes focus and is on no timer.
 * Dismissing it loses nothing: what was deleted stays under "Deleted" in the side list until the project is closed.
 */
export function DeletedNotice() {
  const { state, dispatch } = useAppState();
  const last = state.deletedNotice ? state.removed?.find((r) => r.key === state.deletedNotice) : undefined;
  const { name, kind } = last ? removalName(last) : { name: '', kind: null };
  const what = `Deleted the ${kind ? kindNoun(kind) : 'file'} ${quotedName(name)}.`;
  const spoken = useSpoken(last ? `${what} Undo is just before the heading.` : null, last?.key);
  const box = useRef<HTMLDivElement>(null);
  // Above the heading that takes focus, so scrolling to the heading alone would leave it out of sight.
  useEffect(() => {
    if (last) box.current?.scrollIntoView?.({ block: 'nearest' });
  }, [last]);
  return (
    <>
      <div className="rj-visually-hidden" role="status">
        {spoken}
      </div>
      {last && (
        <div className="rj-notice fc-open-notice" data-notice="deleted" ref={box}>
          <div className="rj-words">
            <strong>{what}</strong> You can undo this until you close the project, here or under Deleted in the side list.
          </div>
          <div className="rj-actions">
            <UndoDelete removal={last} />
            <button
              type="button"
              className="rj-btn rj-quiet rj-small"
              onClick={() => {
                dispatch({ type: 'dismissDeleted' });
                focusEditorHeading();
              }}
            >
              Dismiss
            </button>
          </div>
        </div>
      )}
    </>
  );
}

/** Side list, under the parts: everything deleted since the project was opened, newest first, each with Undo. */
export function DeletedList() {
  const { state } = useAppState();
  const removed = state.removed ?? [];
  if (removed.length === 0) return null;
  return (
    <LazyDisclosure summary="Deleted" countWords={String(removed.length)} rememberKey="deleted">
      {() => (
        <ul className="fc-recent-list">
          {[...removed].reverse().map((r) => (
            <li key={r.key} className="fc-recent-item">
              <span>{removalName(r).name}</span>
              <UndoDelete removal={r} />
            </li>
          ))}
        </ul>
      )}
    </LazyDisclosure>
  );
}

/**
 * Side panel, export section: where a MODS-folder export goes, with Change….
 * `refresh` changes after each export, so a folder chosen then shows here.
 */
export function ExportFolder({ refresh, found }: { refresh: unknown; /** The game's MODS folder on this computer, said when exports do not go there. */ found?: string | undefined }) {
  const [folder, setFolder] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  /** The folder is not one the game reads mods from, and that one, when it is known. */
  const [notInMods, setNotInMods] = useState<NotInMods | null>(null);
  useEffect(() => {
    let cancelled = false;
    Promise.resolve()
      .then(() => window.fiveCam.exportFolderPlace?.())
      .then((place) => {
        if (!cancelled) setNotInMods(place && !place.isMods ? place : null);
      })
      .catch(() => undefined);
    return () => {
      cancelled = true;
    };
  }, [refresh, folder]);
  useEffect(() => {
    let cancelled = false;
    Promise.resolve()
      .then(() => window.fiveCam.exportFolder())
      .then((dir) => {
        if (!cancelled) setFolder(typeof dir === 'string' ? dir : null);
      })
      .catch(() => undefined);
    return () => {
      cancelled = true;
    };
  }, [refresh]);
  const words = error ? failureWords(error) : null;
  const change = async () => {
    setError(null);
    try {
      const dir = await window.fiveCam.chooseExportFolder();
      if (dir) setFolder(dir);
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    }
  };
  return (
    <div className="fc-export-folder">
      <p className="fc-note">
        <Terms>{folder ? (
          <>
            Exports to <Path at={folder} />
          </>
        ) : (
          'You choose the MODS folder at the first export; later exports go to the same folder.'
        )}</Terms>
      </p>
      {found && found !== folder && <p className="fc-note"><Terms>MODS folder found: <Path at={found} /></Terms></p>}
      <button type="button" className="rj-btn rj-secondary rj-small" onClick={() => void change()}>
        {folder ? 'Change…' : 'Choose now…'}
      </button>
      {folder && notInMods && (
        <p className="rj-notice rj-warn">
          {NOT_MODS_FOLDER} {notInMods.modsFolder ? <>To play your mod, choose “Change…” and pick <Path at={notInMods.modsFolder} />.</> : 'To play your mod, choose “Change…” and pick the MODS folder.'}
        </p>
      )}
      <span className="rj-error" role="status">{error && `The folder could not be chosen. ${words?.said ?? 'Try again.'}`}</span>
      {words?.technical && <TechnicalDetails text={words.technical} />}
    </div>
  );
}

/** Side panel, "Zip to share": where the .zip goes, with Change… and the way back to the project's build folder. */
export function ZipFolder({ refresh }: { refresh: unknown }) {
  const [place, setPlace] = useState<ZipPlace | null>(null);
  const [error, setError] = useState<string | null>(null);
  const changeButton = useRef<HTMLButtonElement>(null);
  useEffect(() => {
    let cancelled = false;
    Promise.resolve()
      .then(() => window.fiveCam.zipFolder())
      .then((found) => {
        if (!cancelled) setPlace(found);
      })
      .catch(() => undefined);
    return () => {
      cancelled = true;
    };
  }, [refresh]);
  const words = error ? failureWords(error) : null;
  const choose = async (toBuild: boolean) => {
    setError(null);
    try {
      setPlace(await window.fiveCam.chooseZipFolder(toBuild));
      // That button goes with the folder it left.
      if (toBuild) changeButton.current?.focus();
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    }
  };
  return (
    <div className="fc-export-folder">
      <p className="fc-note">
        <Terms>{place?.dir ? <>The .zip goes into <Path at={place.dir} /></> : 'The .zip goes into the project’s build folder, beside the mod.'}</Terms>
      </p>
      {place && !place.there && <p className="rj-notice rj-warn">That folder is not there now. The next export asks where the .zip goes.</p>}
      <div className="fc-buttons">
        <button type="button" ref={changeButton} className="rj-btn rj-secondary rj-small" aria-label="Change where the .zip goes" onClick={() => void choose(false)}>
          Change…
        </button>
        {place?.dir && (
          <button type="button" className="rj-btn rj-secondary rj-small" onClick={() => void choose(true)}>
            Use the build folder
          </button>
        )}
      </div>
      <span className="rj-error" role="status">{error && `The folder could not be chosen. ${words?.said ?? 'Try again.'}`}</span>
      {words?.technical && <TechnicalDetails text={words.technical} />}
    </div>
  );
}
