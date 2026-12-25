/**
 * Making a project from the start page. 5CAM makes its folder, named after the mod or as the person says, or takes an
 * empty folder they chose: the whole path is shown before anything is made, and the main process makes exactly the
 * folder shown or none (main/newProjectFolder.ts).
 */
import { projectFolderName, seemsBlank } from '../../core/exportNames';
import { useCallback, useEffect, useId, useRef, useState } from 'react';
import { failureWords, type FailureWords } from '../../core/failureWords';
import type { FolderWishes, NewProjectPlace, NoProjectsFolder } from '../../preload/api';
import { Checkbox, Path, TechnicalDetails, useModalDialog } from './ui';

/** Runs an action of the start page, which is busy meanwhile and says what failed. */
type Attempt = (what: string, fn: () => Promise<void>) => Promise<void>;

interface Found {
  /** The folder a project of this name would get; null until it is known, or while there is no name. */
  place: NewProjectPlace | null;
  /** The folder chosen for projects that cannot be used now, which 5CAM never swaps for another without asking. */
  gone: NoProjectsFolder | null;
  /** Why there is no folder, in words. */
  problem: string | null;
}
const NOTHING: Found = { place: null, gone: null, problem: null };

export interface ProjectFolder extends Found {
  wishes: FolderWishes;
  wish: (change: FolderWishes) => void;
  /** The folder for the name and wishes as they are now, waited for when it is still being asked. */
  current: () => Promise<NewProjectPlace | null>;
  /** Ask again: another place was chosen, or making the project failed. */
  again: () => Promise<NewProjectPlace | null>;
}

export function useProjectFolder(name: string): ProjectFolder {
  const [found, setFound] = useState<Found>(NOTHING);
  const [wishes, setWishes] = useState<FolderWishes>({});
  const asked = useRef(0);
  const reply = useRef<Promise<NewProjectPlace | null>>(Promise.resolve(null));
  const again = useCallback(() => {
    const mine = ++asked.current;
    const show = (next: Found) => {
      if (mine === asked.current) setFound(next);
      return next.place;
    };
    reply.current = !seemsBlank(name)
      ? window.fiveCam.newProjectFolder(name.trim(), wishes).then(
          (answer) => show('chosen' in answer ? { ...NOTHING, gone: answer } : { ...NOTHING, place: answer }),
          (err: unknown) => show({ ...NOTHING, problem: failureWords(err).said ?? 'The folder for the project could not be worked out. Choose another place with “Change place…”.' })
        )
      : Promise.resolve(show(NOTHING));
    return reply.current;
  }, [name, wishes]);
  useEffect(() => {
    void again();
  }, [again]);
  const wish = useCallback((change: FolderWishes) => setWishes((w) => ({ ...w, ...change })), []);
  return { ...found, wishes, wish, current: useCallback(() => reply.current, []), again };
}

/** Whether “Create project” waits for something said beside it: a name, or a folder. */
export const cannotCreate = (name: string, folder: ProjectFolder) => seemsBlank(name) || !!folder.problem || !!folder.gone;

/** Why a project cannot be made yet, under the box of its name. */
export function NoNameYet({ name, id }: { name: string; id: string }) {
  return (
    <span className="rj-note" id={id} role="status">
      {!seemsBlank(name) ? '' : name.trim() ? 'Nothing in this name can be seen. Type one with letters that can; then the project can be created.' : 'Type a name first; then the project can be created.'}
    </span>
  );
}

/** Where the project goes: the whole path, with ways to change its last name and its place. */
export function ProjectFolderLine({ folder, busy, attempt }: { folder: ProjectFolder; busy: boolean; attempt: Attempt }) {
  const id = useId();
  const { place, gone, problem, wishes, wish } = folder;
  /** The box for the folder's own name is open. */
  const [naming, setNaming] = useState(false);
  const nameButton = useRef<HTMLButtonElement>(null);
  const placeButton = useRef<HTMLButtonElement>(null);
  /** The button pressed went with what it was in: the next one to focus, once it is there and can be. */
  const [focusNext, setFocusNext] = useState<typeof nameButton | null>(null);
  useEffect(() => {
    if (!focusNext?.current || focusNext.current.disabled) return;
    focusNext.current.focus();
    setFocusNext(null);
  }, [focusNext, busy, naming, place, gone]);
  const change = (instead: boolean) => void attempt('That folder cannot be used.', async () => {
    if (!(await window.fiveCam.chooseProjectsHome(...(instead ? [true] : [])))) return;
    if (instead) setFocusNext(placeButton);
    // Whether a project goes into an empty folder itself was said of the other one. Saying no asks for the folder again.
    if (wishes.itself) wish({ itself: undefined });
    else await folder.again();
  });
  const called = wishes.called && !seemsBlank(wishes.called) ? wishes.called.trim() : null;
  const fits = called && projectFolderName(called);
  const ownName = !place?.itself && !gone;
  return (
    <div className="rj-field fc-new-folder" role="group" aria-labelledby={id}>
      <span className="rj-name" id={id}>Its folder <span className="rj-optional">{gone ? '' : place?.itself ? '(the empty one you chose)' : '(5CAM makes it)'}</span></span>
      <div className="fc-new-folder-line">
        {place ? <Path at={place.folder} /> : <code>{problem || gone ? '' : 'Named after the mod'}</code>}
        <div className="fc-buttons">
          {!naming && ownName && (
            <button type="button" ref={nameButton} className="rj-btn rj-secondary rj-small" disabled={busy || !place} onClick={() => {
              wish({ called: place!.folder.split(/[\\/]/).pop()! });
              setNaming(true);
            }}>
              Change name
            </button>
          )}
          <button type="button" ref={placeButton} className="rj-btn rj-secondary rj-small" disabled={busy} onClick={() => change(false)}>
            Change place…
          </button>
        </div>
      </div>
      {naming && ownName && (
        <div className="fc-new-folder-name">
          <label className="rj-field">
            <span className="rj-name">Folder name</span>
            <input value={wishes.called ?? ''} autoFocus onFocus={(e) => e.currentTarget.select()} onChange={(e) => wish({ called: e.target.value })} />
          </label>
          <button type="button" className="rj-btn rj-quiet rj-small" onClick={() => {
            wish({ called: undefined });
            setNaming(false);
            setFocusNext(nameButton);
          }}>
            Name it after the mod
          </button>
        </div>
      )}
      {place?.empty && (
        <Checkbox checked={!!wishes.itself} onChange={(on) => wish({ itself: on || undefined })}
          label={`Put the project in “${place.parent.split(/[\\/]/).filter(Boolean).pop() ?? place.parent}” itself: it is empty`} />
      )}
      <span className="rj-note" role="status">
        {[
          fits && fits !== called && ownName ? `Not every computer can have a folder called “${called}”, so it becomes “${fits}”.` : '',
          place?.taken ? `“${place.taken}” is there already and stays as it is, so this one gets a number.` : '',
        ].filter(Boolean).join(' ')}
      </span>
      {problem && <span className="rj-error">{problem}</span>}
      <div className={gone ? 'rj-notice rj-warn' : undefined}>
        <div className="rj-words" role="status">{gone?.why}</div>
        {gone && (
          <div className="rj-actions">
            <button type="button" className="rj-btn rj-secondary rj-small" disabled={busy} onClick={() => void folder.again()}>Look again</button>
            {gone.instead && (
              <button type="button" className="rj-btn rj-secondary rj-small" disabled={busy} onClick={() => change(true)}>
                Use “{gone.instead}” this time
              </button>
            )}
          </div>
        )}
      </div>
    </div>
  );
}

/** Asks for the name of a project made from an example, and shows its folder, before it is made. */
export function ExampleDialog({ title, suggested, busy, failure, attempt, onCreate, onCancel }: {
  title: string;
  suggested: string;
  busy: boolean;
  /** What went wrong in here, said in the dialog: the page behind it cannot be read. */
  failure: ({ what: string } & FailureWords) | null;
  attempt: Attempt;
  onCreate: (name: string, folder: ProjectFolder) => void;
  onCancel: () => void;
}) {
  const ref = useRef<HTMLDialogElement>(null);
  const id = useId();
  const nameLabel = useId();
  const nameNote = useId();
  const [name, setName] = useState(suggested);
  const folder = useProjectFolder(name);
  useModalDialog(ref);
  return (
    <dialog ref={ref} className="rj-dialog fc-example-dialog" aria-labelledby={id} onCancel={(e) => {
      e.preventDefault();
      if (!busy) onCancel();
    }}>
      <h2 id={id}>{title}</h2>
      <form className="rj-form" onSubmit={(e) => {
        e.preventDefault();
        if (!busy && !cannotCreate(name, folder)) onCreate(name.trim(), folder);
      }}>
        <p>A project of your own, with everything in the example, to look at and change.</p>
        <label className="rj-field">
          <span className="rj-name" id={nameLabel}>Mod name</span>
          <input value={name} autoFocus aria-labelledby={nameLabel} aria-describedby={seemsBlank(name) ? nameNote : undefined} onFocus={(e) => e.currentTarget.select()} onChange={(e) => setName(e.target.value)} />
          <NoNameYet name={name} id={nameNote} />
        </label>
        <ProjectFolderLine folder={folder} busy={busy} attempt={attempt} />
        <div className={failure ? 'rj-notice rj-bad' : undefined}>
          <div className="rj-words" role="status">{failure && <><strong>{failure.what}</strong>{failure.said && ` ${failure.said}`}</>}</div>
          {failure?.technical && <TechnicalDetails text={failure.technical} />}
        </div>
        <div className="rj-actions">
          <button type="button" className="rj-btn rj-quiet" disabled={busy} onClick={onCancel}>Cancel</button>
          <button type="submit" className="rj-btn" disabled={busy || cannotCreate(name, folder)}>Create project</button>
        </div>
      </form>
    </dialog>
  );
}
